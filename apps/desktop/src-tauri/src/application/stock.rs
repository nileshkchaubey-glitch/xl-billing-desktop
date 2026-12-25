//! Stock ledger posting and opening stock (#92, spec #48 sections 3, 4 and 7; FIN-12).
//! Every posting runs inside the caller's document transaction and uses only
//! `domain::stock` math on the item's current cached balance.
use super::{
    dto::*,
    item_costs,
    purchases::line_cost,
    support::{audit, json, required_business, text},
    Backend,
};
use crate::{
    domain::{
        money, numbering,
        stock::{self as math, Balance},
    },
    infrastructure::{finance, queries, sqlite, stock},
};
use rusqlite::{Transaction, TransactionBehavior};

const INVOICE: &str = "INVOICE";
pub(super) const CORRECTION: &str = "STOCK_CORRECTION";
const MAX_OPENING_LINES: usize = 5000;
const MAX_MOVEMENT_PAGE: i64 = 500;

/// How a sale reached posting.
#[derive(Clone, Copy, PartialEq, Eq)]
pub(super) enum SaleEvent {
    /// Issued in this transaction: always after any stock start that exists now.
    Issued,
    /// Unpaid amendment: only bills that were inside stock keep posting.
    Amended,
}

pub(super) fn today() -> Result<String, String> {
    Ok(chrono::Utc::now()
        .with_timezone(&chrono::FixedOffset::east_opt(19_800).ok_or("Invalid business timezone")?)
        .format("%Y-%m-%d")
        .to_string())
}

fn negate(value: i64, what: &str) -> Result<i64, String> {
    value
        .checked_neg()
        .ok_or_else(|| format!("{what} exceeds the supported limit"))
}

/// Pre-start bills and bills saved before stock started are outside stock.
fn in_stock(
    tx: &Transaction<'_>,
    business_id: &str,
    invoice: &Invoice,
    event: SaleEvent,
) -> Result<bool, String> {
    let Some(settings) = stock::settings(tx, business_id)? else {
        return Ok(false);
    };
    if invoice.invoice_date < settings.start_date {
        return Ok(false);
    }
    // Saved before stock started: the opening count already reflects it.
    let before_start = event == SaleEvent::Amended
        && !stock::has_source_movements(tx, business_id, INVOICE, &invoice.id)?
        && finance::invoice_created_at(tx, &invoice.id)? < settings.started_at;
    Ok(!before_start)
}

/// SALE row per line, cost frozen in the row. A line that stock leaves without a cost gets
/// the known cost instead, frozen in the same transaction (#242). Imported and cancelled
/// bills get neither.
pub(super) fn post_sale(
    tx: &Transaction<'_>,
    business_id: &str,
    invoice: &Invoice,
    event: SaleEvent,
) -> Result<(), String> {
    if invoice.imported.is_some() || invoice.status != "ISSUED" {
        return Ok(());
    }
    if !in_stock(tx, business_id, invoice, event)? {
        let all: Vec<usize> = (0..invoice.lines.len()).collect();
        return item_costs::freeze_sale(tx, business_id, invoice, &all);
    }
    let mut missing = Vec::new();
    for (position, line) in invoice.lines.iter().enumerate() {
        let qty = money::decimal(&line.final_qty, 3, "Final Qty")?;
        let sale = math::sell(stock::balance(tx, business_id, &line.item_id)?, qty)?;
        stock::post(
            tx,
            stock::NewMovement {
                business_id,
                item_id: &line.item_id,
                business_date: &invoice.invoice_date,
                kind: "SALE",
                source_type: INVOICE,
                source_id: &invoice.id,
                source_revision: invoice.revision,
                source_position: position as i64,
                qty_milli: negate(qty, "Sale qty")?,
                value_paise: negate(sale.cost_paise, "Sale cost")?,
                cost_status: stock::status_text(sale.status),
                after: sale.after,
                reverses_id: None,
                reason: "",
            },
        )?;
        if sale.status == math::CostStatus::Missing {
            missing.push(position);
        }
    }
    item_costs::freeze_sale(tx, business_id, invoice, &missing)
}

/// SALE_REVERSAL once for every active SALE row of the invoice, at its frozen cost.
/// Already reversed rows are skipped, so a retry can never reverse twice.
pub(super) fn reverse_sales(
    tx: &Transaction<'_>,
    business_id: &str,
    invoice: &Invoice,
    reason: &str,
) -> Result<(), String> {
    for sale in stock::active_sales(tx, business_id, &invoice.id)? {
        let qty = negate(sale.qty_milli, "Sale qty")?;
        let cost = negate(sale.value_paise, "Sale cost")?;
        let after = math::reverse_sale(stock::balance(tx, business_id, &sale.item_id)?, qty, cost)?;
        stock::post(
            tx,
            stock::NewMovement {
                business_id,
                item_id: &sale.item_id,
                // Same business date as the row it reverses: "stock as on date" shows the bill as it is now.
                business_date: &sale.business_date,
                kind: "SALE_REVERSAL",
                source_type: INVOICE,
                source_id: &invoice.id,
                source_revision: invoice.revision,
                source_position: sale.source_position,
                qty_milli: qty,
                value_paise: cost,
                cost_status: &sale.cost_status,
                after,
                reverses_id: Some(&sale.id),
                reason,
            },
        )?;
    }
    Ok(())
}

const PURCHASE: &str = "PURCHASE";
const FILL_REASON: &str = "Purchase into negative stock: short units filled at the new rate";
const REMOVE_REASON: &str = "Purchase removed: stock value reset to qty x last average";

struct Inbound<'a> {
    business_id: &'a str,
    item_id: &'a str,
    business_date: &'a str,
    kind: &'a str,
    source_id: &'a str,
    source_revision: i64,
    source_position: i64,
    qty_milli: i64,
    value_paise: i64,
    cost_status: &'a str,
    reverses_id: Option<&'a str>,
    reason: &'a str,
    adjustment_reason: &'a str,
}

/// One PURCHASE or PURCHASE_REVERSAL row, plus a COST_ADJUSTMENT row (qty 0, same source
/// and line) when `domain::stock` returned a value correction. The first row keeps the
/// ledger chain exact (previous value + its own value); the second moves the value to the
/// posting's balance, so `item_stock` always equals the latest row.
fn post_inbound(
    tx: &Transaction<'_>,
    m: Inbound<'_>,
    posting: math::Posting,
) -> Result<(), String> {
    let adjustment = posting.adjustment_paise;
    let first = Balance {
        value_paise: posting
            .after
            .value_paise
            .checked_sub(adjustment)
            .ok_or("Stock value exceeds the supported limit")?,
        ..posting.after
    };
    stock::post(
        tx,
        stock::NewMovement {
            business_id: m.business_id,
            item_id: m.item_id,
            business_date: m.business_date,
            kind: m.kind,
            source_type: PURCHASE,
            source_id: m.source_id,
            source_revision: m.source_revision,
            source_position: m.source_position,
            qty_milli: m.qty_milli,
            value_paise: m.value_paise,
            cost_status: m.cost_status,
            after: first,
            reverses_id: m.reverses_id,
            reason: m.reason,
        },
    )?;
    if adjustment != 0 {
        stock::post(
            tx,
            stock::NewMovement {
                business_id: m.business_id,
                item_id: m.item_id,
                business_date: m.business_date,
                kind: "COST_ADJUSTMENT",
                source_type: PURCHASE,
                source_id: m.source_id,
                source_revision: m.source_revision,
                source_position: m.source_position,
                qty_milli: 0,
                value_paise: adjustment,
                cost_status: "EXACT",
                after: posting.after,
                reverses_id: None,
                reason: m.adjustment_reason,
            },
        )?;
    }
    Ok(())
}

/// PURCHASE row per line; stock value = the line cost, freight and discount included. Bills
/// dated before the stock start, bills saved before stock started, cancelled bills and
/// anything before opening stock post nothing (FIN-12 / FIN-14).
pub(super) fn post_purchase(
    tx: &Transaction<'_>,
    business_id: &str,
    bill: &PurchaseBill,
    created_at: &str,
    event: SaleEvent,
) -> Result<(), String> {
    if bill.status != "ACTIVE" {
        return Ok(());
    }
    let Some(settings) = stock::settings(tx, business_id)? else {
        return Ok(());
    };
    if bill.bill_date < settings.start_date {
        return Ok(());
    }
    if event == SaleEvent::Amended
        && !stock::has_source_movements(tx, business_id, PURCHASE, &bill.id)?
        && created_at < settings.started_at.as_str()
    {
        // Saved before stock started: the opening count already includes it.
        return Ok(());
    }
    for (position, line) in bill.lines.iter().enumerate() {
        let qty = money::decimal(&line.final_qty, 3, "Final Qty")?;
        let cost = line_cost(line)?;
        let posting = math::receive(stock::balance(tx, business_id, &line.item_id)?, qty, cost)?;
        post_inbound(
            tx,
            Inbound {
                business_id,
                item_id: &line.item_id,
                business_date: &bill.bill_date,
                kind: "PURCHASE",
                source_id: &bill.id,
                source_revision: bill.revision,
                source_position: position as i64,
                qty_milli: qty,
                value_paise: cost,
                cost_status: "EXACT",
                reverses_id: None,
                reason: "",
                adjustment_reason: FILL_REASON,
            },
            posting,
        )?;
    }
    Ok(())
}

/// PURCHASE_REVERSAL once for every active PURCHASE row of the bill (with the normalising
/// adjustment from `reverse_receive`). Reversed rows are skipped, so a retry never doubles.
pub(super) fn reverse_purchases(
    tx: &Transaction<'_>,
    business_id: &str,
    purchase_id: &str,
    revision: i64,
    reason: &str,
) -> Result<(), String> {
    for row in stock::active_purchases(tx, business_id, purchase_id)? {
        let posting = math::reverse_receive(
            stock::balance(tx, business_id, &row.item_id)?,
            row.qty_milli,
            row.value_paise,
        )?;
        post_inbound(
            tx,
            Inbound {
                business_id,
                item_id: &row.item_id,
                // Same business date as the row it reverses.
                business_date: &row.business_date,
                kind: "PURCHASE_REVERSAL",
                source_id: purchase_id,
                source_revision: revision,
                source_position: row.source_position,
                qty_milli: negate(row.qty_milli, "Purchase qty")?,
                value_paise: negate(row.value_paise, "Purchase value")?,
                cost_status: &row.cost_status,
                reverses_id: Some(&row.id),
                reason,
                adjustment_reason: REMOVE_REASON,
            },
            posting,
        )?;
    }
    Ok(())
}

/// Item qty in thousandths at the Item's precision; 0 is allowed (an opening that only
/// sets a cost rate, or a count of zero).
pub(super) fn stock_qty(value: &str, precision: u8, field: &str) -> Result<i64, String> {
    money::decimal(value.trim(), precision, field)?
        .checked_mul(10_i64.pow(u32::from(3 - precision.min(3))))
        .ok_or_else(|| format!("{field} exceeds the supported limit"))
}

fn canonical_opening(input: &OpeningStockInput) -> Result<OpeningStockInput, String> {
    if input.lines.is_empty() || input.lines.len() > MAX_OPENING_LINES {
        return Err(format!(
            "Opening stock needs between 1 and {MAX_OPENING_LINES} item lines"
        ));
    }
    let lines = input
        .lines
        .iter()
        .map(|line| {
            Ok(OpeningStockLine {
                item_id: text(&line.item_id, "Item", 128, true)?,
                qty: line.qty.trim().to_string(),
                cost_rate_paise: line
                    .cost_rate_paise
                    .as_deref()
                    .map(|rate| money::paise(rate.trim(), "Cost rate").map(|r| r.to_string()))
                    .transpose()?,
            })
        })
        .collect::<Result<Vec<_>, String>>()?;
    Ok(OpeningStockInput {
        idempotency_key: text(&input.idempotency_key, "Request key", 128, true)?,
        start_date: input.start_date.trim().to_string(),
        lines,
    })
}

impl Backend {
    /// Opening stock: OPENING once per item at the stock start date. The first save
    /// sets the start date; it can never change afterwards.
    pub fn save_opening_stock(&self, input: OpeningStockInput) -> Result<StockCorrection, String> {
        let input = canonical_opening(&input)?;
        numbering::date(&input.start_date, "Stock start date")?;
        if input.start_date > today()? {
            return Err("Stock start date cannot be after today".into());
        }
        let hash = sqlite::checksum(json(&("OPENING_STOCK", &input))?.as_bytes());
        let mut c = self.connection()?;
        let tx = c
            .transaction_with_behavior(TransactionBehavior::Immediate)
            .map_err(sqlite::error)?;
        if let Some((previous, snapshot)) = stock::replay(&tx, &input.idempotency_key)? {
            if previous != hash {
                return Err("This request key already saved different stock data".into());
            }
            return serde_json::from_str(&snapshot)
                .map_err(|_| "Stored opening stock is unreadable".into());
        }
        let business = required_business(&tx)?;
        match stock::settings(&tx, &business.id)? {
            Some(settings) if settings.start_date != input.start_date => {
                return Err(format!(
                    "Stock already started on {}. The start date cannot change.",
                    settings.start_date
                ))
            }
            Some(_) => {}
            None => {
                stock::insert_settings(&tx, &business.id, &input.start_date, &sqlite::timestamp())?
            }
        }
        let id = sqlite::id();
        stock::insert_correction(
            &tx,
            stock::NewCorrection {
                id: &id,
                business_id: &business.id,
                kind: "OPENING",
                number: None,
                business_date: &input.start_date,
                reason: "Opening stock",
            },
        )?;
        let mut seen = std::collections::BTreeSet::new();
        for (position, line) in input.lines.iter().enumerate() {
            let item = queries::item(&tx, &line.item_id, &business.id)?;
            if !seen.insert(item.id.clone()) {
                return Err(format!("{} is listed twice", item.name));
            }
            let qty = stock_qty(&line.qty, item.qty_precision, "Opening qty")?;
            let rate = line
                .cost_rate_paise
                .as_deref()
                .map(|rate| money::paise(rate, "Cost rate"))
                .transpose()?;
            if qty == 0 && rate.is_none() {
                return Err(format!(
                    "{}: enter an opening qty or a cost rate",
                    item.name
                ));
            }
            let (any, opening) = stock::item_history(&tx, &business.id, &item.id)?;
            if opening {
                return Err(format!(
                    "Opening stock for {} is already saved. Later changes use Adjust Stock.",
                    item.name
                ));
            }
            if any {
                return Err(format!(
                    "{} already has stock entries. Opening stock must be its first entry; use Adjust Stock.",
                    item.name
                ));
            }
            let after = Balance::opening(qty, rate)?;
            let rate_millipaise = rate
                .map(|r| {
                    r.checked_mul(1000)
                        .ok_or_else(|| "Cost rate exceeds the supported limit".to_string())
                })
                .transpose()?;
            stock::insert_correction_line(
                &tx,
                &id,
                position as i64,
                &item.id,
                Some(qty),
                rate_millipaise,
            )?;
            stock::post(
                &tx,
                stock::NewMovement {
                    business_id: &business.id,
                    item_id: &item.id,
                    business_date: &input.start_date,
                    kind: "OPENING",
                    source_type: CORRECTION,
                    source_id: &id,
                    source_revision: 1,
                    source_position: position as i64,
                    qty_milli: qty,
                    value_paise: after.value_paise,
                    cost_status: if rate.is_some() { "EXACT" } else { "MISSING" },
                    after,
                    reverses_id: None,
                    reason: "Opening stock",
                },
            )?;
        }
        let saved = stock::correction(&tx, &id)?;
        audit(
            &tx,
            &business.id,
            "stock_correction",
            &id,
            "OPENING_STOCK_SAVED",
            None,
            &serde_json::json!({"correction":saved,"startDate":input.start_date,"actor":"local-owner"}),
        )?;
        stock::record_operation(&tx, &input.idempotency_key, &hash, &id, &json(&saved)?)?;
        tx.commit().map_err(sqlite::error)?;
        Ok(saved)
    }

    /// Every Item with its cached stock (qty, value, average cost, Cost missing).
    pub fn item_stock(&self) -> Result<ItemStockList, String> {
        let c = self.connection()?;
        let business = required_business(&c)?;
        let mut list = stock::item_stock_list(&c, &business.id)?;
        let typed = item_costs::newer_typed_costs(&c, &business.id)?;
        for row in list.rows.iter_mut().filter(|row| !row.has_movements) {
            row.typed_cost_paise = typed.get(&row.item_id).map(|cost| cost.to_string());
        }
        Ok(list)
    }

    /// One Item's stock ledger, newest first.
    pub fn item_stock_movements(
        &self,
        filter: StockMovementFilter,
    ) -> Result<StockMovementPage, String> {
        text(&filter.item_id, "Item", 128, true)?;
        if filter.offset < 0 || filter.limit < 1 || filter.limit > MAX_MOVEMENT_PAGE {
            return Err(format!(
                "Stock movement page must have offset 0 or more and limit 1–{MAX_MOVEMENT_PAGE}"
            ));
        }
        let c = self.connection()?;
        let business = required_business(&c)?;
        stock::movements(&c, &business.id, &filter)
    }

    /// Lines of a saved Sale that took an Item below zero ("Foil roll: 8 → −4").
    /// Separate from the Sale save response so that response stays unchanged.
    pub fn invoice_stock_warnings(&self, invoice_id: &str) -> Result<Vec<StockWarning>, String> {
        text(invoice_id, "Invoice", 128, true)?;
        let c = self.connection()?;
        let business = required_business(&c)?;
        stock::invoice_warnings(&c, &business.id, invoice_id)
    }
}

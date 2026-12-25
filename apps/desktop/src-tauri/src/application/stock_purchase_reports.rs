//! Stock and purchase reports (#102, spec #48 section 10). Read only: every report runs in
//! one read transaction, sums in checked i64 paise (FIN-10) and never writes. Totals come
//! from the same rows as the stock ledger (`item_stock`) and the Payment-Out allocations,
//! so Stock Summary equals `item_stock` and Who I have to pay equals `supplier_to_pay`.
use super::{
    dto::*,
    payments_out::{all_dues, load_payment},
    stock::today,
    support::{required_business, text},
    Backend,
};
use crate::{
    domain::{money, numbering, stock as math},
    infrastructure::{
        sqlite, stock,
        stock_purchase_reports::{self as store, DatedMovement},
    },
};
use rusqlite::Connection;
use std::collections::HashMap;

/// One Item's ledger in a date range is shown in full; more rows need a shorter range.
const MAX_LEDGER_ROWS: usize = 20_000;
const METHODS: [&str; 4] = ["CASH", "BANK", "UPI", "OTHER"];

pub(super) fn add(a: i64, b: i64, what: &str) -> Result<i64, String> {
    a.checked_add(b)
        .ok_or_else(|| format!("{what} exceeds the supported limit"))
}

pub(super) fn sub(a: i64, b: i64, what: &str) -> Result<i64, String> {
    a.checked_sub(b)
        .ok_or_else(|| format!("{what} exceeds the supported limit"))
}

fn optional_date(value: Option<String>, field: &str) -> Result<Option<String>, String> {
    value
        .map(|v| v.trim().to_string())
        .filter(|v| !v.is_empty())
        .map(|v| numbering::date(&v, field).map(|_| v))
        .transpose()
}

pub(super) fn date_range(
    from: Option<String>,
    to: Option<String>,
) -> Result<(Option<String>, Option<String>), String> {
    let from = optional_date(from, "From date")?;
    let to = optional_date(to, "To date")?;
    if matches!((&from, &to), (Some(a), Some(b)) if a > b) {
        return Err("From date cannot be after To date".into());
    }
    Ok((from, to))
}

fn optional_id(value: Option<String>, field: &str) -> Result<Option<String>, String> {
    value
        .map(|v| text(&v, field, 128, false))
        .transpose()
        .map(|v| v.filter(|v| !v.is_empty()))
}

/// An Item's balance on a date: (qty, value, unit cost, Cost missing).
struct Balance {
    qty: i64,
    value: i64,
    unit_cost: Option<i64>,
    cost_missing: bool,
}

/// Balances of every Item from the rows dated on or before the as-on date. When the rows
/// are the start of the Item's posting order, the last row's balance is exact; when a
/// backdated row came later, the average is worked out again from the summed value.
fn dated_balances(rows: Vec<DatedMovement>) -> Result<HashMap<String, Balance>, String> {
    let mut sums: HashMap<String, (i64, i64, DatedMovement)> = HashMap::new();
    for row in rows {
        match sums.get_mut(&row.item_id) {
            Some((qty, value, last)) => {
                *qty = add(*qty, row.qty_milli, "Stock quantity")?;
                *value = add(*value, row.value_paise, "Stock value")?;
                if row.seq > last.seq {
                    *last = row;
                }
            }
            None => {
                sums.insert(row.item_id.clone(), (row.qty_milli, row.value_paise, row));
            }
        }
    }
    sums.into_iter()
        .map(|(item, (qty, value, last))| {
            let balance = if qty == last.balance_qty_milli && value == last.balance_value_paise {
                Balance {
                    qty,
                    value,
                    unit_cost: last.balance_unit_cost_millipaise,
                    cost_missing: last.balance_cost_missing,
                }
            } else {
                Balance {
                    qty,
                    value,
                    unit_cost: math::unit_cost(value, qty)?.or(last.balance_unit_cost_millipaise),
                    cost_missing: last.balance_cost_missing && qty > 0,
                }
            };
            Ok((item, balance))
        })
        .collect()
}

fn summary(
    c: &Connection,
    business_id: &str,
    as_of: Option<String>,
) -> Result<StockSummary, String> {
    let Some(settings) = stock::settings(c, business_id)? else {
        return Ok(StockSummary {
            start_date: None,
            as_of_date: as_of,
            rows: vec![],
            total_value_paise: "0".into(),
            short_count: 0,
            low_count: 0,
            cost_missing_count: 0,
        });
    };
    let dated = as_of
        .as_deref()
        .map(|d| dated_balances(store::movements_until(c, business_id, d)?))
        .transpose()?;
    let (mut total, mut short_count, mut low_count, mut missing_count) = (0_i64, 0, 0, 0);
    let mut rows = vec![];
    for item in store::items_with_cache(c, business_id)? {
        let balance = match &dated {
            None => match (item.qty_milli, item.value_paise, item.last_seq) {
                (Some(qty), Some(value), Some(_)) => Some(Balance {
                    qty,
                    value,
                    unit_cost: item.unit_cost_millipaise,
                    cost_missing: item.cost_missing,
                }),
                _ => None,
            },
            Some(map) => map.get(&item.id).map(|b| Balance {
                qty: b.qty,
                value: b.value,
                unit_cost: b.unit_cost,
                cost_missing: b.cost_missing,
            }),
        };
        if !item.active && balance.is_none() {
            continue;
        }
        let balance = balance.unwrap_or(Balance {
            qty: 0,
            value: 0,
            unit_cost: None,
            cost_missing: false,
        });
        let short = balance.qty < 0;
        let low = !short && item.min_stock_milli.is_some_and(|min| balance.qty <= min);
        let status = if short {
            "SHORT"
        } else if low {
            "LOW"
        } else if balance.cost_missing {
            "COST_MISSING"
        } else {
            "OK"
        };
        short_count += i64::from(short);
        low_count += i64::from(low);
        missing_count += i64::from(balance.cost_missing);
        total = add(total, balance.value, "Stock value")?;
        rows.push(StockSummaryRow {
            item_id: item.id,
            item_name: item.name,
            unit: item.unit,
            qty_precision: item.qty_precision,
            active: item.active,
            qty: stock::qty_text(balance.qty)?,
            value_paise: balance.value.to_string(),
            unit_cost_millipaise: balance.unit_cost.map(|v| v.to_string()),
            min_stock: item.min_stock_milli.map(stock::qty_text).transpose()?,
            status: status.into(),
            short,
            low,
            cost_missing: balance.cost_missing,
        });
    }
    Ok(StockSummary {
        start_date: Some(settings.start_date),
        as_of_date: as_of,
        rows,
        total_value_paise: total.to_string(),
        short_count,
        low_count,
        cost_missing_count: missing_count,
    })
}

/// Bucket index of a due by the age of its date: 0–30, 31–60, 61–90, over 90 days.
/// A date after the as-on date counts as 0 days old.
fn bucket(as_of: chrono::NaiveDate, date: &str) -> Result<usize, String> {
    let days = (as_of - numbering::date(date, "Bill date")?).num_days();
    Ok(match days {
        ..=30 => 0,
        31..=60 => 1,
        61..=90 => 2,
        _ => 3,
    })
}

fn payables(c: &Connection, business_id: &str, as_of: String) -> Result<PayablesReport, String> {
    let day = numbering::date(&as_of, "As on date")?;
    let mut rows = vec![];
    let mut totals = [0_i64; 4];
    let mut total = 0_i64;
    for (id, name, phone) in store::payable_parties(c, business_id)? {
        let mut row_buckets = [0_i64; 4];
        let (mut due_total, mut open) = (0_i64, 0_i64);
        let (mut oldest, mut oldest_due): (Option<String>, Option<String>) = (None, None);
        for d in all_dues(c, business_id, &id)? {
            let due = money::paise(&d.due_paise, "Due")?;
            if due <= 0 {
                continue;
            }
            open += 1;
            due_total = add(due_total, due, "To pay")?;
            let index = bucket(day, &d.date)?;
            row_buckets[index] = add(row_buckets[index], due, "To pay")?;
            let due_on = d.due_date.clone().unwrap_or_else(|| d.date.clone());
            if oldest.as_ref().is_none_or(|o| d.date < *o) {
                oldest = Some(d.date.clone());
            }
            if oldest_due.as_ref().is_none_or(|o| due_on < *o) {
                oldest_due = Some(due_on);
            }
        }
        if due_total == 0 {
            continue;
        }
        let bucket_sum = row_buckets
            .iter()
            .try_fold(0_i64, |s, v| add(s, *v, "To pay"))?;
        if bucket_sum != due_total {
            return Err("Stored To pay invariant failed; use the recovery guide".into());
        }
        for (sum, value) in totals.iter_mut().zip(row_buckets) {
            *sum = add(*sum, value, "To pay")?;
        }
        total = add(total, due_total, "To pay")?;
        rows.push((
            due_total,
            PayablesRow {
                supplier_id: id,
                supplier_name: name,
                supplier_phone: phone,
                open_count: open,
                oldest_date: oldest.unwrap_or_default(),
                oldest_due_date: oldest_due.unwrap_or_default(),
                to_pay_paise: due_total.to_string(),
                days_0_to_30_paise: row_buckets[0].to_string(),
                days_31_to_60_paise: row_buckets[1].to_string(),
                days_61_to_90_paise: row_buckets[2].to_string(),
                days_90_plus_paise: row_buckets[3].to_string(),
            },
        ));
    }
    // Largest To pay first; ties keep the name order (stable sort).
    rows.sort_by_key(|row| std::cmp::Reverse(row.0));
    Ok(PayablesReport {
        as_of_date: as_of,
        rows: rows.into_iter().map(|(_, row)| row).collect(),
        to_pay_paise: total.to_string(),
        days_0_to_30_paise: totals[0].to_string(),
        days_31_to_60_paise: totals[1].to_string(),
        days_61_to_90_paise: totals[2].to_string(),
        days_90_plus_paise: totals[3].to_string(),
    })
}

impl Backend {
    /// Stock Summary and Low / Short / Cost missing: every active Item (and any inactive Item
    /// with stock rows) with qty, value, average cost, min stock and a status.
    pub fn stock_summary(&self, filter: StockSummaryFilter) -> Result<StockSummary, String> {
        let as_of = optional_date(filter.as_of_date, "As on date")?;
        let mut c = self.connection()?;
        let tx = c.transaction().map_err(sqlite::error)?;
        let business = required_business(&tx)?;
        summary(&tx, &business.id, as_of)
    }

    /// One Item's stock rows in a date range with opening balance, in, out and a running
    /// balance by business date (then posting order).
    pub fn item_stock_ledger(
        &self,
        filter: ItemStockLedgerFilter,
    ) -> Result<ItemStockLedger, String> {
        let item_id = text(&filter.item_id, "Item", 128, true)?;
        let (from, to) = date_range(filter.from_date, filter.to_date)?;
        let mut c = self.connection()?;
        let tx = c.transaction().map_err(sqlite::error)?;
        let business = required_business(&tx)?;
        let (item_name, unit) =
            store::item(&tx, &business.id, &item_id)?.ok_or("Item was not found")?;
        let start_date = stock::settings(&tx, &business.id)?.map(|s| s.start_date);
        let movements = store::item_movements(&tx, &business.id, &item_id)?;
        let (mut qty, mut value) = (0_i64, 0_i64);
        let (mut in_qty, mut out_qty, mut in_value, mut out_value) = (0_i64, 0_i64, 0_i64, 0_i64);
        let mut rows = vec![];
        for m in movements {
            if from.as_ref().is_some_and(|f| m.business_date < *f) {
                qty = add(qty, m.qty_milli, "Stock quantity")?;
                value = add(value, m.value_paise, "Stock value")?;
                continue;
            }
            if to.as_ref().is_some_and(|t| m.business_date > *t) {
                break;
            }
            if rows.len() >= MAX_LEDGER_ROWS {
                return Err(
                    "This Item has too many stock rows for one report; choose a shorter date range"
                        .into(),
                );
            }
            let (row_in, row_out) = if m.qty_milli >= 0 {
                (m.qty_milli, 0)
            } else {
                (
                    0,
                    m.qty_milli
                        .checked_neg()
                        .ok_or("Stock quantity exceeds the supported limit")?,
                )
            };
            in_qty = add(in_qty, row_in, "Stock quantity")?;
            out_qty = add(out_qty, row_out, "Stock quantity")?;
            if m.value_paise >= 0 {
                in_value = add(in_value, m.value_paise, "Stock value")?;
            } else {
                out_value = sub(out_value, m.value_paise, "Stock value")?;
            }
            qty = add(qty, m.qty_milli, "Stock quantity")?;
            value = add(value, m.value_paise, "Stock value")?;
            rows.push(ItemStockLedgerRow {
                id: m.id,
                seq: m.seq,
                business_date: m.business_date,
                kind: m.kind,
                source_type: m.source_type,
                source_id: m.source_id,
                source_reference: m.source_reference,
                in_qty: stock::qty_text(row_in)?,
                out_qty: stock::qty_text(row_out)?,
                value_paise: m.value_paise.to_string(),
                cost_status: m.cost_status,
                balance_qty: stock::qty_text(qty)?,
                balance_value_paise: value.to_string(),
                reason: m.reason,
            });
        }
        let closing_qty = qty;
        let closing_value = value;
        // Rows come by date, so everything before the range was added before the first
        // row in range: opening = closing − in + out.
        let opening_qty = add(
            sub(closing_qty, in_qty, "Stock quantity")?,
            out_qty,
            "Stock quantity",
        )?;
        let opening_value = add(
            sub(closing_value, in_value, "Stock value")?,
            out_value,
            "Stock value",
        )?;
        Ok(ItemStockLedger {
            item_id,
            item_name,
            unit,
            start_date,
            opening_qty: stock::qty_text(opening_qty)?,
            opening_value_paise: opening_value.to_string(),
            in_qty: stock::qty_text(in_qty)?,
            out_qty: stock::qty_text(out_qty)?,
            in_value_paise: in_value.to_string(),
            out_value_paise: out_value.to_string(),
            closing_qty: stock::qty_text(closing_qty)?,
            closing_value_paise: closing_value.to_string(),
            rows,
        })
    }

    /// Active purchase bills by bill date with discount, charges, round-off, paid and To pay.
    pub fn purchase_report(&self, filter: PurchaseReportFilter) -> Result<PurchaseReport, String> {
        let (from, to) = date_range(filter.from_date, filter.to_date)?;
        let supplier = optional_id(filter.supplier_id, "Supplier")?;
        let mut c = self.connection()?;
        let tx = c.transaction().map_err(sqlite::error)?;
        let business = required_business(&tx)?;
        let mut sums = [0_i64; 7];
        let mut rows = vec![];
        for b in store::active_bills(
            &tx,
            &business.id,
            supplier.as_deref(),
            from.as_deref(),
            to.as_deref(),
        )? {
            let expected = add(
                sub(b.subtotal_paise, b.discount_paise, "Purchase total")?,
                add(b.other_charges_paise, b.round_off_paise, "Purchase total")?,
                "Purchase total",
            )?;
            let to_pay = sub(b.total_paise, b.paid_paise, "To pay")?;
            if expected != b.total_paise || b.paid_paise < 0 || to_pay < 0 {
                return Err(
                    "Stored purchase total invariant failed; use the recovery guide".into(),
                );
            }
            let values = [
                b.subtotal_paise,
                b.discount_paise,
                b.other_charges_paise,
                b.round_off_paise,
                b.total_paise,
                b.paid_paise,
                to_pay,
            ];
            for (sum, v) in sums.iter_mut().zip(values) {
                *sum = add(*sum, v, "Purchase total")?;
            }
            rows.push(PurchaseReportRow {
                id: b.id,
                purchase_number: b.purchase_number,
                bill_date: b.bill_date,
                due_date: b.due_date,
                supplier_id: b.supplier_id,
                supplier_name: b.supplier_name,
                supplier_bill_no: b.supplier_bill_no,
                line_count: b.line_count,
                subtotal_paise: b.subtotal_paise.to_string(),
                discount_paise: b.discount_paise.to_string(),
                other_charges_paise: b.other_charges_paise.to_string(),
                round_off_paise: b.round_off_paise.to_string(),
                total_paise: b.total_paise.to_string(),
                paid_paise: b.paid_paise.to_string(),
                to_pay_paise: to_pay.to_string(),
            });
        }
        Ok(PurchaseReport {
            bill_count: rows.len() as i64,
            rows,
            subtotal_paise: sums[0].to_string(),
            discount_paise: sums[1].to_string(),
            other_charges_paise: sums[2].to_string(),
            round_off_paise: sums[3].to_string(),
            total_paise: sums[4].to_string(),
            paid_paise: sums[5].to_string(),
            to_pay_paise: sums[6].to_string(),
        })
    }

    /// Active Payment-Out by payment date, with what each paid for and totals per method.
    pub fn payment_out_report(
        &self,
        filter: PaymentOutReportFilter,
    ) -> Result<PaymentOutReport, String> {
        let (from, to) = date_range(filter.from_date, filter.to_date)?;
        let supplier = optional_id(filter.supplier_id, "Supplier")?;
        let method = optional_id(filter.method, "Method")?;
        if method.as_deref().is_some_and(|m| !METHODS.contains(&m)) {
            return Err("Method must be CASH, BANK, UPI or OTHER".into());
        }
        let mut c = self.connection()?;
        let tx = c.transaction().map_err(sqlite::error)?;
        let business = required_business(&tx)?;
        let mut total = 0_i64;
        let mut by_method = [(0_i64, 0_i64); 4];
        let mut rows = vec![];
        for id in store::active_payment_ids(
            &tx,
            &business.id,
            supplier.as_deref(),
            from.as_deref(),
            to.as_deref(),
            method.as_deref(),
        )? {
            let p = load_payment(&tx, &business.id, &id)?;
            let amount = money::paise(&p.amount_paise, "Payment-Out")?;
            total = add(total, amount, "Payment-Out total")?;
            let index = METHODS
                .iter()
                .position(|m| *m == p.method)
                .ok_or("Stored Payment-Out method is invalid")?;
            by_method[index].0 += 1;
            by_method[index].1 = add(by_method[index].1, amount, "Payment-Out total")?;
            rows.push(PaymentOutReportRow {
                paid_for: p
                    .allocations
                    .iter()
                    .map(|a| a.reference.as_str())
                    .collect::<Vec<_>>()
                    .join(", "),
                id: p.id,
                payment_date: p.payment_date,
                supplier_id: p.supplier_id,
                supplier_name: p.supplier_name,
                method: p.method,
                reference: p.reference,
                source: p.source,
                amount_paise: amount.to_string(),
            });
        }
        Ok(PaymentOutReport {
            payment_count: rows.len() as i64,
            rows,
            total_paise: total.to_string(),
            by_method: METHODS
                .iter()
                .zip(by_method)
                .filter(|(_, (count, _))| *count > 0)
                .map(|(m, (count, amount))| PaymentOutMethodTotal {
                    method: (*m).into(),
                    payment_count: count,
                    amount_paise: amount.to_string(),
                })
                .collect(),
        })
    }

    /// Who I have to pay: suppliers with To pay above 0, oldest dates and ageing buckets.
    pub fn payables_report(&self, filter: PayablesFilter) -> Result<PayablesReport, String> {
        let as_of = match optional_date(filter.as_of_date, "As on date")? {
            Some(date) => date,
            None => today()?,
        };
        let mut c = self.connection()?;
        let tx = c.transaction().map_err(sqlite::error)?;
        let business = required_business(&tx)?;
        payables(&tx, &business.id, as_of)
    }

    /// Dashboard cards: current stock value and counts, and total To pay.
    pub fn stock_purchase_overview(&self) -> Result<StockPurchaseOverview, String> {
        let mut c = self.connection()?;
        let tx = c.transaction().map_err(sqlite::error)?;
        let business = required_business(&tx)?;
        let stock = summary(&tx, &business.id, None)?;
        let pay = payables(&tx, &business.id, today()?)?;
        Ok(StockPurchaseOverview {
            stock_started: stock.start_date.is_some(),
            stock_value_paise: stock.total_value_paise,
            short_count: stock.short_count,
            low_count: stock.low_count,
            cost_missing_count: stock.cost_missing_count,
            to_pay_paise: pay.to_pay_paise,
            suppliers_to_pay: pay.rows.len() as i64,
        })
    }
}

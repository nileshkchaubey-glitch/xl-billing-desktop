//! Purchase bills (#97, spec #48 section 5, FIN-14). Save, edit, cancel and move-to-bin
//! each run in ONE immediate transaction: replay check, supplier and bill no. checks,
//! numbering, snapshots, stock posting, last buy rate, revision, audit and draft clearance.
//! Edit and cancel mirror FIN-06 (reason, expected revision, request key) and wait while an
//! active Payment-Out is allocated (#100). "Paid now" on a new bill saves an allocated
//! Payment-Out in the same transaction.
use super::{
    dto::*,
    payments_out,
    stock::{post_purchase, reverse_purchases, SaleEvent},
    support::{audit, json, required_business, text},
    Backend,
};
use crate::{
    domain::{money, numbering, purchase},
    infrastructure::{purchases as store, queries, sqlite, stock},
};
use rusqlite::{Connection, Transaction, TransactionBehavior};
use std::collections::BTreeSet;

const MAX_PAGE: i64 = 500;
const RATE_HISTORY: i64 = 5;
const MAX_SEARCH: usize = 100;
const MAX_DRAFT_BYTES: usize = 1_000_000;

/// Purchases and Payment-Out are for Supplier and Both parties only.
pub(super) fn supplier(c: &Connection, business_id: &str, id: &str) -> Result<Party, String> {
    let party = queries::party(c, id, business_id)?;
    if party.party_type == PartyType::Customer {
        return Err(format!(
            "{} is a Customer. Change its type to Supplier or Both before saving a purchase.",
            party.name
        ));
    }
    Ok(party)
}

fn calculate(
    c: &Connection,
    business_id: &str,
    input: &PurchaseInput,
) -> Result<PurchaseTotals, String> {
    purchase::validate_header(input)?;
    supplier(c, business_id, &input.supplier_id)?;
    let lines = input
        .lines
        .iter()
        .map(|line| purchase::line(line, &queries::item(c, &line.item_id, business_id)?))
        .collect::<Result<Vec<_>, _>>()?;
    let totals = purchase::totals(input, lines)?;
    if let Some(paid) = &input.paid_now {
        if money::paise(&paid.amount_paise, "Paid now")?
            > money::paise(&totals.total_paise, "Total")?
        {
            return Err("Paid now cannot be more than the bill total".into());
        }
    }
    Ok(totals)
}

fn amounts(t: &PurchaseTotals) -> Result<store::Amounts, String> {
    Ok(store::Amounts {
        subtotal: money::paise(&t.subtotal_paise, "Subtotal")?,
        discount: money::paise(&t.discount_paise, "Discount")?,
        charges: money::paise(&t.other_charges_paise, "Other charges")?,
        round_off: purchase::round_off(&t.round_off_paise)?,
        total: money::paise(&t.total_paise, "Total")?,
    })
}

fn financial_year(date: &str) -> Result<String, String> {
    Ok(numbering::financial_year(numbering::date(
        date,
        "Bill date",
    )?))
}

/// Owner answer 3b: a typed bill no. may not repeat for the same supplier in the same FY.
fn check_bill_no(
    c: &Connection,
    business_id: &str,
    supplier: &Party,
    year: &str,
    typed: &str,
    except: Option<&str>,
) -> Result<Option<String>, String> {
    let Some(key) = purchase::bill_no_key(typed) else {
        return Ok(None);
    };
    if let Some(number) =
        store::duplicate_bill_no(c, business_id, &supplier.id, year, &key, except)?
    {
        return Err(format!(
            "Supplier bill no. {typed} is already saved for {} in FY {year} ({number}). Check the bill, or leave the bill no. blank.",
            supplier.name
        ));
    }
    Ok(Some(key))
}

/// Item cost of a line saved with schema 17 or later; `calculate` always fills it.
pub(super) fn line_cost(line: &PurchaseLine) -> Result<i64, String> {
    let cost = line.cost_paise.as_deref();
    money::paise(cost.ok_or("Purchase line has no item cost")?, "Item cost")
}

fn write_lines(
    tx: &Transaction<'_>,
    purchase_id: &str,
    business_id: &str,
    totals: &PurchaseTotals,
) -> Result<(), String> {
    for (position, line) in totals.lines.iter().enumerate() {
        let item = queries::item(tx, &line.item_id, business_id)?;
        store::insert_line(
            tx,
            store::NewLine {
                purchase_id,
                position: position as i64,
                line,
                qty_precision: item.qty_precision,
                packs: money::packs(&line.packs)?,
                final_qty_milli: money::decimal(&line.final_qty, 3, "Final Qty")?,
                rate: money::paise(&line.rate_paise, "Rate")?,
                amount: money::paise(&line.amount_paise, "Amount")?,
                unit_rate: money::paise(&line.unit_rate_paise, "Unit rate")?,
                cost: line_cost(line)?,
            },
        )?;
    }
    Ok(())
}

/// Saved bill, re-checked from its own snapshots: every line, total and line cost must
/// recompute exactly. A bill saved before schema 17 has no line costs at all.
pub(super) fn load(c: &Connection, id: &str) -> Result<store::Stored, String> {
    let mut stored = store::header(c, id)?;
    let rows = store::lines(c, id)?;
    if rows.is_empty() {
        return Err("Stored purchase has no lines; use the recovery guide".into());
    }
    for (line, precision, final_milli) in rows {
        let snapshot = Item {
            id: line.item_id.clone(),
            name: line.item_name.clone(),
            unit: line.unit.clone(),
            brand: line.brand.clone(),
            packing: line.packing.clone(),
            qty_precision: precision,
            sale_rate_paise: "0".into(),
        };
        let calculated = purchase::line(
            &PurchaseLineInput {
                item_id: line.item_id.clone(),
                packs: line.packs.clone(),
                qty: line.qty.clone(),
                rate_kind: line.rate_kind.clone(),
                rate_paise: line.rate_paise.clone(),
            },
            &snapshot,
        )?;
        let saved = PurchaseLine {
            cost_paise: None,
            ..line.clone()
        };
        if calculated != saved || money::decimal(&line.final_qty, 3, "Final Qty")? != final_milli {
            return Err("Stored purchase line invariant failed; use the recovery guide".into());
        }
        stored.bill.lines.push(line);
    }
    let bill = &stored.bill;
    let verification = PurchaseInput {
        idempotency_key: "load-verification".into(),
        supplier_id: bill.supplier_id.clone(),
        supplier_bill_no: String::new(),
        bill_date: bill.bill_date.clone(),
        due_date: None,
        notes: String::new(),
        lines: vec![],
        discount: bill.discount.clone(),
        other_charges_label: String::new(),
        other_charges_paise: bill.other_charges_paise.clone(),
        round_off_paise: Some(bill.round_off_paise.clone()),
        editor_state: None,
        paid_now: None,
    };
    let checked = purchase::totals(&verification, bill.lines.clone())?;
    if checked.subtotal_paise != bill.subtotal_paise
        || checked.discount_paise != bill.discount_paise
        || checked.other_charges_paise != bill.other_charges_paise
        || checked.round_off_paise != bill.round_off_paise
        || checked.total_paise != bill.total_paise
        || (checked.lines != bill.lines && bill.lines.iter().any(|l| l.cost_paise.is_some()))
    {
        return Err("Stored purchase totals invariant failed; use the recovery guide".into());
    }
    Ok(stored)
}

fn load_in_business(c: &Connection, business_id: &str, id: &str) -> Result<store::Stored, String> {
    let stored = load(c, id)?;
    if stored.business_id != business_id {
        return Err("Purchase bill was not found".into());
    }
    Ok(stored)
}

fn refresh_rates<'a>(
    tx: &Transaction<'_>,
    business_id: &str,
    lines: impl IntoIterator<Item = &'a PurchaseLine>,
) -> Result<(), String> {
    let items: BTreeSet<&str> = lines.into_iter().map(|l| l.item_id.as_str()).collect();
    for item in items {
        store::refresh_purchase_rate(tx, business_id, item)?;
    }
    Ok(())
}

fn replay(c: &Connection, key: &str, hash: &str) -> Result<Option<PurchaseBill>, String> {
    store::operation(c, key)?
        .map(|(previous, snapshot)| {
            if previous != hash {
                return Err("This purchase request key was already used for different data".into());
            }
            serde_json::from_str(&snapshot).map_err(|_| "Stored purchase is unreadable".into())
        })
        .transpose()
}

/// FIN-06 mirror: only the current revision of an active, unpaid bill can change.
fn guard(c: &Connection, stored: &store::Stored, expected: i64) -> Result<(), String> {
    if stored.bill.status != "ACTIVE" {
        return Err("Cancelled purchase cannot be changed".into());
    }
    if stored.bill.revision != expected {
        return Err("Purchase changed; reload before retrying".into());
    }
    if store::payment_out_allocated(c, &stored.bill.id)? {
        return Err(
            "Paid purchases cannot be edited or cancelled; reverse the Payment-Out first".into(),
        );
    }
    Ok(())
}

fn remember(
    tx: &Transaction<'_>,
    bill: &PurchaseBill,
    action: &str,
    reason: &str,
) -> Result<(), String> {
    store::remember_revision(tx, &bill.id, bill.revision, action, reason, &json(bill)?)
}

/// Shared cancellation; cancel and move-to-bin both come here, so stock goes back once.
fn cancel_in(
    tx: &Transaction<'_>,
    business_id: &str,
    input: &CancelPurchaseInput,
    hash: &str,
) -> Result<(store::Stored, store::Stored), String> {
    // Check request key conflicts before the now-cancelled status.
    if replay(tx, &input.idempotency_key, hash)?.is_some() {
        return Err("Purchase operation already completed".into());
    }
    let before = load_in_business(tx, business_id, &input.purchase_id)?;
    guard(tx, &before, input.expected_revision)?;
    let id = before.bill.id.as_str();
    store::begin_edit(tx, id, before.bill.revision, "CANCELLED")?;
    store::cancel_header(tx, id)?;
    let after = load(tx, id)?;
    reverse_purchases(tx, business_id, id, after.bill.revision, &input.reason)?;
    refresh_rates(tx, business_id, &before.bill.lines)?;
    store::end_edit(tx, id)?;
    remember(tx, &after.bill, "CANCELLED", &input.reason)?;
    store::record_operation(tx, &input.idempotency_key, hash, id, &json(&after.bill)?)?;
    audit(
        tx,
        business_id,
        "purchase",
        id,
        "PURCHASE_CANCELLED",
        Some(json(&before.bill)?),
        &serde_json::json!({"purchase":after.bill,"reason":input.reason,"actor":"local-owner"}),
    )?;
    Ok((before, after))
}

fn request_key(value: &str) -> Result<String, String> {
    text(value, "Request key", 128, true)
}

fn optional_date(value: &Option<String>, field: &str) -> Result<Option<String>, String> {
    value
        .as_deref()
        .map(str::trim)
        .filter(|v| !v.is_empty())
        .map(|v| numbering::date(v, field).map(|_| v.to_string()))
        .transpose()
}

impl Backend {
    /// Totals as they would be saved; writes nothing and reserves no number.
    pub fn preview_purchase(&self, input: PurchaseInput) -> Result<PurchaseTotals, String> {
        let c = self.connection()?;
        let business = required_business(&c)?;
        calculate(&c, &business.id, &purchase::canonical(&input)?)
    }

    /// Indicative next number for a bill date; the real number is taken only on save.
    pub fn preview_purchase_number(&self, bill_date: &str) -> Result<String, String> {
        let year = financial_year(bill_date)?;
        let c = self.connection()?;
        let business = required_business(&c)?;
        Ok(purchase::number(
            &year,
            store::next_serial(&c, &business.id, &year)?,
        ))
    }

    pub fn create_purchase(&self, input: PurchaseInput) -> Result<PurchaseBill, String> {
        let canonical = purchase::canonical(&input)?;
        let hash = sqlite::checksum(json(&("PURCHASE", &canonical))?.as_bytes());
        let mut c = self.connection()?;
        let tx = c
            .transaction_with_behavior(TransactionBehavior::Immediate)
            .map_err(sqlite::error)?;
        if let Some((id, previous)) = store::request(&tx, &canonical.idempotency_key)? {
            if previous != hash {
                return Err("This request key already saved a different purchase. Reload the saved purchase or start a new one.".into());
            }
            return Ok(load(&tx, &id)?.bill);
        }
        let business = required_business(&tx)?;
        let totals = calculate(&tx, &business.id, &canonical)?;
        let supplier = supplier(&tx, &business.id, &canonical.supplier_id)?;
        let year = financial_year(&canonical.bill_date)?;
        let key = check_bill_no(
            &tx,
            &business.id,
            &supplier,
            &year,
            &canonical.supplier_bill_no,
            None,
        )?;
        payments_out::check_room(
            &tx,
            &business.id,
            &supplier.id,
            money::paise(&totals.total_paise, "Total")?,
        )?;
        let (series_id, serial) = store::allocate(&tx, &business.id, &year)?;
        let number = purchase::number(&year, serial);
        let id = sqlite::id();
        store::insert(
            &tx,
            store::NewPurchase {
                id: &id,
                business_id: &business.id,
                supplier: &supplier,
                series_id: &series_id,
                year: &year,
                number: &number,
                bill_no_key: key.as_deref(),
                input: &canonical,
                request_hash: &hash,
                totals: &amounts(&totals)?,
                now: &sqlite::timestamp(),
            },
        )?;
        write_lines(&tx, &id, &business.id, &totals)?;
        let saved = load(&tx, &id)?;
        post_purchase(
            &tx,
            &business.id,
            &saved.bill,
            &saved.created_at,
            SaleEvent::Issued,
        )?;
        refresh_rates(&tx, &business.id, &saved.bill.lines)?;
        remember(&tx, &saved.bill, "SAVED", "Original saved purchase")?;
        audit(
            &tx,
            &business.id,
            "purchase",
            &id,
            "PURCHASE_SAVED",
            None,
            &serde_json::json!({"purchase":saved.bill,"actor":"local-owner"}),
        )?;
        if let Some(paid) = &canonical.paid_now {
            payments_out::record_paid_now(&tx, &business.id, &saved.bill, paid)?;
        }
        store::clear_saved_draft(&tx, &canonical.idempotency_key)?;
        let saved = load(&tx, &id)?;
        tx.commit().map_err(sqlite::error)?;
        Ok(saved.bill)
    }

    /// Edit an active, unpaid purchase: same supplier and financial year; old PURCHASE rows
    /// are reversed and the new lines posted in the same transaction.
    pub fn amend_purchase(&self, input: AmendPurchaseInput) -> Result<PurchaseBill, String> {
        let reason = text(&input.reason, "Edit reason", 1000, true)?;
        let purchase_id = text(&input.purchase_id, "Purchase", 128, true)?;
        let canonical = purchase::canonical(&input.input)?;
        if canonical.paid_now.is_some() {
            return Err(
                "Paid now is only for a new bill; pay an edited bill with Payment-Out".into(),
            );
        }
        let hash = sqlite::checksum(
            json(&(
                "AMEND_PURCHASE",
                &purchase_id,
                input.expected_revision,
                &canonical,
                &reason,
            ))?
            .as_bytes(),
        );
        let mut c = self.connection()?;
        let tx = c
            .transaction_with_behavior(TransactionBehavior::Immediate)
            .map_err(sqlite::error)?;
        if let Some(bill) = replay(&tx, &canonical.idempotency_key, &hash)? {
            return Ok(bill);
        }
        let business = required_business(&tx)?;
        let before = load_in_business(&tx, &business.id, &purchase_id)?;
        guard(&tx, &before, input.expected_revision)?;
        let year = financial_year(&canonical.bill_date)?;
        if before.bill.supplier_id != canonical.supplier_id || before.financial_year != year {
            return Err("An edit must keep the supplier and the financial year".into());
        }
        let totals = calculate(&tx, &business.id, &canonical)?;
        let supplier = supplier(&tx, &business.id, &canonical.supplier_id)?;
        let key = check_bill_no(
            &tx,
            &business.id,
            &supplier,
            &year,
            &canonical.supplier_bill_no,
            Some(&purchase_id),
        )?;
        // Unpaid bill: its To pay is its old total, replaced by the new total.
        payments_out::check_room(
            &tx,
            &business.id,
            &supplier.id,
            money::paise(&totals.total_paise, "Total")?
                .saturating_sub(money::paise(&before.bill.total_paise, "Total")?),
        )?;
        store::begin_edit(&tx, &purchase_id, before.bill.revision, "AMENDED")?;
        store::delete_lines(&tx, &purchase_id)?;
        store::amend_header(
            &tx,
            &purchase_id,
            &canonical,
            key.as_deref(),
            &amounts(&totals)?,
        )?;
        write_lines(&tx, &purchase_id, &business.id, &totals)?;
        let after = load(&tx, &purchase_id)?;
        // FIN-06 mirror: old rows go back (with any normalising adjustment), then new rows post.
        reverse_purchases(
            &tx,
            &business.id,
            &purchase_id,
            after.bill.revision,
            &reason,
        )?;
        post_purchase(
            &tx,
            &business.id,
            &after.bill,
            &after.created_at,
            SaleEvent::Amended,
        )?;
        refresh_rates(
            &tx,
            &business.id,
            before.bill.lines.iter().chain(&after.bill.lines),
        )?;
        store::end_edit(&tx, &purchase_id)?;
        remember(&tx, &after.bill, "AMENDED", &reason)?;
        store::record_operation(
            &tx,
            &canonical.idempotency_key,
            &hash,
            &purchase_id,
            &json(&after.bill)?,
        )?;
        audit(
            &tx,
            &business.id,
            "purchase",
            &purchase_id,
            "PURCHASE_AMENDED",
            Some(json(&before.bill)?),
            &serde_json::json!({"purchase":after.bill,"reason":reason,"actor":"local-owner"}),
        )?;
        tx.commit().map_err(sqlite::error)?;
        Ok(after.bill)
    }

    pub fn cancel_purchase(&self, mut input: CancelPurchaseInput) -> Result<PurchaseBill, String> {
        input.idempotency_key = request_key(&input.idempotency_key)?;
        input.purchase_id = text(&input.purchase_id, "Purchase", 128, true)?;
        input.reason = text(&input.reason, "Cancellation reason", 1000, true)?;
        let hash = sqlite::checksum(json(&("CANCEL_PURCHASE", &input))?.as_bytes());
        let mut c = self.connection()?;
        let tx = c
            .transaction_with_behavior(TransactionBehavior::Immediate)
            .map_err(sqlite::error)?;
        if let Some(bill) = replay(&tx, &input.idempotency_key, &hash)? {
            return Ok(bill);
        }
        let business = required_business(&tx)?;
        let (_, after) = cancel_in(&tx, &business.id, &input, &hash)?;
        tx.commit().map_err(sqlite::error)?;
        Ok(after.bill)
    }

    /// Audited cancel plus a purchase Recycle Bin entry. Restore and permanent delete are on hold.
    pub fn move_purchase_to_bin(
        &self,
        mut input: MovePurchaseToBinInput,
    ) -> Result<PurchaseBinEntry, String> {
        input.idempotency_key = request_key(&input.idempotency_key)?;
        input.purchase_id = text(&input.purchase_id, "Purchase", 128, true)?;
        input.reason = text(&input.reason, "Move to Recycle Bin reason", 1000, true)?;
        let hash = sqlite::checksum(json(&("MOVE_PURCHASE_TO_BIN", &input))?.as_bytes());
        let mut c = self.connection()?;
        let tx = c
            .transaction_with_behavior(TransactionBehavior::Immediate)
            .map_err(sqlite::error)?;
        let business = required_business(&tx)?;
        if let Some((purchase_id, previous)) =
            store::bin_request(&tx, &business.id, &input.idempotency_key)?
        {
            if previous != hash {
                return Err("Recycle Bin request key already used for different data".into());
            }
            return store::bin_entry(&tx, &business.id, &purchase_id)?
                .ok_or_else(|| "Purchase Recycle Bin entry was not found".into());
        }
        let (before, after) = cancel_in(
            &tx,
            &business.id,
            &CancelPurchaseInput {
                purchase_id: input.purchase_id.clone(),
                expected_revision: input.expected_revision,
                idempotency_key: input.idempotency_key.clone(),
                reason: input.reason.clone(),
            },
            &hash,
        )?;
        let original = store::revisions(&tx, &before.bill.id)?
            .into_iter()
            .find(|row| row.0 == before.bill.revision)
            .map(|row| row.4)
            .ok_or("Purchase revision is missing; use the recovery guide")?;
        let id = sqlite::id();
        store::insert_bin(
            &tx,
            store::NewBinEntry {
                id: &id,
                business_id: &business.id,
                key: &input.idempotency_key,
                hash: &hash,
                reason: &input.reason,
                original: &original,
                before: &before.bill,
            },
        )?;
        let entry = store::bin_entry(&tx, &business.id, &before.bill.id)?
            .ok_or("Purchase Recycle Bin entry was not saved")?;
        audit(
            &tx,
            &business.id,
            "purchase",
            &before.bill.id,
            "PURCHASE_MOVED_TO_BIN",
            Some(json(&before.bill)?),
            &serde_json::json!({"purchase":after.bill,"entry":entry,"reason":input.reason,"actor":"local-owner","source":"desktop"}),
        )?;
        tx.commit().map_err(sqlite::error)?;
        Ok(entry)
    }

    /// One bill with lines, every revision and its Recycle Bin entry, if any.
    pub fn get_purchase(&self, id: &str) -> Result<PurchaseDetail, String> {
        let id = text(id, "Purchase", 128, true)?;
        let mut c = self.connection()?;
        let tx = c
            .transaction_with_behavior(TransactionBehavior::Deferred)
            .map_err(sqlite::error)?;
        let business = required_business(&tx)?;
        let stored = load_in_business(&tx, &business.id, &id)?;
        let revisions = store::revisions(&tx, &id)?
            .into_iter()
            .map(|(revision, action, reason, created_at, snapshot)| {
                Ok(PurchaseRevision {
                    revision,
                    action,
                    reason,
                    created_at,
                    purchase: serde_json::from_str(&snapshot)
                        .map_err(|_| "Stored purchase revision is unreadable")?,
                })
            })
            .collect::<Result<Vec<_>, String>>()?;
        let detail = PurchaseDetail {
            bin_entry: store::bin_entry(&tx, &business.id, &id)?,
            stock_posted: stock::has_source_movements(&tx, &business.id, "PURCHASE", &id)?,
            purchase: stored.bill,
            revisions,
        };
        tx.commit().map_err(sqlite::error)?;
        Ok(detail)
    }

    /// Purchases newest first (bill date, then save order).
    pub fn list_purchases(&self, mut filter: PurchaseFilter) -> Result<PurchasePage, String> {
        if filter.offset < 0 || filter.limit < 1 || filter.limit > MAX_PAGE {
            return Err(format!(
                "Purchase page must have offset 0 or more and limit 1–{MAX_PAGE}"
            ));
        }
        filter.from_date = optional_date(&filter.from_date, "From date")?;
        filter.to_date = optional_date(&filter.to_date, "To date")?;
        filter.supplier_id = filter
            .supplier_id
            .as_deref()
            .map(str::trim)
            .filter(|v| !v.is_empty())
            .map(str::to_string);
        filter.status = filter
            .status
            .as_deref()
            .map(str::trim)
            .filter(|v| !v.is_empty())
            .map(|v| match v {
                "ACTIVE" | "CANCELLED" => Ok(v.to_string()),
                _ => Err("Purchase status must be ACTIVE or CANCELLED".to_string()),
            })
            .transpose()?;
        let search = filter
            .search
            .as_deref()
            .map(|v| text(v, "Purchase search", MAX_SEARCH, false))
            .transpose()?
            .filter(|v| !v.is_empty());
        let number_search = search.as_deref().map(str::to_lowercase);
        let bill_no_search = search.as_deref().and_then(purchase::bill_no_key);
        let c = self.connection()?;
        let business = required_business(&c)?;
        store::list(
            &c,
            store::ListArgs {
                business_id: &business.id,
                filter: &filter,
                number_search: number_search.as_deref(),
                bill_no_search: bill_no_search.as_deref(),
            },
        )
    }

    /// Last buy rate per unit and the 5 newest active purchase lines (Alt+Down history).
    pub fn item_purchase_rates(&self, item_id: &str) -> Result<ItemPurchaseRates, String> {
        let item_id = text(item_id, "Item", 128, true)?;
        let c = self.connection()?;
        let business = required_business(&c)?;
        store::item_rates(&c, &business.id, &item_id, RATE_HISTORY)
    }

    /// Singleton purchase draft, separate from the sale draft. A late save for a bill that
    /// is already saved is ignored, so a saved bill never comes back as a draft.
    pub fn save_purchase_draft(&self, input: PurchaseInput) -> Result<(), String> {
        if input.idempotency_key.is_empty() || input.idempotency_key.len() > 128 {
            return Err("Draft requires a request key of 1–128 bytes".into());
        }
        let draft = json(&input)?;
        if draft.len() > MAX_DRAFT_BYTES {
            return Err("Draft is too large".into());
        }
        let mut c = self.connection()?;
        let tx = c
            .transaction_with_behavior(TransactionBehavior::Immediate)
            .map_err(sqlite::error)?;
        let business = required_business(&tx)?;
        if store::request(&tx, &input.idempotency_key)?.is_none() {
            store::save_draft(&tx, &business.id, &input.idempotency_key, &draft)?;
        }
        tx.commit().map_err(sqlite::error)?;
        Ok(())
    }

    pub fn purchase_draft(&self) -> Result<Option<PurchaseInput>, String> {
        let c = self.connection()?;
        store::working_draft(&c)?
            .map(|draft| {
                serde_json::from_str(&draft)
                    .map_err(|_| "Saved purchase draft is unreadable".into())
            })
            .transpose()
    }

    pub fn clear_purchase_draft(&self) -> Result<(), String> {
        let c = self.connection()?;
        store::clear_draft(&c)
    }
}

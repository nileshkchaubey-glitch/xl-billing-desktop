//! Payment-Out (#100, spec #48 section 6, FIN-15). Every write runs in ONE immediate
//! transaction: replay check, supplier and balance checks, rows, audit. Allocation is
//! exact (no advance, owner answer 4a) to purchase bills or the supplier's single opening
//! To pay (owner answer 5a). Reversal is audited and moves the payment to its Recycle Bin;
//! restore and permanent delete are on hold. To pay is kept apart from To receive.
use super::{
    dto::*,
    purchases::supplier,
    stock::today,
    support::{audit, json, required_business, text},
    Backend,
};
use crate::{
    domain::{money, numbering, purchase},
    infrastructure::{payments_out as store, purchases, queries, sqlite},
};
use rusqlite::{Connection, Transaction, TransactionBehavior};
use std::collections::HashSet;

const MAX_ALLOCATIONS: usize = 500;
const MAX_PAGE: i64 = 500;
const MAX_NOTES: usize = 4000;
/// Request keys of "Paid now" payments; refused for independent Payment-Out.
const PAID_NOW_PREFIX: &str = "purchase:";
const OPENING_REFERENCE: &str = "Opening To pay";

fn rupees(paise: i64) -> String {
    format!("₹{}.{:02}", paise / 100, paise % 100)
}

fn add(a: i64, b: i64) -> Result<i64, String> {
    a.checked_add(b)
        .ok_or_else(|| "To pay exceeds the supported money limit".into())
}

/// India-local business day of a stored UTC timestamp.
fn india_day(at: &str) -> Result<String, String> {
    Ok(chrono::DateTime::parse_from_rfc3339(at)
        .map_err(|_| "Stored timestamp is invalid")?
        .with_timezone(&chrono::FixedOffset::east_opt(19_800).ok_or("Invalid business timezone")?)
        .format("%Y-%m-%d")
        .to_string())
}

/// A saved payment of this business; its allocations must add up to its amount.
pub(super) fn load_payment(
    c: &Connection,
    business_id: &str,
    id: &str,
) -> Result<SupplierPayment, String> {
    let (payment, business) = store::payment(c, id)?;
    if business != business_id {
        return Err("Payment-Out was not found".into());
    }
    let sum = payment.allocations.iter().try_fold(0_i64, |sum, a| {
        add(sum, money::paise(&a.amount_paise, "Allocation")?)
    })?;
    if sum != money::paise(&payment.amount_paise, "Payment-Out")? {
        return Err(
            "Stored Payment-Out allocation invariant failed; use the recovery guide".into(),
        );
    }
    Ok(payment)
}

fn detail(c: &Connection, business_id: &str, id: &str) -> Result<SupplierPaymentDetail, String> {
    Ok(SupplierPaymentDetail {
        payment: load_payment(c, business_id, id)?,
        bin_entry: store::bin_entry(c, business_id, id)?,
    })
}

fn opening_in(c: &Connection, business_id: &str, id: &str) -> Result<OpeningPayable, String> {
    let (opening, business) = store::opening(c, id)?;
    if business != business_id {
        return Err("Opening To pay was not found".into());
    }
    Ok(opening)
}

/// Every due of a supplier (zero dues included): opening first, then bills oldest first.
pub(super) fn all_dues(
    c: &Connection,
    business_id: &str,
    supplier_id: &str,
) -> Result<Vec<SupplierDue>, String> {
    let mut dues = vec![];
    if let Some(id) = store::opening_of_supplier(c, business_id, supplier_id)? {
        let o = opening_in(c, business_id, &id)?;
        dues.push(SupplierDue {
            kind: "OPENING".into(),
            id: o.id,
            reference: OPENING_REFERENCE.into(),
            supplier_bill_no: None,
            date: o.opening_date,
            due_date: None,
            total_paise: o.amount_paise,
            paid_paise: o.paid_paise,
            due_paise: o.due_paise,
        });
    }
    for (id, number, bill_no, date, due_date, total, paid) in
        store::active_bills(c, business_id, supplier_id)?
    {
        let due = total
            .checked_sub(paid)
            .filter(|n| *n >= 0 && paid >= 0)
            .ok_or("Stored purchase payment invariant failed; use the recovery guide")?;
        dues.push(SupplierDue {
            kind: "PURCHASE".into(),
            id,
            reference: number,
            supplier_bill_no: bill_no,
            date,
            due_date,
            total_paise: total.to_string(),
            paid_paise: paid.to_string(),
            due_paise: due.to_string(),
        });
    }
    // Oldest first; on the same day the opening comes before bills (stable sort).
    dues.sort_by(|a, b| a.date.cmp(&b.date));
    Ok(dues)
}

/// To pay = active purchase totals + opening To pay − active allocations (checked, FIN-10).
pub(super) fn to_pay(
    c: &Connection,
    business_id: &str,
    supplier: &Party,
) -> Result<SupplierToPay, String> {
    let (mut purchases, mut opening, mut paid, mut due) = (0_i64, 0_i64, 0_i64, 0_i64);
    for d in all_dues(c, business_id, &supplier.id)? {
        let total = money::paise(&d.total_paise, "Total")?;
        if d.kind == "OPENING" {
            opening = add(opening, total)?;
        } else {
            purchases = add(purchases, total)?;
        }
        paid = add(paid, money::paise(&d.paid_paise, "Paid")?)?;
        due = add(due, money::paise(&d.due_paise, "Due")?)?;
    }
    let check = i128::from(purchases) + i128::from(opening) - i128::from(paid);
    if check != i128::from(due) {
        return Err("Stored To pay invariant failed; use the recovery guide".into());
    }
    Ok(SupplierToPay {
        supplier_id: supplier.id.clone(),
        supplier_name: supplier.name.clone(),
        purchases_paise: purchases.to_string(),
        opening_paise: opening.to_string(),
        paid_paise: paid.to_string(),
        to_pay_paise: due.to_string(),
    })
}

/// Refuse a write that would push the supplier's To pay beyond i64 (FIN-10).
pub(super) fn check_room(
    c: &Connection,
    business_id: &str,
    supplier_id: &str,
    extra: i64,
) -> Result<(), String> {
    let party = queries::party(c, supplier_id, business_id)?;
    let current = money::paise(&to_pay(c, business_id, &party)?.to_pay_paise, "To pay")?;
    current
        .checked_add(extra)
        .ok_or("Supplier To pay would exceed the supported money limit; nothing was saved")?;
    Ok(())
}

/// "Paid now" on a new purchase bill: one allocated Payment-Out in the caller's save
/// transaction. The caller already checked 0 < amount ≤ total.
pub(super) fn record_paid_now(
    tx: &Transaction<'_>,
    business_id: &str,
    bill: &PurchaseBill,
    paid: &PaidNowInput,
) -> Result<(), String> {
    let amount = money::paise(&paid.amount_paise, "Paid now")?;
    let id = sqlite::id();
    let key = format!("{PAID_NOW_PREFIX}{}", bill.id);
    let hash = sqlite::checksum(json(&("PAID_NOW", &bill.id, paid))?.as_bytes());
    store::insert_payment(
        tx,
        store::NewPayment {
            id: &id,
            business_id,
            supplier_id: &bill.supplier_id,
            payment_date: &bill.bill_date,
            amount,
            method: &paid.method,
            reference: &paid.reference,
            notes: "",
            paid_now_for: Some(&bill.id),
            key: &key,
            hash: &hash,
        },
    )?;
    store::insert_allocation(tx, &id, "PURCHASE", &bill.id, amount)?;
    let payment = load_payment(tx, business_id, &id)?;
    audit(
        tx,
        business_id,
        "payment_out",
        &id,
        "PAYMENT_OUT_PAID_NOW",
        None,
        &serde_json::json!({"payment":payment,"purchaseId":bill.id,"actor":"local-owner","source":"desktop"}),
    )
}

/// Validated, sorted request: the hash does not depend on allocation order.
fn canonical(mut input: SupplierPaymentInput) -> Result<SupplierPaymentInput, String> {
    input.idempotency_key = text(&input.idempotency_key, "Request key", 128, true)?;
    if input.idempotency_key.starts_with(PAID_NOW_PREFIX) {
        return Err("Reserved Payment-Out request key".into());
    }
    input.supplier_id = text(&input.supplier_id, "Supplier", 128, true)?;
    numbering::date(&input.payment_date, "Payment date")?;
    input.method = purchase::payment_method(&input.method)?;
    input.reference = purchase::payment_reference(&input.reference)?;
    input.notes = text(&input.notes, "Notes", MAX_NOTES, false)?;
    let amount = money::paise(input.amount_paise.trim(), "Payment amount")?;
    if amount == 0 || input.allocations.is_empty() || input.allocations.len() > MAX_ALLOCATIONS {
        return Err(format!(
            "Payment-Out needs a positive amount and 1–{MAX_ALLOCATIONS} bills"
        ));
    }
    input.amount_paise = amount.to_string();
    let mut seen = HashSet::new();
    let mut sum = 0_i64;
    for a in &mut input.allocations {
        a.kind = a.kind.trim().to_ascii_uppercase();
        if a.kind != "PURCHASE" && a.kind != "OPENING" {
            return Err("Allocation must be to a PURCHASE bill or the OPENING To pay".into());
        }
        a.target_id = text(&a.target_id, "Allocated bill", 128, true)?;
        if !seen.insert((a.kind.clone(), a.target_id.clone())) {
            return Err("Each bill may be allocated only once".into());
        }
        let n = money::paise(a.amount_paise.trim(), "Allocation")?;
        if n == 0 {
            return Err("Allocation must be positive".into());
        }
        a.amount_paise = n.to_string();
        a.expected_due_paise =
            money::paise(a.expected_due_paise.trim(), "Expected due")?.to_string();
        sum = sum
            .checked_add(n)
            .ok_or("Allocation total exceeds supported money limit")?;
    }
    if sum != amount {
        return Err(format!(
            "Allocations ({}) must exactly equal the payment amount ({}); advance payment is not supported",
            rupees(sum),
            rupees(amount)
        ));
    }
    input
        .allocations
        .sort_by(|a, b| (&a.kind, &a.target_id).cmp(&(&b.kind, &b.target_id)));
    Ok(input)
}

/// Re-check one allocation against the bill as it is now (stale balance, over-due, date).
fn check_allocation(
    tx: &Transaction<'_>,
    business_id: &str,
    input: &SupplierPaymentInput,
    a: &SupplierPaymentAllocationInput,
) -> Result<(), String> {
    let (label, supplier_id, date, due) = if a.kind == "PURCHASE" {
        let stored = purchases::header(tx, &a.target_id)?;
        if stored.business_id != business_id {
            return Err("Purchase bill was not found".into());
        }
        if stored.bill.status != "ACTIVE" {
            return Err(format!(
                "{} is cancelled; it cannot be paid",
                stored.bill.purchase_number
            ));
        }
        (
            stored.bill.purchase_number,
            stored.bill.supplier_id,
            stored.bill.bill_date,
            money::paise(&stored.bill.to_pay_paise, "To pay")?,
        )
    } else {
        let o = opening_in(tx, business_id, &a.target_id)?;
        (
            OPENING_REFERENCE.to_string(),
            o.supplier_id,
            o.opening_date,
            money::paise(&o.due_paise, "Opening due")?,
        )
    };
    if supplier_id != input.supplier_id {
        return Err(format!("{label} belongs to another supplier"));
    }
    if money::paise(&a.expected_due_paise, "Expected due")? != due {
        return Err(format!(
            "{label} changed: To pay is now {}. Reload and allocate again.",
            rupees(due)
        ));
    }
    if money::paise(&a.amount_paise, "Allocation")? > due {
        return Err(format!(
            "Allocation to {label} is more than its To pay ({})",
            rupees(due)
        ));
    }
    if input.payment_date < date {
        return Err(format!(
            "Payment date cannot be before the date of {label} ({date})"
        ));
    }
    Ok(())
}

fn statement_rows(
    c: &Connection,
    business_id: &str,
    supplier_id: &str,
) -> Result<Vec<(SupplierStatementRow, String, u8)>, String> {
    let mut rows = vec![];
    let mut push = |id: String,
                    date: String,
                    at: String,
                    rank: u8,
                    kind: &str,
                    reference: String,
                    added: i64,
                    paid: i64| {
        rows.push((
            SupplierStatementRow {
                id,
                date,
                kind: kind.into(),
                reference,
                added_paise: added.to_string(),
                paid_paise: paid.to_string(),
                balance_paise: String::new(),
            },
            at,
            rank,
        ));
    };
    for (id, revision, date, delta, at) in store::statement_openings(c, business_id, supplier_id)? {
        let (kind, reference) = if revision == 1 {
            ("OPENING_PAYABLE", OPENING_REFERENCE.to_string())
        } else {
            (
                "OPENING_PAYABLE_CORRECTION",
                "Opening To pay correction".to_string(),
            )
        };
        let magnitude = delta
            .checked_abs()
            .ok_or("Stored opening To pay change is out of range")?;
        let (added, paid) = if delta >= 0 {
            (magnitude, 0)
        } else {
            (0, magnitude)
        };
        push(
            format!("{id}:{revision}"),
            date,
            at,
            0,
            kind,
            reference,
            added,
            paid,
        );
    }
    for (id, number, date, total, status, at, cancelled_at) in
        store::statement_bills(c, business_id, supplier_id)?
    {
        push(
            id.clone(),
            date.clone(),
            at,
            1,
            "PURCHASE",
            number.clone(),
            total,
            0,
        );
        if status == "CANCELLED" {
            let at = cancelled_at.ok_or("Purchase cancellation record is missing")?;
            let day = india_day(&at)?.max(date);
            push(
                format!("cancel:{id}"),
                day,
                at,
                2,
                "PURCHASE_CANCELLED",
                number,
                0,
                total,
            );
        }
    }
    for (id, date, amount, method, reference, status, at, reversed_at) in
        store::statement_payments(c, business_id, supplier_id)?
    {
        let label = if reference.is_empty() {
            method
        } else {
            format!("{method} {reference}")
        };
        push(
            id.clone(),
            date.clone(),
            at,
            3,
            "PAYMENT_OUT",
            label.clone(),
            0,
            amount,
        );
        if status == "REVERSED" {
            let at = reversed_at.ok_or("Payment-Out reversal time is missing")?;
            let day = india_day(&at)?.max(date);
            push(
                format!("reversal:{id}"),
                day,
                at,
                4,
                "PAYMENT_OUT_REVERSED",
                label,
                amount,
                0,
            );
        }
    }
    // Business day, then the moment it was recorded, so a reversal comes before the
    // cancellation it allowed.
    rows.sort_by(|a, b| (&a.0.date, &a.1, a.2, &a.0.id).cmp(&(&b.0.date, &b.1, b.2, &b.0.id)));
    Ok(rows)
}

fn optional_date(value: Option<String>, field: &str) -> Result<Option<String>, String> {
    value
        .map(|v| v.trim().to_string())
        .filter(|v| !v.is_empty())
        .map(|v| numbering::date(&v, field).map(|_| v))
        .transpose()
}

impl Backend {
    /// One opening "To pay" per supplier (owner answer 5a).
    pub fn create_opening_payable(
        &self,
        mut input: OpeningPayableInput,
    ) -> Result<OpeningPayable, String> {
        input.idempotency_key = text(&input.idempotency_key, "Request key", 128, true)?;
        input.supplier_id = text(&input.supplier_id, "Supplier", 128, true)?;
        input.opening_date = input.opening_date.trim().to_string();
        numbering::date(&input.opening_date, "Opening date")?;
        if input.opening_date > today()? {
            return Err("Opening date cannot be in the future".into());
        }
        let amount = money::paise(input.amount_paise.trim(), "Opening To pay")?;
        if amount == 0 {
            return Err("Opening To pay must be more than 0".into());
        }
        input.amount_paise = amount.to_string();
        input.notes = text(&input.notes, "Notes", MAX_NOTES, false)?;
        let hash = sqlite::checksum(json(&("OPENING_PAYABLE", &input))?.as_bytes());
        let mut c = self.connection()?;
        let tx = c
            .transaction_with_behavior(TransactionBehavior::Immediate)
            .map_err(sqlite::error)?;
        let business = required_business(&tx)?;
        if let Some((id, previous)) = store::opening_request(&tx, &input.idempotency_key)? {
            if previous != hash {
                return Err("This request key already saved a different opening To pay".into());
            }
            return opening_in(&tx, &business.id, &id);
        }
        let party = supplier(&tx, &business.id, &input.supplier_id)?;
        if store::opening_of_supplier(&tx, &business.id, &party.id)?.is_some() {
            return Err(format!(
                "{} already has an opening To pay. Correct it instead of adding another.",
                party.name
            ));
        }
        check_room(&tx, &business.id, &party.id, amount)?;
        let id = sqlite::id();
        store::insert_opening(
            &tx,
            store::NewOpening {
                id: &id,
                business_id: &business.id,
                input: &input,
                amount,
                hash: &hash,
            },
        )?;
        let opening = opening_in(&tx, &business.id, &id)?;
        audit(
            &tx,
            &business.id,
            "opening_payable",
            &id,
            "OPENING_PAYABLE_CREATED",
            None,
            &serde_json::json!({"opening":opening,"actor":"local-owner"}),
        )?;
        tx.commit().map_err(sqlite::error)?;
        Ok(opening)
    }

    /// Audited correction (new version dated today); never below what is already paid.
    pub fn correct_opening_payable(
        &self,
        mut input: OpeningPayableCorrectionInput,
    ) -> Result<OpeningPayable, String> {
        input.idempotency_key = text(&input.idempotency_key, "Request key", 128, true)?;
        input.id = text(&input.id, "Opening To pay", 128, true)?;
        input.reason = text(&input.reason, "Correction reason", 1000, true)?;
        let amount = money::paise(input.amount_paise.trim(), "Corrected opening To pay")?;
        input.amount_paise = amount.to_string();
        if input.expected_revision < 1 || input.expected_revision == i64::MAX {
            return Err("Invalid expected opening revision".into());
        }
        let hash = sqlite::checksum(json(&("CORRECT_OPENING_PAYABLE", &input))?.as_bytes());
        let mut c = self.connection()?;
        let tx = c
            .transaction_with_behavior(TransactionBehavior::Immediate)
            .map_err(sqlite::error)?;
        if let Some((previous, snapshot)) = store::operation(&tx, &input.idempotency_key)? {
            if previous != hash {
                return Err("This request key was already used for different data".into());
            }
            return serde_json::from_str(&snapshot)
                .map_err(|_| "Stored opening To pay correction is unreadable".into());
        }
        let business = required_business(&tx)?;
        let before = opening_in(&tx, &business.id, &input.id)?;
        if before.revision != input.expected_revision {
            return Err("Opening To pay changed. Reload before correcting it.".into());
        }
        let day = today()?;
        if day < before.opening_date
            || store::opening_latest_payment_date(&tx, &input.id)?.is_some_and(|d| d > day)
        {
            return Err(
                "Opening To pay correction cannot precede its date or an allocated payment date"
                    .into(),
            );
        }
        if amount < money::paise(&before.paid_paise, "Opening paid")? {
            return Err("Corrected opening To pay cannot be below what is already paid. Reverse the Payment-Out first.".into());
        }
        let old = money::paise(&before.amount_paise, "Opening To pay")?;
        check_room(
            &tx,
            &business.id,
            &before.supplier_id,
            amount.saturating_sub(old),
        )?;
        store::append_opening_version(&tx, &input, amount, &day)?;
        let after = opening_in(&tx, &business.id, &input.id)?;
        audit(
            &tx,
            &business.id,
            "opening_payable",
            &input.id,
            "OPENING_PAYABLE_CORRECTED",
            Some(json(&before)?),
            &serde_json::json!({"opening":after,"reason":input.reason,"actor":"local-owner"}),
        )?;
        store::record_operation(
            &tx,
            &input.idempotency_key,
            &hash,
            "OPENING_PAYABLE_CORRECTED",
            &input.id,
            &json(&after)?,
        )?;
        tx.commit().map_err(sqlite::error)?;
        Ok(after)
    }

    pub fn list_opening_payables(
        &self,
        supplier_id: Option<String>,
    ) -> Result<Vec<OpeningPayable>, String> {
        let c = self.connection()?;
        let business = required_business(&c)?;
        let supplier_id = supplier_id
            .map(|s| s.trim().to_string())
            .filter(|s| !s.is_empty());
        store::opening_ids(&c, &business.id, supplier_id.as_deref())?
            .into_iter()
            .map(|id| opening_in(&c, &business.id, &id))
            .collect()
    }

    /// Payment-Out fully allocated to bills and/or the opening To pay of one supplier.
    pub fn create_payment_out(
        &self,
        input: SupplierPaymentInput,
    ) -> Result<SupplierPayment, String> {
        let input = canonical(input)?;
        let hash = sqlite::checksum(json(&("PAYMENT_OUT", &input))?.as_bytes());
        let mut c = self.connection()?;
        let tx = c
            .transaction_with_behavior(TransactionBehavior::Immediate)
            .map_err(sqlite::error)?;
        let business = required_business(&tx)?;
        if let Some((id, previous)) = store::payment_request(&tx, &input.idempotency_key)? {
            if previous != hash {
                return Err("This request key already saved a different Payment-Out. Reload before retrying.".into());
            }
            return load_payment(&tx, &business.id, &id);
        }
        let party = supplier(&tx, &business.id, &input.supplier_id)?;
        for a in &input.allocations {
            check_allocation(&tx, &business.id, &input, a)?;
        }
        let id = sqlite::id();
        store::insert_payment(
            &tx,
            store::NewPayment {
                id: &id,
                business_id: &business.id,
                supplier_id: &party.id,
                payment_date: &input.payment_date,
                amount: money::paise(&input.amount_paise, "Payment amount")?,
                method: &input.method,
                reference: &input.reference,
                notes: &input.notes,
                paid_now_for: None,
                key: &input.idempotency_key,
                hash: &hash,
            },
        )?;
        for a in &input.allocations {
            store::insert_allocation(
                &tx,
                &id,
                &a.kind,
                &a.target_id,
                money::paise(&a.amount_paise, "Allocation")?,
            )?;
        }
        let payment = load_payment(&tx, &business.id, &id)?;
        audit(
            &tx,
            &business.id,
            "payment_out",
            &id,
            "PAYMENT_OUT",
            None,
            &serde_json::json!({"payment":payment,"actor":"local-owner","source":"desktop"}),
        )?;
        tx.commit().map_err(sqlite::error)?;
        Ok(payment)
    }

    /// Audited reversal with a reason: allocations stop counting (the bills are due again)
    /// and the payment moves to its Recycle Bin. Replay-safe by request key.
    pub fn reverse_payment_out(
        &self,
        mut input: ReversePaymentOutInput,
    ) -> Result<SupplierPaymentDetail, String> {
        input.idempotency_key = text(&input.idempotency_key, "Request key", 128, true)?;
        input.payment_id = text(&input.payment_id, "Payment-Out", 128, true)?;
        input.reason = text(&input.reason, "Reversal reason", 1000, true)?;
        let hash = sqlite::checksum(json(&("REVERSE_PAYMENT_OUT", &input))?.as_bytes());
        let mut c = self.connection()?;
        let tx = c
            .transaction_with_behavior(TransactionBehavior::Immediate)
            .map_err(sqlite::error)?;
        let business = required_business(&tx)?;
        if let Some((payment_id, previous)) =
            store::bin_request(&tx, &business.id, &input.idempotency_key)?
        {
            if previous != hash {
                return Err("This request key was already used for different data".into());
            }
            return detail(&tx, &business.id, &payment_id);
        }
        let before = load_payment(&tx, &business.id, &input.payment_id)?;
        if before.status != "ACTIVE" {
            return Err("Payment-Out is already reversed".into());
        }
        // Reversal raises To pay again: refuse overflow before changing anything.
        check_room(
            &tx,
            &business.id,
            &before.supplier_id,
            money::paise(&before.amount_paise, "Payment-Out")?,
        )?;
        store::reverse(&tx, &input, &hash)?;
        store::insert_bin(&tx, &business.id, &input, &hash, &json(&before)?)?;
        let after = detail(&tx, &business.id, &input.payment_id)?;
        audit(
            &tx,
            &business.id,
            "payment_out",
            &input.payment_id,
            "PAYMENT_OUT_REVERSED",
            Some(json(&before)?),
            &serde_json::json!({"payment":after.payment,"entry":after.bin_entry,"reason":input.reason,"actor":"local-owner","source":"desktop"}),
        )?;
        tx.commit().map_err(sqlite::error)?;
        Ok(after)
    }

    pub fn get_payment_out(&self, id: &str) -> Result<SupplierPaymentDetail, String> {
        let id = text(id, "Payment-Out", 128, true)?;
        let c = self.connection()?;
        let business = required_business(&c)?;
        detail(&c, &business.id, &id)
    }

    /// Payments newest first (payment date, then save order).
    pub fn list_payments_out(
        &self,
        mut filter: SupplierPaymentFilter,
    ) -> Result<SupplierPaymentPage, String> {
        if filter.offset < 0 || filter.limit < 1 || filter.limit > MAX_PAGE {
            return Err(format!(
                "Payment-Out page must have offset 0 or more and limit 1–{MAX_PAGE}"
            ));
        }
        filter.from_date = optional_date(filter.from_date, "From date")?;
        filter.to_date = optional_date(filter.to_date, "To date")?;
        if matches!((&filter.from_date, &filter.to_date), (Some(a), Some(b)) if a > b) {
            return Err("From date cannot be after to date".into());
        }
        filter.supplier_id = filter
            .supplier_id
            .map(|s| s.trim().to_string())
            .filter(|s| !s.is_empty());
        filter.status = filter
            .status
            .map(|s| s.trim().to_string())
            .filter(|s| !s.is_empty())
            .map(|s| match s.as_str() {
                "ACTIVE" | "REVERSED" => Ok(s),
                _ => Err("Payment-Out status must be ACTIVE or REVERSED".to_string()),
            })
            .transpose()?;
        let mut c = self.connection()?;
        let tx = c.transaction().map_err(sqlite::error)?;
        let business = required_business(&tx)?;
        let ids = store::payment_ids(&tx, &business.id, &filter)?;
        let mut total = 0_i64;
        let mut rows = vec![];
        for (position, id) in ids.iter().enumerate() {
            let p = load_payment(&tx, &business.id, id)?;
            if p.status == "ACTIVE" {
                total = total
                    .checked_add(money::paise(&p.amount_paise, "Payment-Out")?)
                    .ok_or("Payment-Out total exceeds the supported money limit")?;
            }
            if position >= filter.offset as usize && rows.len() < filter.limit as usize {
                rows.push(p);
            }
        }
        Ok(SupplierPaymentPage {
            rows,
            total_rows: ids.len() as i64,
            active_total_paise: total.to_string(),
        })
    }

    /// Supplier To pay; a Both party's To receive stays separate (party outstanding).
    pub fn supplier_to_pay(&self, supplier_id: &str) -> Result<SupplierToPay, String> {
        let supplier_id = text(supplier_id, "Supplier", 128, true)?;
        let c = self.connection()?;
        let business = required_business(&c)?;
        let party = queries::party(&c, &supplier_id, &business.id)?;
        to_pay(&c, &business.id, &party)
    }

    /// Bills and opening To pay still due, oldest first ("Allocate oldest first").
    pub fn supplier_open_bills(&self, supplier_id: &str) -> Result<Vec<SupplierDue>, String> {
        let supplier_id = text(supplier_id, "Supplier", 128, true)?;
        let c = self.connection()?;
        let business = required_business(&c)?;
        queries::party(&c, &supplier_id, &business.id)?;
        Ok(all_dues(&c, &business.id, &supplier_id)?
            .into_iter()
            .filter(|d| d.due_paise != "0")
            .collect())
    }

    /// Opening To pay, purchases, cancellations, payments and reversals with a running
    /// To pay. Each bill shows its current amount on its bill date.
    pub fn supplier_statement(
        &self,
        filter: SupplierStatementFilter,
    ) -> Result<SupplierStatement, String> {
        let supplier_id = text(&filter.supplier_id, "Supplier", 128, true)?;
        let from = optional_date(filter.from_date, "From date")?;
        let to = optional_date(filter.to_date, "To date")?;
        if matches!((&from, &to), (Some(a), Some(b)) if a > b) {
            return Err("From date cannot be after to date".into());
        }
        let mut c = self.connection()?;
        let tx = c.transaction().map_err(sqlite::error)?;
        let business = required_business(&tx)?;
        let party = queries::party(&tx, &supplier_id, &business.id)?;
        let (mut running, mut opening, mut added, mut paid) = (0_i64, 0_i64, 0_i64, 0_i64);
        let mut rows = vec![];
        for (mut row, _, _) in statement_rows(&tx, &business.id, &party.id)? {
            let up = money::paise(&row.added_paise, "Added")?;
            let down = money::paise(&row.paid_paise, "Paid")?;
            let net = up.checked_sub(down).ok_or("Statement overflow")?;
            running = running
                .checked_add(net)
                .ok_or("Statement exceeds the supported money limit")?;
            row.balance_paise = running.to_string();
            if from.as_ref().is_some_and(|f| row.date < *f) {
                opening = running;
                continue;
            }
            if to.as_ref().is_some_and(|t| row.date > *t) {
                continue;
            }
            added = add(added, up)?;
            paid = add(paid, down)?;
            rows.push(row);
        }
        let closing = opening
            .checked_add(added)
            .and_then(|n| n.checked_sub(paid))
            .ok_or("Statement exceeds the supported money limit")?;
        Ok(SupplierStatement {
            supplier_id: party.id,
            supplier_name: party.name,
            rows,
            opening_balance_paise: opening.to_string(),
            added_paise: added.to_string(),
            paid_paise: paid.to_string(),
            closing_balance_paise: closing.to_string(),
        })
    }
}

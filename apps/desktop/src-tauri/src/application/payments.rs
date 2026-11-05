//! Receipts are fully allocated and reversible only through an audited transaction.
use super::{
    dto::*,
    invoices::{load_invoice, party_outstanding},
    support::{audit, json, required_business, text},
    Backend,
};
use crate::{
    domain::{money, numbering},
    infrastructure::{finance, openings, queries, sqlite},
};
use rusqlite::{Connection, Transaction, TransactionBehavior};
use std::collections::HashSet;

pub(super) fn filter_valid(filter: &ListFilter) -> Result<(), String> {
    if filter.offset < 0 || !(1..=200).contains(&filter.limit) {
        return Err("Page offset must be nonnegative and limit between 1 and 200".into());
    }
    for date in [&filter.from_date, &filter.to_date].into_iter().flatten() {
        numbering::date(date, "Filter date")?;
    }
    if matches!((&filter.from_date,&filter.to_date),(Some(a),Some(b)) if a>b) {
        return Err("From date cannot be after to date".into());
    }
    Ok(())
}
pub(super) fn load_payment(c: &Connection, id: &str) -> Result<Payment, String> {
    let payment = finance::payment(c, id)?;
    let total = payment
        .allocations
        .iter()
        .map(|a| &a.amount_paise)
        .chain(payment.opening_allocations.iter().map(|a| &a.amount_paise))
        .try_fold(0_i64, |sum, a| {
            sum.checked_add(money::paise(a, "Allocation")?)
                .ok_or_else(|| "Receipt allocation overflow".to_string())
        })?;
    if total != money::paise(&payment.amount_paise, "Receipt")? {
        return Err("Stored receipt allocation invariant failed".into());
    }
    Ok(payment)
}
/// Caller owns BEGIN IMMEDIATE and commit. Both intents use exactly the same
/// financial validation, state change and REVERSED audit; bin intent adds its
/// own immutable event before that same transaction can commit.
pub(super) fn reverse_payment_in(
    tx: &Transaction<'_>,
    input: &ReversePaymentInput,
    hash: &str,
) -> Result<Payment, String> {
    let previous = finance::reversal_request(tx, &input.idempotency_key)?;
    if let Some((id, old)) = previous {
        if hash != old {
            return Err("Reversal idempotency key already used for different data".into());
        }
        return load_payment(tx, &id);
    }
    let before = load_payment(tx, &input.payment_id)?;
    if before.imported {
        return Err("Imported receipts are immutable source history; use a reviewed correction process rather than rewriting them".into());
    }
    if before.idempotency_key.starts_with("invoice:") {
        return Err("Initial invoice receipts cannot be reversed independently".into());
    }
    if before.status != "ACTIVE" {
        return Err("Receipt is already reversed".into());
    }
    // Reversal restores debt, so reject overflow before mutating anything.
    party_outstanding(tx, &before.party_id)?
        .checked_add(money::paise(&before.amount_paise, "Receipt")?)
        .ok_or("Reversal would exceed Party outstanding money limit")?;
    finance::reverse_payment(tx, input, hash)?;
    let after = load_payment(tx, &input.payment_id)?;
    let business = required_business(tx)?;
    audit(
        tx,
        &business.id,
        "payment",
        &input.payment_id,
        "REVERSED",
        Some(json(&before)?),
        &serde_json::json!({"receipt":after,"actor":"local-owner","source":"desktop"}),
    )?;
    Ok(after)
}
impl Backend {
    pub fn create_payment(&self, mut input: PaymentInput) -> Result<Payment, String> {
        text(&input.idempotency_key, "Request key", 128, true)?;
        if input.idempotency_key.starts_with("invoice:")
            || input.idempotency_key.starts_with("legacy:")
        {
            return Err("Reserved receipt request key".into());
        }
        numbering::date(&input.payment_date, "Payment date")?;
        if !["Cash", "Bank", "UPI", "Other"].contains(&input.method.as_str()) {
            return Err("Choose a valid payment method".into());
        }
        input.reference = text(&input.reference, "Reference", 160, false)?;
        input.notes = text(&input.notes, "Notes", 4000, false)?;
        let amount = money::paise(&input.amount_paise, "Receipt amount")?;
        let allocation_count = input.allocations.len() + input.opening_allocations.len();
        if amount == 0 || allocation_count == 0 || allocation_count > 500 {
            return Err("Receipt needs a positive amount and 1–500 allocations".into());
        }
        input.amount_paise = amount.to_string();
        let mut seen = HashSet::new();
        let mut sum = 0_i64;
        for a in &mut input.allocations {
            if !seen.insert(a.invoice_id.clone()) {
                return Err("Each invoice may be allocated only once".into());
            }
            let n = money::paise(&a.amount_paise, "Allocation")?;
            if n == 0 {
                return Err("Allocation must be positive".into());
            }
            a.amount_paise = n.to_string();
            sum = sum
                .checked_add(n)
                .ok_or("Allocation total exceeds supported money limit")?;
        }
        let mut seen_openings = HashSet::new();
        for a in &mut input.opening_allocations {
            if !seen_openings.insert(a.opening_receivable_id.clone()) {
                return Err("Each opening receivable may be allocated only once".into());
            }
            let n = money::paise(&a.amount_paise, "Opening allocation")?;
            if n == 0 {
                return Err("Opening allocation must be positive".into());
            }
            a.amount_paise = n.to_string();
            sum = sum
                .checked_add(n)
                .ok_or("Allocation total exceeds supported money limit")?;
        }
        input
            .opening_allocations
            .sort_by(|a, b| a.opening_receivable_id.cmp(&b.opening_receivable_id));
        if sum != amount {
            return Err(
                "Allocations must exactly equal receipt amount; advances are not supported".into(),
            );
        }
        input
            .allocations
            .sort_by(|a, b| a.invoice_id.cmp(&b.invoice_id));
        let hash = sqlite::checksum(json(&input)?.as_bytes());
        let mut c = self.connection()?;
        let tx = c
            .transaction_with_behavior(TransactionBehavior::Immediate)
            .map_err(sqlite::error)?;
        let previous = finance::payment_request(&tx, &input.idempotency_key)?;
        if let Some((id, old)) = previous {
            if old.as_deref() != Some(&hash) {
                return Err("Receipt idempotency key already saved different data".into());
            }
            return load_payment(&tx, &id);
        }
        let business = required_business(&tx)?;
        queries::party(&tx, &input.party_id, &business.id)?;
        for a in &input.allocations {
            let invoice = load_invoice(&tx, &a.invoice_id)?;
            if invoice.business.id != business.id
                || invoice.party_id != input.party_id
                || invoice.status != "ISSUED"
            {
                return Err("Allocation requires an issued invoice for this Party/business".into());
            }
            if money::paise(&a.amount_paise, "Allocation")?
                > money::paise(&invoice.balance_paise, "Balance")?
            {
                return Err("Allocation exceeds invoice balance".into());
            }
            if input.payment_date < invoice.invoice_date {
                return Err("Payment date cannot precede allocated invoice date".into());
            }
            // Backdating across a recorded reversal/revision would make both
            // the replaced and replacement allocation active in an earlier
            // as-of report. Preserve a single coherent financial timeline.
            let latest_change = finance::latest_invoice_change(&tx, &a.invoice_id)?;
            if latest_change
                .as_ref()
                .is_some_and(|date| input.payment_date < *date)
            {
                return Err("Payment date cannot precede the allocated invoice's latest recorded amendment or reversal business day".into());
            }
        }
        for a in &input.opening_allocations {
            let opening = openings::load(&tx, &a.opening_receivable_id)?;
            if opening.party_id != input.party_id {
                return Err("Opening allocation requires the same Party".into());
            }
            if money::paise(&a.amount_paise, "Opening allocation")?
                > money::paise(&opening.balance_paise, "Opening balance")?
            {
                return Err("Allocation exceeds opening receivable balance".into());
            }
            if input.payment_date < opening.cutoff_date {
                return Err("Payment date cannot precede opening cutoff date".into());
            }
            if openings::latest_change(&tx, &opening.id)?
                .as_ref()
                .is_some_and(|day| input.payment_date < *day)
            {
                return Err("Payment date cannot precede the opening's latest correction or reversal business day".into());
            }
        }
        let id = sqlite::id();
        finance::insert_payment(
            &tx,
            finance::NewPayment {
                id: &id,
                business_id: &business.id,
                input: &input,
                amount,
                hash: &hash,
            },
        )?;
        for a in &input.allocations {
            finance::insert_allocation(
                &tx,
                &id,
                &a.invoice_id,
                money::paise(&a.amount_paise, "Allocation")?,
            )?;
        }
        for a in &input.opening_allocations {
            openings::allocate(
                &tx,
                &id,
                a,
                money::paise(&a.amount_paise, "Opening allocation")?,
            )?;
        }
        let result = load_payment(&tx, &id)?;
        audit(
            &tx,
            &business.id,
            "payment",
            &id,
            "RECEIPT",
            None,
            &serde_json::json!({"receipt":result,"actor":"local-owner","source":"desktop"}),
        )?;
        tx.commit().map_err(sqlite::error)?;
        Ok(result)
    }
    pub fn reverse_payment(&self, mut input: ReversePaymentInput) -> Result<Payment, String> {
        text(&input.idempotency_key, "Request key", 128, true)?;
        let reason = text(&input.reason, "Reversal reason", 1000, true)?;
        input.reason = reason.clone();
        let hash = sqlite::checksum(json(&input)?.as_bytes());
        let mut c = self.connection()?;
        let tx = c
            .transaction_with_behavior(TransactionBehavior::Immediate)
            .map_err(sqlite::error)?;
        let after = reverse_payment_in(&tx, &input, &hash)?;
        tx.commit().map_err(sqlite::error)?;
        Ok(after)
    }
    pub fn list_payments(&self, filter: ListFilter) -> Result<PaymentPage, String> {
        filter_valid(&filter)?;
        let mut c = self.connection()?;
        let tx = c.transaction().map_err(sqlite::error)?;
        let business = required_business(&tx)?;
        let ids = finance::payment_ids(&tx, &business.id, &filter)?;
        let mut total = 0_i64;
        let mut rows = vec![];
        for (position, id) in ids.iter().enumerate() {
            let p = load_payment(&tx, id)?;
            if p.status == "ACTIVE" {
                total = total
                    .checked_add(money::paise(&p.amount_paise, "Receipt")?)
                    .ok_or("Receipt report total exceeds money limit")?;
            }
            if position >= filter.offset as usize && rows.len() < filter.limit as usize {
                rows.push(p);
            }
        }
        Ok(PaymentPage {
            rows,
            total_rows: ids.len() as i64,
            active_total_paise: total.to_string(),
        })
    }
}

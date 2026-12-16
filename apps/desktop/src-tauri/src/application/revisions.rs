//! Unpaid invoice amendments preserve every revision and never reuse numbering.
use super::{
    dto::*,
    invoices::{calculate, load_invoice, party_outstanding},
    support::{audit, json, text},
    Backend,
};
use crate::{
    domain::{billing, money, numbering},
    infrastructure::{finance, queries, sqlite, writes},
};
use rusqlite::{Connection, Transaction, TransactionBehavior};

pub(super) fn remember(
    tx: &Transaction<'_>,
    invoice: &Invoice,
    action: &str,
    reason: &str,
) -> Result<(), String> {
    finance::remember_revision(
        tx,
        &invoice.id,
        invoice.revision,
        action,
        reason,
        &json(invoice)?,
    )
}
fn replay(c: &Connection, key: &str, hash: &str) -> Result<Option<Invoice>, String> {
    let old = finance::operation_request(c, key)?;
    old.map(|(prior, snapshot)| {
        if prior != hash {
            return Err("Invoice operation idempotency key already used for different data".into());
        }
        serde_json::from_str(&snapshot).map_err(|_| "Stored revision is unreadable".into())
    })
    .transpose()
}
fn guard(invoice: &Invoice, expected: i64) -> Result<(), String> {
    if invoice.imported.is_some() {
        return Err("Imported invoices preserve source snapshots and cannot be amended or cancelled; reconcile any correction separately before cutover".into());
    }
    if invoice.status != "ISSUED" {
        return Err("Cancelled invoice cannot be changed".into());
    }
    if invoice.revision != expected {
        return Err("Invoice changed; reload before retrying".into());
    }
    if money::paise(&invoice.received_paise, "Received")? != 0 {
        return Err(
            "Paid invoices cannot be edited or cancelled; reverse independent receipts first"
                .into(),
        );
    }
    Ok(())
}
fn record(tx: &Transaction<'_>, key: &str, hash: &str, invoice: &Invoice) -> Result<(), String> {
    finance::record_operation(tx, key, hash, &invoice.id, &json(invoice)?)
}

/// Shared cancellation posting; the caller owns the immediate transaction.
pub(super) fn cancel_invoice_in(
    tx: &Transaction<'_>,
    input: &CancelInvoiceInput,
    hash: &str,
) -> Result<(Invoice, Invoice), String> {
    // Check operation-key conflicts before checking the now-cancelled status.
    if replay(tx, &input.idempotency_key, hash)?.is_some() {
        return Err("Invoice operation already completed".into());
    }
    let before = load_invoice(tx, &input.invoice_id)?;
    guard(&before, input.expected_revision)?;
    remember(tx, &before, "ISSUED", "Original issued snapshot")?;
    finance::begin_edit(tx, &before.id, before.revision, "CANCELLED")?;
    finance::cancel_header(tx, &before.id)?;
    let after = load_invoice(tx, &before.id)?;
    // Cancel and move-to-bin both come here: the bill's stock goes back exactly once.
    super::stock::reverse_sales(tx, &before.business.id, &after, &input.reason)?;
    finance::end_edit(tx, &before.id)?;
    remember(tx, &after, "CANCELLED", &input.reason)?;
    record(tx, &input.idempotency_key, hash, &after)?;
    audit(
        tx,
        &before.business.id,
        "invoice",
        &before.id,
        "CANCELLED",
        Some(json(&before)?),
        &serde_json::json!({"invoice":after,"reason":input.reason,"actor":"local-owner"}),
    )?;
    Ok((before, after))
}
impl Backend {
    pub fn amend_invoice(&self, input: AmendInvoiceInput) -> Result<Invoice, String> {
        let reason = text(&input.reason, "Amendment reason", 1000, true)?;
        let canonical = billing::canonical(&input.input)?;
        if canonical.received_paise != "0" {
            return Err("Invoice amendment cannot create a receipt; use Payment-In".into());
        }
        let mut intent = input.clone();
        intent.input = canonical.clone();
        intent.reason = reason.clone();
        let hash = sqlite::checksum(json(&intent)?.as_bytes());
        let mut c = self.connection()?;
        let tx = c
            .transaction_with_behavior(TransactionBehavior::Immediate)
            .map_err(sqlite::error)?;
        if let Some(invoice) = replay(&tx, &canonical.idempotency_key, &hash)? {
            return Ok(invoice);
        }
        let before = load_invoice(&tx, &input.invoice_id)?;
        guard(&before, input.expected_revision)?;
        if before.party_id != canonical.party_id
            || numbering::financial_year(numbering::date(&before.invoice_date, "Invoice date")?)
                != numbering::financial_year(numbering::date(
                    &canonical.invoice_date,
                    "Invoice date",
                )?)
        {
            return Err("Amendment must retain Party and financial year".into());
        }
        let totals = calculate(&tx, &canonical)?;
        let outstanding = party_outstanding(&tx, &before.party_id)?;
        outstanding
            .checked_sub(money::paise(&before.balance_paise, "Balance")?)
            .and_then(|n| n.checked_add(totals.total_paise.parse().ok()?))
            .ok_or("Amendment would exceed outstanding money limit")?;
        remember(&tx, &before, "ISSUED", "Original issued snapshot")?;
        finance::begin_edit(&tx, &before.id, before.revision, "AMENDED")?;
        finance::delete_lines(&tx, &before.id)?;
        // Preserve immutable business/Party snapshots; amendment affects only commercial content.
        finance::amend_header(
            &tx,
            &before.id,
            &canonical,
            money::paise(&totals.subtotal_paise, "Subtotal")?,
            money::paise(&totals.discount_paise, "Discount")?,
            money::paise(&totals.total_paise, "Total")?,
        )?;
        for (position, line) in totals.lines.iter().enumerate() {
            let item = queries::item(&tx, &line.item_id, &before.business.id)?;
            writes::insert_invoice_line(
                &tx,
                writes::NewInvoiceLine {
                    invoice_id: &before.id,
                    position: position as i64,
                    line,
                    qty_precision: item.qty_precision,
                    packs: money::packs(&line.packs)?,
                    rate: money::paise(&line.rate_paise, "Rate")?,
                    amount: money::paise(&line.amount_paise, "Amount")?,
                },
            )?;
        }
        let after = load_invoice(&tx, &before.id)?;
        // FIN-06 + FIN-12: old lines go back at their frozen cost, then the new lines post.
        super::stock::reverse_sales(&tx, &before.business.id, &after, &reason)?;
        super::stock::post_sale(
            &tx,
            &before.business.id,
            &after,
            super::stock::SaleEvent::Amended,
        )?;
        finance::end_edit(&tx, &before.id)?;
        remember(&tx, &after, "AMENDED", &reason)?;
        record(&tx, &canonical.idempotency_key, &hash, &after)?;
        audit(
            &tx,
            &before.business.id,
            "invoice",
            &before.id,
            "AMENDED",
            Some(json(&before)?),
            &serde_json::json!({"invoice":after,"reason":reason,"actor":"local-owner"}),
        )?;
        tx.commit().map_err(sqlite::error)?;
        Ok(after)
    }
    pub fn cancel_invoice(&self, mut input: CancelInvoiceInput) -> Result<Invoice, String> {
        text(&input.idempotency_key, "Request key", 128, true)?;
        let reason = text(&input.reason, "Cancellation reason", 1000, true)?;
        input.reason = reason.clone();
        let hash = sqlite::checksum(json(&input)?.as_bytes());
        let mut c = self.connection()?;
        let tx = c
            .transaction_with_behavior(TransactionBehavior::Immediate)
            .map_err(sqlite::error)?;
        if let Some(invoice) = replay(&tx, &input.idempotency_key, &hash)? {
            return Ok(invoice);
        }
        let (_, after) = cancel_invoice_in(&tx, &input, &hash)?;
        tx.commit().map_err(sqlite::error)?;
        Ok(after)
    }
    pub fn invoice_history(&self, id: &str) -> Result<Vec<InvoiceRevision>, String> {
        let mut connection = self.connection()?;
        let c = connection
            .transaction_with_behavior(TransactionBehavior::Deferred)
            .map_err(sqlite::error)?;
        let invoice = load_invoice(&c, id)?;
        let rows = finance::revision_rows(&c, id)?;
        let mut result = rows
            .into_iter()
            .map(|(revision, action, reason, created_at, snapshot)| {
                Ok(InvoiceRevision {
                    revision,
                    action,
                    reason,
                    created_at,
                    invoice: serde_json::from_str(&snapshot)
                        .map_err(|_| "Stored invoice revision unreadable")?,
                })
            })
            .collect::<Result<Vec<_>, String>>()?;
        if result.is_empty() {
            // Schema-v1 invoices have no persisted revision row. Their original
            // receipt consists only of the immutable issue-time allocation;
            // subsequent independent payments must not rewrite that history.
            let mut original = invoice;
            let initial_received = finance::initial_received(&c, id)?;
            original.received_paise = initial_received.to_string();
            original.balance_paise = money::paise(&original.total_paise, "Total")?
                .checked_sub(initial_received)
                .filter(|n| *n >= 0)
                .ok_or("Stored initial receipt invariant failed")?
                .to_string();
            let created_at = finance::invoice_created_at(&c, id)?;
            result.push(InvoiceRevision {
                revision: original.revision,
                action: "ISSUED".into(),
                reason: "Original issued snapshot".into(),
                created_at,
                invoice: original,
            });
        }
        Ok(result)
    }
}

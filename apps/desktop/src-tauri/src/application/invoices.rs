//! Invoice authority: canonical replay checks, checked receivables, numbering,
//! snapshots, receipt/allocation, audit and draft clearance share ONE immediate
//! transaction. Storage helpers never commit it. Reads recompute immutable saved
//! lines/totals from snapshots, independent of current master records.

use super::{
    dto::*,
    support::{audit, json, required_business},
    Backend,
};
use crate::{
    domain::{billing, money, numbering},
    infrastructure::{queries, sqlite, writes},
};
use rusqlite::{Connection, TransactionBehavior};

impl Backend {
    pub fn preview_invoice(&self, input: InvoiceInput) -> Result<Totals, String> {
        let connection = self.connection()?;
        calculate(&connection, &input)
    }

    pub fn create_invoice(&self, input: InvoiceInput) -> Result<Invoice, String> {
        if input.idempotency_key.starts_with("legacy:") {
            return Err("Reserved import request key".into());
        }
        let canonical = billing::canonical(&input)?;
        let request_hash = sqlite::checksum(json(&canonical)?.as_bytes());
        let mut connection = self.connection()?;
        let transaction = connection
            .transaction_with_behavior(TransactionBehavior::Immediate)
            .map_err(sqlite::error)?;
        let previous = queries::invoice_request(&transaction, &input.idempotency_key)?;
        if let Some((id, existing_hash)) = previous {
            if request_hash != existing_hash {
                return Err("This idempotency key already saved a different invoice. Reload the saved invoice or start a new sale.".into());
            }
            return load_invoice(&transaction, &id);
        }
        let totals = calculate(&transaction, &input)?;
        let business = required_business(&transaction)?;
        let party = queries::party(&transaction, &input.party_id, &business.id)?;
        party_outstanding(&transaction, &party.id)?
            .checked_add(money::paise(&totals.balance_paise, "Balance")?)
            .ok_or_else(|| "Party outstanding would exceed the supported 64-bit money limit. This invoice was not saved.".to_string())?;
        let financial_year =
            numbering::financial_year(numbering::date(&input.invoice_date, "Invoice date")?);
        writes::ensure_invoice_series(&transaction, &business.id, &financial_year)?;
        let (series_id, sequence) =
            queries::invoice_series(&transaction, &business.id, &financial_year)?;
        let next = sequence
            .checked_add(1)
            .ok_or_else(|| "Invoice sequence limit reached".to_string())?;
        writes::advance_invoice_series(&transaction, &series_id, next)?;
        let id = sqlite::id();
        let number = format!("XL/{financial_year}/{sequence:06}");
        let now = sqlite::timestamp();
        writes::insert_invoice(
            &transaction,
            writes::NewInvoice {
                id: &id,
                business: &business,
                party: &party,
                series_id: &series_id,
                number: &number,
                input: &input,
                request_hash: &request_hash,
                subtotal: money::paise(&totals.subtotal_paise, "Subtotal")?,
                discount: money::paise(&totals.discount_paise, "Discount")?,
                canonical_discount: &canonical.discount,
                total: money::paise(&totals.total_paise, "Total")?,
                now: &now,
            },
        )?;
        for (position, line) in totals.lines.iter().enumerate() {
            let item = queries::item(&transaction, &line.item_id, &business.id)?;
            writes::insert_invoice_line(
                &transaction,
                writes::NewInvoiceLine {
                    invoice_id: &id,
                    position: position as i64,
                    line,
                    qty_precision: item.qty_precision,
                    packs: money::packs(&line.packs)?,
                    rate: money::paise(&line.rate_paise, "Rate")?,
                    amount: money::paise(&line.amount_paise, "Amount")?,
                },
            )?;
        }
        let received = money::paise(&totals.received_paise, "Received")?;
        if received > 0 {
            let payment_id = sqlite::id();
            writes::insert_initial_receipt(
                &transaction,
                writes::InitialReceipt {
                    payment_id: &payment_id,
                    business_id: &business.id,
                    party_id: &party.id,
                    invoice_id: &id,
                    input: &input,
                    received,
                    now: &now,
                },
            )?;
            audit(
                &transaction,
                &business.id,
                "payment",
                &payment_id,
                "INITIAL_RECEIPT",
                None,
                &serde_json::json!({ "invoiceId": id, "amountPaise": received.to_string(), "method": input.payment_method }),
            )?;
        }
        let invoice = load_invoice(&transaction, &id)?;
        super::revisions::remember(&transaction, &invoice, "ISSUED", "Original issued snapshot")?;
        audit(
            &transaction,
            &business.id,
            "invoice",
            &id,
            "ISSUED",
            None,
            &invoice,
        )?;
        writes::clear_issued_draft(&transaction, &input.idempotency_key)?;
        transaction.commit().map_err(sqlite::error)?;
        Ok(invoice)
    }

    pub fn get_invoice(&self, id: &str) -> Result<Invoice, String> {
        let mut connection = self.connection()?;
        let transaction = connection
            .transaction_with_behavior(TransactionBehavior::Deferred)
            .map_err(sqlite::error)?;
        let invoice = load_invoice(&transaction, id)?;
        transaction.commit().map_err(sqlite::error)?;
        Ok(invoice)
    }
}

/// Add balances, rather than gross totals: paid invoices may have an arbitrarily
/// large combined turnover while each amount and the receivable remain i64.
pub(super) fn party_outstanding(connection: &Connection, party_id: &str) -> Result<i64, String> {
    let rows = queries::party_balances(connection, party_id)?;
    let mut outstanding = 0_i128;
    for (total, paid) in rows {
        if total < 0 || paid < 0 || paid > total {
            return Err(
                "Stored invoice payment invariant failed. Stop and use the recovery guide.".into(),
            );
        }
        outstanding = outstanding
            .checked_add(i128::from(total) - i128::from(paid))
            .ok_or_else(|| "Party outstanding exceeds the supported money limit".to_string())?;
    }
    i64::try_from(outstanding)
        .map_err(|_| "Party outstanding exceeds the supported 64-bit money limit".into())
}

pub(super) fn calculate(connection: &Connection, input: &InvoiceInput) -> Result<Totals, String> {
    billing::validate_header(input)?;
    if crate::infrastructure::legacy::cutoff(connection)?
        .as_ref()
        .is_some_and(|cutoff| input.invoice_date < *cutoff)
    {
        return Err("New Sales cannot precede the imported opening cutoff date".into());
    }
    let business = required_business(connection)?;
    queries::party(connection, &input.party_id, &business.id)?;
    let lines = input
        .lines
        .iter()
        .map(|line| {
            billing::line(
                line,
                &queries::item(connection, &line.item_id, &business.id)?,
            )
        })
        .collect::<Result<Vec<_>, _>>()?;
    billing::totals(input, lines)
}

pub(super) fn load_invoice(connection: &Connection, id: &str) -> Result<Invoice, String> {
    if let Some(invoice) = crate::infrastructure::unified_legacy::snapshot(connection, id)? {
        return Ok(invoice);
    }
    let (mut invoice, discount) = queries::invoice_header(connection, id)?;
    let rows = queries::invoice_lines(connection, id)?;
    if rows.is_empty() {
        return Err("Stored invoice has no lines; use the recovery guide".into());
    }
    for (line, precision) in rows {
        let snapshot = Item {
            id: line.item_id.clone(),
            name: line.item_name.clone(),
            unit: line.unit.clone(),
            brand: line.brand.clone(),
            packing: line.packing.clone(),
            qty_precision: precision,
            sale_rate_paise: line.rate_paise.clone(),
        };
        let calculated = billing::line(
            &LineInput {
                item_id: line.item_id.clone(),
                packs: line.packs.clone(),
                qty: line.qty.clone(),
                rate_paise: line.rate_paise.clone(),
            },
            &snapshot,
        )?;
        if calculated != line {
            return Err("Stored invoice line invariant failed; use the recovery guide".into());
        }
        invoice.lines.push(line);
    }
    let received = queries::invoice_received(connection, id)?;
    let verification = InvoiceInput {
        idempotency_key: "load-verification".into(),
        party_id: invoice.party_id.clone(),
        invoice_date: invoice.invoice_date.clone(),
        due_date: invoice.due_date.clone(),
        notes: invoice.notes.clone(),
        lines: vec![],
        discount,
        received_paise: received.to_string(),
        payment_method: "Cash".into(),
        editor_state: None,
    };
    let checked = billing::totals(&verification, invoice.lines.clone())?;
    if checked.subtotal_paise != invoice.subtotal_paise
        || checked.discount_paise != invoice.discount_paise
        || checked.total_paise != invoice.total_paise
    {
        return Err("Stored invoice totals invariant failed; use the recovery guide".into());
    }
    invoice.received_paise = checked.received_paise;
    invoice.balance_paise = checked.balance_paise;
    Ok(invoice)
}

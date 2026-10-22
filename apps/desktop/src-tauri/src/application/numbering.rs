//! Configuration, indicative previews and allocation share one native policy.
use super::{
    dto::*,
    support::{audit, json, required_business},
    Backend,
};
use crate::{
    domain::numbering,
    infrastructure::{numbering as storage, sqlite, writes},
};
use rusqlite::{Connection, Transaction, TransactionBehavior};

impl Backend {
    pub fn get_invoice_numbering(&self) -> Result<InvoiceNumberingConfiguration, String> {
        let connection = self.connection()?;
        let business = required_business(&connection)?;
        Ok(InvoiceNumberingConfiguration {
            mode: storage::mode(&connection, &business.id)?,
        })
    }

    pub fn set_invoice_numbering(
        &self,
        input: InvoiceNumberingConfiguration,
    ) -> Result<InvoiceNumberingConfiguration, String> {
        let mut connection = self.connection()?;
        let tx = connection
            .transaction_with_behavior(TransactionBehavior::Immediate)
            .map_err(sqlite::error)?;
        let business = required_business(&tx)?;
        let before = InvoiceNumberingConfiguration {
            mode: storage::mode(&tx, &business.id)?,
        };
        if input.mode == InvoiceNumberingMode::InvContinuous {
            let next = storage::continuous_next(&tx, &business.id)?;
            storage::ensure_continuous(&tx, &business.id, next)?;
        }
        if before != input {
            storage::set_mode(&tx, &business.id, input.mode)?;
            audit(
                &tx,
                &business.id,
                "invoice_numbering",
                &business.id,
                "FORMAT_CHANGED",
                Some(json(&before)?),
                &input,
            )?;
        }
        tx.commit().map_err(sqlite::error)?;
        Ok(input)
    }

    /// A consistent read snapshot; no counter creation, reservation or audit.
    pub fn preview_invoice_number(
        &self,
        invoice_date: &str,
        mode: Option<InvoiceNumberingMode>,
    ) -> Result<InvoiceNumberPreview, String> {
        let mut connection = self.connection()?;
        let tx = connection
            .transaction_with_behavior(TransactionBehavior::Deferred)
            .map_err(sqlite::error)?;
        let business = required_business(&tx)?;
        let mode = mode.unwrap_or(storage::mode(&tx, &business.id)?);
        let (_, _, _, next_number) = candidate(&tx, &business.id, invoice_date, mode)?;
        tx.commit().map_err(sqlite::error)?;
        Ok(InvoiceNumberPreview {
            mode,
            invoice_date: invoice_date.into(),
            next_number,
        })
    }
}

fn candidate(
    connection: &Connection,
    business_id: &str,
    invoice_date: &str,
    mode: InvoiceNumberingMode,
) -> Result<(String, &'static str, i64, String), String> {
    let date = numbering::date(invoice_date, "Invoice date")?;
    let (year, prefix, sequence) = match mode {
        InvoiceNumberingMode::XlFinancialYear => {
            let year = numbering::financial_year(date);
            let sequence =
                storage::series(connection, business_id, &year, "XL")?.map_or(1, |(_, next)| next);
            (year, "XL", sequence)
        }
        InvoiceNumberingMode::InvContinuous => (
            "CONTINUOUS".into(),
            "INV",
            storage::continuous_next(connection, business_id)?,
        ),
    };
    numbering::next_sequence(sequence)?;
    let number = match mode {
        InvoiceNumberingMode::XlFinancialYear => format!("XL/{year}/{sequence:06}"),
        InvoiceNumberingMode::InvContinuous => format!("INV-{sequence:04}"),
    };
    Ok((year, prefix, sequence, number))
}

/// Only create_invoice calls this, after its successful replay check, under
/// BEGIN IMMEDIATE. A failed invoice rolls back both allocation and series creation.
pub(super) fn allocate(
    tx: &Transaction<'_>,
    business_id: &str,
    invoice_date: &str,
) -> Result<(String, String), String> {
    let mode = storage::mode(tx, business_id)?;
    let (year, prefix, sequence, number) = candidate(tx, business_id, invoice_date, mode)?;
    match mode {
        InvoiceNumberingMode::XlFinancialYear => {
            writes::ensure_invoice_series(tx, business_id, &year)?
        }
        InvoiceNumberingMode::InvContinuous => {
            storage::ensure_continuous(tx, business_id, sequence)?
        }
    }
    let (id, _) =
        storage::series(tx, business_id, &year, prefix)?.ok_or("Invoice series is missing")?;
    writes::advance_invoice_series(tx, &id, numbering::next_sequence(sequence)?)?;
    Ok((id, number))
}

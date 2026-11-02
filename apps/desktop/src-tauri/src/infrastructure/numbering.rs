//! Parameterized numbering storage. Callers own transaction/issuance authority.
use super::sqlite;
use crate::{contracts::InvoiceNumberingMode, domain::numbering};
use rusqlite::{params, Connection, OptionalExtension, Transaction};

pub(crate) fn mode(
    connection: &Connection,
    business_id: &str,
) -> Result<InvoiceNumberingMode, String> {
    let value: Option<String> = connection
        .query_row(
            "SELECT mode FROM invoice_numbering_configuration WHERE business_id=?1",
            [business_id],
            |row| row.get(0),
        )
        .optional()
        .map_err(sqlite::error)?;
    match value.as_deref() {
        None | Some("XL_FY") => Ok(InvoiceNumberingMode::XlFinancialYear),
        Some("INV_CONTINUOUS") => Ok(InvoiceNumberingMode::InvContinuous),
        Some(_) => Err("Stored invoice numbering format is invalid; use the recovery guide".into()),
    }
}

pub(crate) fn set_mode(
    tx: &Transaction<'_>,
    business_id: &str,
    mode: InvoiceNumberingMode,
) -> Result<(), String> {
    let value = match mode {
        InvoiceNumberingMode::XlFinancialYear => "XL_FY",
        InvoiceNumberingMode::InvContinuous => "INV_CONTINUOUS",
    };
    tx.execute(
        "INSERT INTO invoice_numbering_configuration(business_id,mode,updated_at) VALUES(?1,?2,?3) ON CONFLICT(business_id) DO UPDATE SET mode=excluded.mode,updated_at=excluded.updated_at",
        params![business_id, value, sqlite::timestamp()],
    ).map_err(sqlite::error)?;
    Ok(())
}

pub(crate) fn series(
    connection: &Connection,
    business_id: &str,
    year: &str,
    prefix: &str,
) -> Result<Option<(String, i64)>, String> {
    connection.query_row(
        "SELECT id,next_sequence FROM invoice_series WHERE business_id=?1 AND financial_year=?2 AND prefix=?3",
        params![business_id, year, prefix],
        |row| Ok((row.get(0)?, row.get(1)?)),
    ).optional().map_err(sqlite::error)
}

/// Includes imported, cancelled and old-dated invoices; numeric maximum only.
/// This read must occur inside the issuance IMMEDIATE transaction on every save.
pub(crate) fn continuous_next(connection: &Connection, business_id: &str) -> Result<i64, String> {
    let mut next =
        series(connection, business_id, "CONTINUOUS", "INV")?.map_or(1, |(_, next)| next);
    let mut statement = connection.prepare(
        "SELECT invoice_number FROM invoices WHERE business_id=?1 AND substr(invoice_number,1,4) COLLATE NOCASE='INV-'",
    ).map_err(sqlite::error)?;
    let mut rows = statement.query([business_id]).map_err(sqlite::error)?;
    while let Some(row) = rows.next().map_err(sqlite::error)? {
        let number: String = row.get(0).map_err(sqlite::error)?;
        if let Some(serial) = numbering::continuous_serial(&number)? {
            next = next.max(serial.checked_add(1).ok_or(numbering::SEQUENCE_LIMIT)?);
        }
    }
    numbering::next_sequence(next)?;
    Ok(next)
}

pub(crate) fn ensure_continuous(
    tx: &Transaction<'_>,
    business_id: &str,
    next: i64,
) -> Result<(), String> {
    tx.execute(
        "INSERT INTO invoice_series(id,business_id,financial_year,prefix,next_sequence) VALUES(?1,?2,'CONTINUOUS','INV',?3) ON CONFLICT(business_id,financial_year,prefix) DO UPDATE SET next_sequence=max(next_sequence,excluded.next_sequence)",
        params![sqlite::id(), business_id, next],
    ).map_err(sqlite::error)?;
    Ok(())
}

/// Also reserve imports immediately, even while the selected mode is XL.
pub(crate) fn reserve_import(
    tx: &Transaction<'_>,
    business_id: &str,
    number: &str,
) -> Result<(), String> {
    if let Some(serial) = numbering::continuous_serial(number)? {
        ensure_continuous(
            tx,
            business_id,
            serial.checked_add(1).ok_or(numbering::SEQUENCE_LIMIT)?,
        )?;
    }
    Ok(())
}

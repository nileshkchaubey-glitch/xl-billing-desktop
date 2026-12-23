//! Concrete finance persistence helpers. Callers own validation and transaction scope.
use super::sqlite;
use crate::contracts::*;
use rusqlite::{params, Connection, OptionalExtension, Transaction};

pub(crate) fn payment(c: &Connection, id: &str) -> Result<Payment, String> {
    let mut payment = c.query_row("SELECT p.id,p.party_id,t.name,p.payment_date,p.amount_paise,p.method,p.idempotency_key,p.reference,p.notes,p.status,p.reversal_reason,p.reversed_at,p.created_at FROM payments p JOIN parties t ON t.id=p.party_id WHERE p.id=?1",[id],|r|Ok(Payment{source_mode:None,imported:false,id:r.get(0)?,party_id:r.get(1)?,party_name:r.get(2)?,payment_date:r.get(3)?,amount_paise:r.get::<_,i64>(4)?.to_string(),method:r.get(5)?,idempotency_key:r.get(6)?,reference:r.get(7)?,notes:r.get(8)?,status:r.get(9)?,reversal_reason:r.get(10)?,reversed_at:r.get(11)?,created_at:r.get(12)?,allocations:vec![],opening_allocations:vec![]})).optional().map_err(sqlite::error)?.ok_or("Receipt was not found")?;
    let source: Option<String> = c
        .query_row(
            "SELECT source_mode FROM imported_payment_sources WHERE payment_id=?1",
            [id],
            |r| r.get(0),
        )
        .optional()
        .map_err(sqlite::error)?;
    payment.imported = source.is_some();
    payment.source_mode = source;
    let mut statement=c.prepare("SELECT invoice_id,amount_paise FROM payment_allocations WHERE payment_id=?1 ORDER BY invoice_id").map_err(sqlite::error)?;
    payment.allocations = statement
        .query_map([id], |r| {
            Ok(PaymentAllocation {
                invoice_id: r.get(0)?,
                amount_paise: r.get::<_, i64>(1)?.to_string(),
            })
        })
        .map_err(sqlite::error)?
        .collect::<Result<_, _>>()
        .map_err(sqlite::error)?;
    payment.opening_allocations = super::openings::allocations(c, id)?;
    Ok(payment)
}
pub(crate) fn payment_ids(
    c: &Connection,
    business_id: &str,
    filter: &ListFilter,
) -> Result<Vec<String>, String> {
    let mut statement=c.prepare("SELECT id FROM payments WHERE business_id=?1 AND (?2 IS NULL OR party_id=?2) AND (?3 IS NULL OR payment_date>=?3) AND (?4 IS NULL OR payment_date<=?4) ORDER BY payment_date DESC,created_at DESC,id DESC").map_err(sqlite::error)?;
    let ids = statement
        .query_map(
            params![
                business_id,
                filter.party_id,
                filter.from_date,
                filter.to_date
            ],
            |r| r.get::<_, String>(0),
        )
        .map_err(sqlite::error)?
        .collect::<Result<Vec<_>, _>>()
        .map_err(sqlite::error)?;
    Ok(ids)
}
pub(crate) type ReportInvoice = (
    String,
    String,
    String,
    String,
    String,
    i64,
    Option<String>,
    i64,
);
pub(crate) fn report_invoices(
    c: &Connection,
    business_id: &str,
    filter: &ReportFilter,
) -> Result<Vec<ReportInvoice>, String> {
    let mut s=c.prepare("SELECT i.id,i.invoice_date,i.invoice_number,i.party_id,i.party_name_snapshot,i.total_paise,i.due_date,COALESCE((SELECT SUM(a.amount_paise) FROM payment_allocations a JOIN payments p ON p.id=a.payment_id WHERE a.invoice_id=i.id AND p.payment_date<=?3 AND (p.status='ACTIVE' OR date(p.reversed_at,'+5 hours','+30 minutes')>?3)),0) + COALESCE((SELECT sum(a.amount_paise) FROM invoice_adjustments a WHERE a.invoice_id=i.id AND a.business_date<=?3),0) FROM invoices i WHERE i.business_id=?1 AND (?2 IS NULL OR i.party_id=?2) ORDER BY i.invoice_date,i.created_at,i.id").map_err(sqlite::error)?;
    let invoices = s
        .query_map(
            params![business_id, filter.party_id, filter.as_of_date],
            |r| {
                Ok((
                    r.get::<_, String>(0)?,
                    r.get::<_, String>(1)?,
                    r.get::<_, String>(2)?,
                    r.get::<_, String>(3)?,
                    r.get::<_, String>(4)?,
                    r.get::<_, i64>(5)?,
                    r.get::<_, Option<String>>(6)?,
                    r.get::<_, i64>(7)?,
                ))
            },
        )
        .map_err(sqlite::error)?
        .collect::<Result<Vec<_>, _>>()
        .map_err(sqlite::error)?;
    Ok(invoices)
}
pub(crate) type ReportPayment = (
    String,
    String,
    String,
    String,
    String,
    i64,
    String,
    Option<String>,
);
pub(crate) fn report_payments(
    c: &Connection,
    business_id: &str,
    filter: &ReportFilter,
) -> Result<Vec<ReportPayment>, String> {
    let mut s=c.prepare("SELECT p.id,p.payment_date,p.idempotency_key,p.party_id,t.name,p.amount_paise,p.status,p.reversed_at FROM payments p JOIN parties t ON t.id=p.party_id WHERE p.business_id=?1 AND (?2 IS NULL OR p.party_id=?2) AND p.payment_date<=?3 ORDER BY p.payment_date,p.created_at,p.id").map_err(sqlite::error)?;
    let rows = s
        .query_map(
            params![business_id, filter.party_id, filter.as_of_date],
            |r| {
                Ok((
                    r.get::<_, String>(0)?,
                    r.get::<_, String>(1)?,
                    r.get::<_, String>(2)?,
                    r.get::<_, String>(3)?,
                    r.get::<_, String>(4)?,
                    r.get::<_, i64>(5)?,
                    r.get::<_, String>(6)?,
                    r.get::<_, Option<String>>(7)?,
                ))
            },
        )
        .map_err(sqlite::error)?
        .collect::<Result<Vec<_>, _>>()
        .map_err(sqlite::error)?;
    Ok(rows)
}
pub(crate) type RevisionRow = (i64, String, String, String, String);
pub(crate) fn revision_rows(c: &Connection, id: &str) -> Result<Vec<RevisionRow>, String> {
    let mut s=c.prepare("SELECT revision,action,reason,created_at,snapshot_json FROM invoice_revisions WHERE invoice_id=?1 ORDER BY revision").map_err(sqlite::error)?;
    let rows = s
        .query_map([id], |r| {
            Ok((
                r.get::<_, i64>(0)?,
                r.get::<_, String>(1)?,
                r.get::<_, String>(2)?,
                r.get::<_, String>(3)?,
                r.get::<_, String>(4)?,
            ))
        })
        .map_err(sqlite::error)?
        .collect::<Result<Vec<_>, _>>()
        .map_err(sqlite::error)?;
    Ok(rows)
}

pub(crate) fn payment_request(
    c: &Connection,
    key: &str,
) -> Result<Option<(String, Option<String>)>, String> {
    c.query_row(
        "SELECT id,request_hash FROM payments WHERE idempotency_key=?1",
        [key],
        |r| Ok((r.get(0)?, r.get(1)?)),
    )
    .optional()
    .map_err(sqlite::error)
}
pub(crate) fn reversal_request(
    c: &Connection,
    key: &str,
) -> Result<Option<(String, String)>, String> {
    c.query_row(
        "SELECT id,reversal_hash FROM payments WHERE reversal_key=?1",
        [key],
        |r| Ok((r.get(0)?, r.get(1)?)),
    )
    .optional()
    .map_err(sqlite::error)
}
/// The latest day an amendment or a receipt reversal of this invoice was made.
/// A receipt counts from its date until the day it was reversed. One dated
/// after that day never counts, so its own date is no limit.
pub(crate) fn latest_invoice_change(c: &Connection, id: &str) -> Result<Option<String>, String> {
    c.query_row("SELECT max(event_date) FROM (SELECT date(r.created_at,'+5 hours','+30 minutes') AS event_date FROM invoice_revisions r WHERE r.invoice_id=?1 AND r.action!='ISSUED' UNION ALL SELECT date(p.reversed_at,'+5 hours','+30 minutes') FROM payment_allocations a JOIN payments p ON p.id=a.payment_id WHERE a.invoice_id=?1 AND p.status='REVERSED')",[id],|r|r.get(0)).map_err(sqlite::error)
}
pub(crate) struct NewPayment<'a> {
    pub id: &'a str,
    pub business_id: &'a str,
    pub input: &'a PaymentInput,
    pub amount: i64,
    pub hash: &'a str,
}
pub(crate) fn insert_payment(tx: &Transaction<'_>, p: NewPayment<'_>) -> Result<(), String> {
    tx.execute("INSERT INTO payments(id,business_id,party_id,payment_date,amount_paise,method,idempotency_key,created_at,reference,notes,request_hash) VALUES(?1,?2,?3,?4,?5,?6,?7,?8,?9,?10,?11)",params![p.id,p.business_id,p.input.party_id,p.input.payment_date,p.amount,p.input.method,p.input.idempotency_key,sqlite::timestamp(),p.input.reference,p.input.notes,p.hash]).map_err(sqlite::error)?;
    Ok(())
}
pub(crate) fn insert_allocation(
    tx: &Transaction<'_>,
    payment_id: &str,
    invoice_id: &str,
    amount: i64,
) -> Result<(), String> {
    tx.execute("INSERT INTO payment_allocations(id,payment_id,invoice_id,amount_paise) VALUES(?1,?2,?3,?4)",params![sqlite::id(),payment_id,invoice_id,amount]).map_err(sqlite::error)?;
    Ok(())
}
pub(crate) fn reverse_payment(
    tx: &Transaction<'_>,
    input: &ReversePaymentInput,
    hash: &str,
) -> Result<(), String> {
    tx.execute("UPDATE payments SET status='REVERSED',reversal_reason=?1,reversed_at=?2,reversal_key=?3,reversal_hash=?4 WHERE id=?5",params![input.reason,sqlite::timestamp(),input.idempotency_key,hash,input.payment_id]).map_err(sqlite::error)?;
    Ok(())
}
pub(crate) fn revision_snapshot(
    c: &Connection,
    id: &str,
    as_of: &str,
) -> Result<Option<String>, String> {
    c.query_row("SELECT snapshot_json FROM invoice_revisions WHERE invoice_id=?1 ORDER BY CASE WHEN date(created_at,'+5 hours','+30 minutes')<=?2 THEN 0 ELSE 1 END, CASE WHEN date(created_at,'+5 hours','+30 minutes')<=?2 THEN -revision ELSE revision END LIMIT 1",params![id,as_of],|r|r.get(0)).optional().map_err(sqlite::error)
}
pub(crate) fn invoice_status(c: &Connection, id: &str) -> Result<String, String> {
    c.query_row("SELECT status FROM invoices WHERE id=?1", [id], |r| {
        r.get(0)
    })
    .map_err(sqlite::error)
}
pub(crate) fn preferences(c: &Connection) -> Result<Option<WorkspacePreferences>, String> {
    let mut preferences = c
        .query_row(
            "SELECT density,sales_columns,entry_columns FROM workspace_preferences WHERE singleton=1",
            [],
            |r| {
                Ok(WorkspacePreferences {
                    density: r.get(0)?,
                    sales_columns: r.get(1)?,
                    entry_columns: r.get(2)?,
                    sales_column_widths: None,
                    print_options: None,
                })
            },
        )
        .optional()
        .map_err(sqlite::error)?;
    if let Some(preferences) = &mut preferences {
        if has_invoice_print_options(c)? {
            let json: String = c
                .query_row(
                    "SELECT print_options_json FROM workspace_preferences WHERE singleton=1",
                    [],
                    |r| r.get(0),
                )
                .map_err(sqlite::error)?;
            let options: InvoicePrintOptions = serde_json::from_str(&json)
                .map_err(|_| "Stored invoice print options are invalid")?;
            preferences.print_options =
                (options != InvoicePrintOptions::default()).then_some(options);
        }
        if has_sales_column_widths(c)? {
            let json: String = c
                .query_row(
                    "SELECT sales_column_widths_json FROM workspace_preferences WHERE singleton=1",
                    [],
                    |r| r.get(0),
                )
                .map_err(sqlite::error)?;
            let widths: SalesColumnWidths = serde_json::from_str(&json)
                .map_err(|_| "Stored Sales column widths are invalid")?;
            preferences.sales_column_widths =
                (widths != SalesColumnWidths::default()).then_some(widths);
        }
    }
    Ok(preferences)
}
fn has_sales_column_widths(c: &Connection) -> Result<bool, String> {
    // Keep old-profile reads safe; schema 8 adds the versioned widths column.
    c.query_row(
        "SELECT EXISTS(SELECT 1 FROM pragma_table_info('workspace_preferences') WHERE name='sales_column_widths_json')",
        [],
        |r| r.get(0),
    )
    .map_err(sqlite::error)
}
fn has_invoice_print_options(c: &Connection) -> Result<bool, String> {
    c.query_row(
        "SELECT EXISTS(SELECT 1 FROM pragma_table_info('workspace_preferences') WHERE name='print_options_json')",
        [],
        |r| r.get(0),
    )
    .map_err(sqlite::error)
}
pub(crate) fn save_preferences(c: &Connection, input: &WorkspacePreferences) -> Result<(), String> {
    if input.print_options.is_some() && !has_invoice_print_options(c)? {
        return Err("Invoice print options require schema 9".into());
    }
    if input.sales_column_widths.is_some() && !has_sales_column_widths(c)? {
        return Err("Sales column width saving requires the integrated workspace update.".into());
    }
    c.execute("INSERT INTO workspace_preferences(singleton,density,sales_columns,entry_columns) VALUES(1,?1,?2,?3) ON CONFLICT(singleton) DO UPDATE SET density=excluded.density,sales_columns=excluded.sales_columns,entry_columns=excluded.entry_columns",params![input.density,input.sales_columns,input.entry_columns]).map_err(sqlite::error)?;
    if let Some(options) = &input.print_options {
        let json =
            serde_json::to_string(options).map_err(|_| "Unable to encode invoice print options")?;
        c.execute(
            "UPDATE workspace_preferences SET print_options_json=?1 WHERE singleton=1",
            [json],
        )
        .map_err(sqlite::error)?;
    }
    if let Some(widths) = &input.sales_column_widths {
        let json =
            serde_json::to_string(widths).map_err(|_| "Unable to encode Sales column widths")?;
        c.execute(
            "UPDATE workspace_preferences SET sales_column_widths_json=?1 WHERE singleton=1",
            [json],
        )
        .map_err(sqlite::error)?;
    }
    Ok(())
}
pub(crate) fn remember_revision(
    tx: &Transaction<'_>,
    id: &str,
    revision: i64,
    action: &str,
    reason: &str,
    snapshot: &str,
) -> Result<(), String> {
    tx.execute("INSERT OR IGNORE INTO invoice_revisions(invoice_id,revision,action,reason,snapshot_json,created_at) VALUES(?1,?2,?3,?4,?5,?6)",params![id,revision,action,reason,snapshot,sqlite::timestamp()]).map_err(sqlite::error)?;
    Ok(())
}
pub(crate) fn operation_request(
    c: &Connection,
    key: &str,
) -> Result<Option<(String, String)>, String> {
    c.query_row(
        "SELECT request_hash,snapshot_json FROM invoice_operations WHERE idempotency_key=?1",
        [key],
        |r| Ok((r.get(0)?, r.get(1)?)),
    )
    .optional()
    .map_err(sqlite::error)
}
pub(crate) fn record_operation(
    tx: &Transaction<'_>,
    key: &str,
    hash: &str,
    id: &str,
    snapshot: &str,
) -> Result<(), String> {
    tx.execute("INSERT INTO invoice_operations(idempotency_key,request_hash,invoice_id,snapshot_json) VALUES(?1,?2,?3,?4)",params![key,hash,id,snapshot]).map_err(sqlite::error)?;
    Ok(())
}
pub(crate) fn begin_edit(
    tx: &Transaction<'_>,
    id: &str,
    revision: i64,
    action: &str,
) -> Result<(), String> {
    tx.execute(
        "INSERT INTO invoice_edit_context(invoice_id,expected_revision,action) VALUES(?1,?2,?3)",
        params![id, revision, action],
    )
    .map_err(sqlite::error)?;
    Ok(())
}
pub(crate) fn end_edit(tx: &Transaction<'_>, id: &str) -> Result<(), String> {
    tx.execute("DELETE FROM invoice_edit_context WHERE invoice_id=?1", [id])
        .map_err(sqlite::error)?;
    Ok(())
}
pub(crate) fn delete_lines(tx: &Transaction<'_>, id: &str) -> Result<(), String> {
    tx.execute("DELETE FROM invoice_lines WHERE invoice_id=?1", [id])
        .map_err(sqlite::error)?;
    Ok(())
}
pub(crate) fn amend_header(
    tx: &Transaction<'_>,
    id: &str,
    input: &InvoiceInput,
    subtotal: i64,
    discount: i64,
    total: i64,
) -> Result<(), String> {
    tx.execute("UPDATE invoices SET invoice_date=?1,due_date=?2,notes=?3,subtotal_paise=?4,discount_paise=?5,discount_kind=?6,discount_value=?7,total_paise=?8,revision=revision+1,updated_at=?9 WHERE id=?10",params![input.invoice_date,input.due_date,input.notes,subtotal,discount,input.discount.kind,input.discount.value,total,sqlite::timestamp(),id]).map_err(sqlite::error)?;
    Ok(())
}
pub(crate) fn cancel_header(tx: &Transaction<'_>, id: &str) -> Result<(), String> {
    tx.execute(
        "UPDATE invoices SET status='CANCELLED',revision=revision+1,updated_at=?1 WHERE id=?2",
        params![sqlite::timestamp(), id],
    )
    .map_err(sqlite::error)?;
    Ok(())
}
pub(crate) fn initial_received(c: &Connection, id: &str) -> Result<i64, String> {
    c.query_row("SELECT COALESCE(sum(a.amount_paise),0) FROM payment_allocations a JOIN payments p ON p.id=a.payment_id WHERE a.invoice_id=?1 AND p.idempotency_key=?2",params![id,format!("invoice:{id}")],|r|r.get(0)).map_err(sqlite::error)
}
pub(crate) fn invoice_created_at(c: &Connection, id: &str) -> Result<String, String> {
    c.query_row("SELECT created_at FROM invoices WHERE id=?1", [id], |r| {
        r.get(0)
    })
    .map_err(sqlite::error)
}

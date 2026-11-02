//! Source snapshot storage is supporting evidence; invoices/payments own money.
use super::{finance, sqlite, writes};
use crate::{
    contracts::*,
    domain::{legacy_import::LegacyImportPlan, money, numbering},
};
use rusqlite::{params, Connection, OptionalExtension, Transaction};

pub(crate) fn post(
    tx: &Transaction<'_>,
    plan: &LegacyImportPlan,
    batch: &str,
    business: &Business,
) -> Result<(), String> {
    let now = sqlite::timestamp();
    for source in &plan.unified_invoices {
        let mut invoice = source.invoice.clone();
        let source_party = invoice.party_id.clone();
        invoice.party_id=tx.query_row("SELECT target_id FROM legacy_source_links WHERE batch_id=?1 AND collection='parties' AND source_id=?2",params![batch,source_party],|r|r.get(0)).map_err(|_|"Imported invoice requires an explicitly verified Party")?;
        invoice.id = sqlite::id();
        invoice.business.id = business.id.clone();
        let info = invoice
            .imported
            .as_mut()
            .ok_or("Imported source identity missing")?;
        info.batch_id = batch.into();
        let source_id = info.source_id.clone();
        let source_state = info.source_state.clone();
        let fy = numbering::financial_year(numbering::date(&invoice.invoice_date, "Source date")?);
        tx.execute("INSERT OR IGNORE INTO invoice_series(id,business_id,financial_year,prefix,next_sequence) VALUES(?1,?2,?3,'LEGACY',1)",params![sqlite::id(),business.id,fy]).map_err(sqlite::error)?;
        let series:String=tx.query_row("SELECT id FROM invoice_series WHERE business_id=?1 AND financial_year=?2 AND prefix='LEGACY'",params![business.id,fy],|r|r.get(0)).map_err(sqlite::error)?;
        let discount = money::paise(&invoice.discount_paise, "Source discount")?;
        let total = money::paise(&invoice.total_paise, "Source total")?;
        // The core non-GST header stores gross-before-discount basis including
        // source tax. Display uses the exact original subtotal/tax snapshot.
        let gross = total
            .checked_add(discount)
            .ok_or("Source gross total overflow")?;
        let request = format!("legacy:{batch}:{}:{source_id}", source.collection);
        let snapshot =
            serde_json::to_string(&invoice).map_err(|_| "Cannot encode source snapshot")?;
        let hash = sqlite::checksum(snapshot.as_bytes());
        tx.execute("INSERT INTO invoices(id,business_id,party_id,series_id,invoice_number,idempotency_key,request_hash,invoice_date,due_date,notes,status,subtotal_paise,discount_paise,discount_kind,discount_value,total_paise,party_name_snapshot,party_phone_snapshot,party_address_snapshot,business_name_snapshot,business_phone_snapshot,business_address_snapshot,created_at,updated_at) VALUES(?1,?2,?3,?4,?5,?6,?7,?8,?9,?10,?11,?12,?13,'AMOUNT',?14,?15,?16,?17,?18,?19,?20,?21,?22,?22)",params![invoice.id,business.id,invoice.party_id,series,invoice.invoice_number,request,hash,invoice.invoice_date,invoice.due_date,invoice.notes,invoice.status,gross,discount,invoice.discount_paise,total,invoice.party_name,invoice.party_phone,invoice.party_address,invoice.business.name,invoice.business.phone,invoice.business.address,now]).map_err(sqlite::error)?;
        tx.execute("INSERT INTO imported_invoice_snapshots(invoice_id,batch_id,source_collection,source_id,source_version,source_state,state_date,snapshot_json,snapshot_sha256) VALUES(?1,?2,?3,?4,'xl-billing-private/v1',?5,?6,?7,?8)",params![invoice.id,batch,source.collection,source_id,source_state,source.state_date,snapshot,hash]).map_err(sqlite::error)?;
        tx.execute("INSERT INTO legacy_source_links(batch_id,collection,source_id,target_id) VALUES(?1,?2,?3,?4)",params![batch,source.collection,source_id,invoice.id]).map_err(sqlite::error)?;
        for settlement in &source.settlements {
            let amount = money::paise(&settlement.amount_paise, "Source settlement")?;
            if settlement.non_cash {
                let id = sqlite::id();
                tx.execute("INSERT INTO invoice_adjustments(id,invoice_id,business_date,amount_paise,source_id,reason) VALUES(?1,?2,?3,?4,?5,?6)",params![id,invoice.id,settlement.date,amount,settlement.source_id,settlement.note]).map_err(sqlite::error)?;
                writes::append_audit(
                    tx,
                    writes::AuditEvent {
                        business_id: &business.id,
                        entity: "invoice_adjustment",
                        entity_id: &id,
                        action: "IMPORTED_NON_CASH",
                        before: None,
                        after: &serde_json::to_string(settlement)
                            .map_err(|_| "Cannot encode adjustment provenance")?,
                    },
                )?;
            } else {
                let payment_id = sqlite::id();
                let method = match settlement.source_mode.as_str() {
                    "Cash" => "Cash",
                    "Bank" => "Bank",
                    "UPI" => "UPI",
                    _ => "Other",
                };
                let key = format!("legacy:{batch}:{}:{}", invoice.id, settlement.source_id);
                tx.execute("INSERT INTO payments(id,business_id,party_id,payment_date,amount_paise,method,status,idempotency_key,created_at,reference,notes) VALUES(?1,?2,?3,?4,?5,?6,'ACTIVE',?7,?8,?9,?10)",params![payment_id,business.id,invoice.party_id,settlement.date,amount,method,key,now,invoice.invoice_number,settlement.note]).map_err(sqlite::error)?;
                tx.execute("INSERT INTO imported_payment_sources(payment_id,invoice_id,batch_id,source_id,source_mode) VALUES(?1,?2,?3,?4,?5)",params![payment_id,invoice.id,batch,settlement.source_id,settlement.source_mode]).map_err(sqlite::error)?;
                finance::insert_allocation(tx, &payment_id, &invoice.id, amount)?;
                writes::append_audit(
                    tx,
                    writes::AuditEvent {
                        business_id: &business.id,
                        entity: "payment",
                        entity_id: &payment_id,
                        action: "IMPORTED_RECEIPT",
                        before: None,
                        after: &serde_json::to_string(settlement)
                            .map_err(|_| "Cannot encode receipt provenance")?,
                    },
                )?;
            }
        }
        finance::remember_revision(
            tx,
            &invoice.id,
            1,
            "ISSUED",
            "Immutable imported source snapshot; export-time contacts",
            &snapshot,
        )?;
        writes::append_audit(
            tx,
            writes::AuditEvent {
                business_id: &business.id,
                entity: "invoice",
                entity_id: &invoice.id,
                action: "IMPORTED",
                before: None,
                after: &snapshot,
            },
        )?;
        super::numbering::reserve_import(tx, &business.id, &invoice.invoice_number)?;
        // Preserve the existing XL policy. Reserve exact matching numbers in
        // their financial year rather than collide or regenerate old numbers.
        if let Some((reserved_year, next)) =
            crate::domain::legacy_unified::desktop_number_reservation(&invoice.invoice_number)?
        {
            writes::ensure_invoice_series(tx, &business.id, &reserved_year)?;
            tx.execute("UPDATE invoice_series SET next_sequence=max(next_sequence,?3) WHERE business_id=?1 AND financial_year=?2 AND prefix='XL'",params![business.id,reserved_year,next]).map_err(sqlite::error)?;
        }
    }
    Ok(())
}

pub(crate) fn snapshot(c: &Connection, id: &str) -> Result<Option<Invoice>, String> {
    let stored:Option<(String,String,String)>=c.query_row("SELECT snapshot_json,snapshot_sha256,source_state FROM imported_invoice_snapshots WHERE invoice_id=?1",[id],|r|Ok((r.get(0)?,r.get(1)?,r.get(2)?))).optional().map_err(sqlite::error)?;
    stored
        .map(|(json, hash, state)| {
            if sqlite::checksum(json.as_bytes()) != hash {
                return Err("Imported snapshot checksum failed; use recovery guide".into());
            }
            let mut invoice: Invoice =
                serde_json::from_str(&json).map_err(|_| "Imported snapshot unreadable")?;
            let (total, status, party): (i64, String, String) = c
                .query_row(
                    "SELECT total_paise,status,party_id FROM invoices WHERE id=?1",
                    [id],
                    |r| Ok((r.get(0)?, r.get(1)?, r.get(2)?)),
                )
                .map_err(sqlite::error)?;
            if invoice.id != id
                || invoice.total_paise != total.to_string()
                || invoice.status != status
                || invoice.party_id != party
            {
                return Err("Imported header differs from verified snapshot".into());
            }
            let cash = super::queries::invoice_received(c, id)?;
            let adjusted = adjusted(c, id, None)?;
            let evidence = invoice
                .imported
                .as_ref()
                .ok_or("Imported provenance missing")?;
            if adjusted.to_string() != evidence.settlement_discount_paise {
                return Err("Imported non-cash adjustment differs from source snapshot".into());
            }
            let source_cash = money::paise(&evidence.source_paid_paise, "Source settled")?
                .checked_sub(adjusted)
                .ok_or("Invalid source settlements")?;
            if cash < source_cash {
                return Err("Imported receipt history is incomplete".into());
            }
            let balance = total
                .checked_sub(cash)
                .and_then(|n| n.checked_sub(adjusted))
                .filter(|n| *n >= 0)
                .ok_or("Imported settlement invariant failed")?;
            invoice.received_paise = cash.to_string();
            invoice.balance_paise = if state == "active" {
                balance.to_string()
            } else {
                "0".into()
            };
            Ok(invoice)
        })
        .transpose()
}
pub(crate) fn adjusted(c: &Connection, id: &str, as_of: Option<&str>) -> Result<i64, String> {
    c.query_row("SELECT COALESCE(sum(amount_paise),0) FROM invoice_adjustments WHERE invoice_id=?1 AND (?2 IS NULL OR business_date<=?2)",params![id,as_of],|r|r.get(0)).map_err(sqlite::error)
}

pub(crate) fn state_date(
    c: &Connection,
    id: &str,
) -> Result<Option<(String, Option<String>)>, String> {
    c.query_row(
        "SELECT source_state,state_date FROM imported_invoice_snapshots WHERE invoice_id=?1",
        [id],
        |r| Ok((r.get(0)?, r.get(1)?)),
    )
    .optional()
    .map_err(sqlite::error)
}
pub(crate) fn statement_adjustments(
    c: &Connection,
    business: &str,
    filter: &ReportFilter,
) -> Result<Vec<ReportRow>, String> {
    let mut query=c.prepare("SELECT a.id,a.business_date,i.invoice_number,i.party_id,i.party_name_snapshot,a.amount_paise FROM invoice_adjustments a JOIN invoices i ON i.id=a.invoice_id WHERE i.business_id=?1 AND (?2 IS NULL OR i.party_id=?2) AND a.business_date<=?3 ORDER BY a.business_date,a.id").map_err(sqlite::error)?;
    let rows = query
        .query_map(params![business, filter.party_id, filter.as_of_date], |r| {
            let n = r.get::<_, i64>(5)?;
            Ok(ReportRow {
                id: r.get(0)?,
                date: r.get(1)?,
                kind: "NON_CASH_DISCOUNT".into(),
                reference: r.get(2)?,
                party_id: r.get(3)?,
                party_name: r.get(4)?,
                debit_paise: "0".into(),
                credit_paise: n.to_string(),
                balance_paise: format!("-{n}"),
                due_date: None,
                aging_bucket: String::new(),
            })
        })
        .map_err(sqlite::error)?
        .collect::<Result<Vec<_>, _>>()
        .map_err(sqlite::error)?;
    Ok(rows)
}

pub(crate) fn validate(c: &Connection) -> Result<(), String> {
    let mut query = c
        .prepare("SELECT invoice_id FROM imported_invoice_snapshots")
        .map_err(sqlite::error)?;
    let ids = query
        .query_map([], |r| r.get::<_, String>(0))
        .map_err(sqlite::error)?
        .collect::<Result<Vec<_>, _>>()
        .map_err(sqlite::error)?;
    for id in ids {
        snapshot(c, &id)?.ok_or("Imported source snapshot missing")?;
    }
    Ok(())
}

#[cfg(test)]
mod transaction_tests {
    use crate::domain::{legacy_import, legacy_unified};
    use crate::infrastructure::{legacy, sqlite};
    use serde_json::json;
    use sha2::{Digest, Sha256};
    use std::path::Path;

    fn synthetic_plan() -> legacy_import::LegacyImportPlan {
        let source = json!({
            "settings":{"shopName":"Synthetic Atomic Import"},
            "parties":[{"id":"p","name":"Synthetic Party","openingBal":0}],
            "items":[{"id":"i","name":"Synthetic Item","unit":"Pcs","saleRate":100}],
            "invoices":[{"id":"old","invoiceNo":"OLD-ATOMIC","date":"2026-09-01","partyId":"p","partyName":"Synthetic Party","subtotal":1000,"total":1000,"paid":400,"balance":600,"items":[{"itemId":"i","name":"Saved Item","qty":10,"rate":100,"amt":1000}],"payments":[{"date":"2026-09-02","amt":300,"mode":"Cash"},{"date":"2026-09-03","amt":100,"mode":"Discount"}]}]
        });
        let records: Vec<_> = source.as_object().unwrap().iter().map(|(key,value)|json!({"key":format!("shop4_{key}"),"value":serde_json::to_string(value).unwrap()})).collect();
        let payload = json!({"records":records});
        let signed = format!("{{\"format\":\"xl-billing-private\",\"version\":1,\"createdAt\":\"2026-10-10T00:00:00Z\",\"payload\":{}}}",serde_json::to_string(&payload).unwrap());
        let checksum = format!("{:x}", Sha256::digest(signed.as_bytes()));
        let bytes = serde_json::to_vec(&json!({"format":"xl-billing-private","version":1,"createdAt":"2026-10-10T00:00:00Z","payload":payload,"checksum":{"algorithm":"SHA-256","value":checksum}})).unwrap();
        let mut plan = legacy_import::build_plan(&bytes, "2026-10-10").unwrap();
        legacy_unified::prepare(&mut plan, false).unwrap();
        assert!(plan.errors.is_empty(), "{:?}", plan.errors);
        plan
    }

    #[test]
    fn late_import_audit_failure_rolls_back_all_unified_records_and_retry_succeeds() {
        let plan = synthetic_plan();
        let mut connection = sqlite::open(Path::new(":memory:")).unwrap();
        // The import-batch audit is the last write, after snapshots, allocations,
        // adjustments, revisions and their audit rows have actually been posted.
        connection.execute_batch("CREATE TEMP TRIGGER synthetic_late_failure BEFORE INSERT ON audit_events WHEN NEW.entity_type='import_batch' BEGIN SELECT RAISE(ABORT,'Synthetic late import failure'); END;").unwrap();
        {
            let tx = connection.transaction().unwrap();
            let error = legacy::populate(&tx, &plan, "atomic-batch", true, "{}").unwrap_err();
            assert!(error.contains("Synthetic late import failure"), "{error}");
            for table in [
                "businesses",
                "parties",
                "items",
                "import_batches",
                "legacy_archive",
                "legacy_source_links",
                "invoice_series",
                "invoices",
                "imported_invoice_snapshots",
                "payments",
                "imported_payment_sources",
                "payment_allocations",
                "invoice_adjustments",
                "invoice_revisions",
                "audit_events",
            ] {
                let count: i64 = tx
                    .query_row(&format!("SELECT count(*) FROM {table}"), [], |r| r.get(0))
                    .unwrap();
                assert!(
                    count > 0,
                    "{table} must have been written before injected failure"
                );
            }
            tx.rollback().unwrap();
        }
        for table in [
            "businesses",
            "parties",
            "items",
            "import_batches",
            "legacy_archive",
            "legacy_source_links",
            "invoice_series",
            "invoices",
            "imported_invoice_snapshots",
            "payments",
            "imported_payment_sources",
            "payment_allocations",
            "invoice_adjustments",
            "invoice_revisions",
            "opening_receivables",
            "opening_versions",
            "opening_allocations",
            "audit_events",
        ] {
            let count: i64 = connection
                .query_row(&format!("SELECT count(*) FROM {table}"), [], |r| r.get(0))
                .unwrap();
            assert_eq!(count, 0, "Rollback must remove every partial {table} row");
        }
        connection
            .execute_batch("DROP TRIGGER synthetic_late_failure;")
            .unwrap();
        let tx = connection.transaction().unwrap();
        legacy::populate(&tx, &plan, "atomic-batch", true, "{}").unwrap();
        tx.commit().unwrap();
        super::validate(&connection).unwrap();
        let (total,cash,discount): (i64,i64,i64) = connection.query_row("SELECT (SELECT total_paise FROM invoices),(SELECT sum(amount_paise) FROM payments),(SELECT sum(amount_paise) FROM invoice_adjustments)",[],|r|Ok((r.get(0)?,r.get(1)?,r.get(2)?))).unwrap();
        assert_eq!((total, cash, discount), (100000, 30000, 10000));
        assert_eq!(total - cash - discount, 60000);
        assert_eq!(
            connection
                .query_row("SELECT count(*) FROM import_batches", [], |r| r
                    .get::<_, i64>(0))
                .unwrap(),
            1
        );
    }
}

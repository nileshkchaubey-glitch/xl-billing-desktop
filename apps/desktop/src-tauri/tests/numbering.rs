//! Synthetic numbering acceptance. Every file/connection belongs to a new temp directory.
#[path = "support/schema_two.rs"]
mod schema_two;
use rusqlite::{params, types::Value, Connection};
use std::{
    path::Path,
    sync::{Arc, Barrier},
};
use xl_billing_core::{infrastructure::sqlite, *};

fn fixture(path: &Path) -> (Backend, InvoiceInput) {
    let db = Backend::open(path).unwrap();
    db.save_business(BusinessInput {
        name: "Synthetic Numbering".into(),
        address: "".into(),
        phone: "".into(),
    })
    .unwrap();
    let party = db
        .create_party(PartyInput {
            party_type: Default::default(),
            creation: None,
            name: "Synthetic Party".into(),
            city: "".into(),
            address: "".into(),
            phone: "".into(),
        })
        .unwrap();
    let item = db
        .create_item(ItemInput {
            name: "Synthetic Item".into(),
            unit: "pcs".into(),
            sale_rate_paise: "420".into(),
            qty_precision: 0,
            brand: "".into(),
            packing: "".into(),
        })
        .unwrap();
    (
        db,
        InvoiceInput {
            idempotency_key: "synthetic-number-1".into(),
            party_id: party.id,
            invoice_date: "2026-10-22".into(),
            due_date: None,
            notes: "Synthetic only".into(),
            lines: vec![LineInput {
                item_id: item.id,
                packs: "".into(),
                qty: "25".into(),
                rate_paise: "420".into(),
            }],
            discount: DiscountInput {
                kind: "AMOUNT".into(),
                value: "0".into(),
            },
            received_paise: "0".into(),
            payment_method: "Cash".into(),
            editor_state: None,
        },
    )
}

fn select(db: &Backend, mode: InvoiceNumberingMode) {
    assert_eq!(
        db.set_invoice_numbering(InvoiceNumberingConfiguration { mode })
            .unwrap()
            .mode,
        mode
    );
}

fn next(db: &Backend, date: &str) -> String {
    db.preview_invoice_number(date, None).unwrap().next_number
}

/// Header-only fixtures exercise save-time reservation independently of the
/// importer. Real imported snapshots/receipts are covered in unified_legacy.rs.
fn historical(
    c: &Connection,
    seed: &str,
    number: &str,
    date: &str,
    status: &str,
) -> rusqlite::Result<usize> {
    c.execute("INSERT INTO invoices(id,business_id,party_id,series_id,invoice_number,idempotency_key,request_hash,invoice_date,due_date,notes,status,subtotal_paise,discount_paise,discount_kind,discount_value,total_paise,party_name_snapshot,party_phone_snapshot,party_address_snapshot,business_name_snapshot,business_phone_snapshot,business_address_snapshot,revision,created_at,updated_at) SELECT ?1,business_id,party_id,series_id,?2,?1,request_hash,?3,NULL,notes,?4,subtotal_paise,discount_paise,discount_kind,discount_value,total_paise,party_name_snapshot,party_phone_snapshot,party_address_snapshot,business_name_snapshot,business_phone_snapshot,business_address_snapshot,1,created_at,updated_at FROM invoices WHERE id=?5", params![sqlite::id(), number, date, status, seed])
}

fn snapshot(c: &Connection) -> Vec<(String, Vec<Vec<Value>>)> {
    let tables: Vec<String> = c.prepare("SELECT name FROM sqlite_master WHERE type='table' AND name NOT LIKE 'sqlite_%' ORDER BY name").unwrap().query_map([], |row| row.get(0)).unwrap().collect::<Result<_, _>>().unwrap();
    tables
        .into_iter()
        .map(|name| {
            let mut statement = c
                .prepare(&format!(
                    "SELECT * FROM \"{}\" ORDER BY rowid",
                    name.replace('"', "\"\"")
                ))
                .unwrap();
            let columns = statement.column_count();
            let rows = statement
                .query_map([], |row| (0..columns).map(|i| row.get(i)).collect())
                .unwrap()
                .collect::<Result<_, _>>()
                .unwrap();
            (name, rows)
        })
        .collect()
}

#[test]
fn default_and_preview_are_read_only_and_configuration_is_fixed_typed_and_audited() {
    let root = tempfile::tempdir().unwrap();
    let path = root.path().join("synthetic.sqlite3");
    let (db, input) = fixture(&path);
    let c = Connection::open(&path).unwrap();
    let before = snapshot(&c);
    assert_eq!(
        db.get_invoice_numbering().unwrap().mode,
        InvoiceNumberingMode::XlFinancialYear
    );
    assert_eq!(next(&db, "2026-10-22"), "XL/2026-27/000001");
    assert_eq!(
        db.preview_invoice_number("2026-10-22", Some(InvoiceNumberingMode::InvContinuous))
            .unwrap()
            .next_number,
        "INV-0001"
    );
    assert_eq!(
        snapshot(&c),
        before,
        "previews must not create or advance series/audit/configuration"
    );
    assert!(db.preview_invoice_number("2026-02-29", None).is_err());
    assert!(serde_json::from_str::<InvoiceNumberingConfiguration>(r#"{"mode":"CUSTOM"}"#).is_err());
    assert!(serde_json::from_str::<InvoiceNumberingConfiguration>(
        r#"{"mode":"INV_CONTINUOUS","nextSequence":"99"}"#
    )
    .is_err());
    select(&db, InvoiceNumberingMode::InvContinuous);
    select(&db, InvoiceNumberingMode::InvContinuous);
    assert_eq!(
        c.query_row(
            "SELECT count(*) FROM audit_events WHERE entity_type='invoice_numbering'",
            [],
            |row| row.get::<_, i64>(0)
        )
        .unwrap(),
        1
    );
    let (before_json, after_json): (String, String) = c
        .query_row(
            "SELECT before_json,after_json FROM audit_events WHERE entity_type='invoice_numbering'",
            [],
            |row| Ok((row.get(0)?, row.get(1)?)),
        )
        .unwrap();
    assert_eq!(
        serde_json::from_str::<InvoiceNumberingConfiguration>(&before_json)
            .unwrap()
            .mode,
        InvoiceNumberingMode::XlFinancialYear
    );
    assert_eq!(
        serde_json::from_str::<InvoiceNumberingConfiguration>(&after_json)
            .unwrap()
            .mode,
        InvoiceNumberingMode::InvContinuous
    );
    assert_eq!(db.create_invoice(input).unwrap().invoice_number, "INV-0001");
}

#[test]
fn inv_1095_resumes_at_1096_and_extreme_leading_zeros_are_numeric() {
    let root = tempfile::tempdir().unwrap();
    let path = root.path().join("synthetic.sqlite3");
    let (db, mut input) = fixture(&path);
    let seed = db.create_invoice(input.clone()).unwrap();
    let c = Connection::open(&path).unwrap();
    historical(&c, &seed.id, "INV-1095", "2026-09-01", "CANCELLED").unwrap();
    historical(
        &c,
        &seed.id,
        "INV-00000000000000000000000000001",
        "2026-10-21",
        "ISSUED",
    )
    .unwrap();
    select(&db, InvoiceNumberingMode::InvContinuous);
    input.idempotency_key = "after-1095".into();
    assert_eq!(db.create_invoice(input).unwrap().invoice_number, "INV-1096");
}

#[test]
fn saves_use_numeric_maximum_of_all_dates_cases_cancelled_and_late_headers() {
    let root = tempfile::tempdir().unwrap();
    let path = root.path().join("synthetic.sqlite3");
    let (db, mut input) = fixture(&path);
    let seed = db.create_invoice(input.clone()).unwrap();
    let c = Connection::open(&path).unwrap();
    for (number, date, status) in [
        ("INV-1095", "2026-09-01", "ISSUED"),
        ("inv-1100", "2001-01-01", "CANCELLED"),
        ("INV-999", "2026-10-21", "ISSUED"),
        ("InV-0000000000000000001098", "2026-10-20", "ISSUED"),
        ("INV-999999x", "2026-10-20", "ISSUED"),
        ("XINV-999999", "2026-10-20", "ISSUED"),
        ("INV-+999999", "2026-10-20", "ISSUED"),
    ] {
        historical(&c, &seed.id, number, date, status).unwrap();
    }
    select(&db, InvoiceNumberingMode::InvContinuous);
    assert_eq!(next(&db, "2026-10-22"), "INV-1101");
    historical(&c, &seed.id, "INV-1202", "2000-01-01", "CANCELLED").unwrap();
    input.idempotency_key = "synthetic-late-save".into();
    let saved = db.create_invoice(input).unwrap();
    assert_eq!(saved.invoice_number, "INV-1203");
    assert!(
        historical(&c, &seed.id, "inv-1203", "2026-10-22", "ISSUED").is_err(),
        "NOCASE identity must remain enforced"
    );
    historical(&c, &seed.id, "INV-9999", "2026-10-21", "ISSUED").unwrap();
    historical(&c, &seed.id, "INV-10000", "1999-01-01", "CANCELLED").unwrap();
    assert_eq!(next(&db, "2026-10-22"), "INV-10001");
    assert_eq!(db.get_invoice(&seed.id).unwrap(), seed);
    assert_eq!(db.get_invoice(&saved.id).unwrap(), saved);
}

#[test]
fn switching_restart_year_boundaries_cancellation_and_replay_preserve_counters() {
    let root = tempfile::tempdir().unwrap();
    let path = root.path().join("synthetic.sqlite3");
    let (db, mut input) = fixture(&path);
    assert_eq!(
        db.create_invoice(input.clone()).unwrap().invoice_number,
        "XL/2026-27/000001"
    );
    select(&db, InvoiceNumberingMode::InvContinuous);
    input.idempotency_key = "continuous-first".into();
    input.invoice_date = "2027-03-31".into();
    let original_input = input.clone();
    let first = db.create_invoice(input.clone()).unwrap();
    assert_eq!(first.invoice_number, "INV-0001");
    input.idempotency_key = "continuous-april".into();
    input.invoice_date = "2027-04-01".into();
    let second = db.create_invoice(input.clone()).unwrap();
    assert_eq!(second.invoice_number, "INV-0002");
    db.cancel_invoice(CancelInvoiceInput {
        invoice_id: second.id.clone(),
        expected_revision: 1,
        idempotency_key: "cancel-continuous".into(),
        reason: "Synthetic cancellation".into(),
    })
    .unwrap();
    select(&db, InvoiceNumberingMode::XlFinancialYear);
    assert_eq!(next(&db, "2027-03-31"), "XL/2026-27/000002");
    assert_eq!(next(&db, "2027-04-01"), "XL/2027-28/000001");
    input.idempotency_key = "xl-april".into();
    assert_eq!(
        db.create_invoice(input.clone()).unwrap().invoice_number,
        "XL/2027-28/000001"
    );
    input.idempotency_key = "xl-march".into();
    input.invoice_date = "2027-03-31".into();
    assert_eq!(
        db.create_invoice(input).unwrap().invoice_number,
        "XL/2026-27/000002"
    );
    assert_eq!(
        db.create_invoice(original_input.clone()).unwrap(),
        first,
        "mode changes must not affect successful replay"
    );
    let mut conflict = original_input.clone();
    conflict.notes = "Changed request".into();
    assert!(db
        .create_invoice(conflict)
        .unwrap_err()
        .contains("idempotency"));
    select(&db, InvoiceNumberingMode::InvContinuous);
    drop(db);
    let reopened = Backend::open(&path).unwrap();
    assert_eq!(next(&reopened, "2030-04-01"), "INV-0003");
    assert_eq!(next(&reopened, "2020-03-31"), "INV-0003");
    assert_eq!(
        reopened.get_invoice(&second.id).unwrap().status,
        "CANCELLED"
    );
    assert_eq!(reopened.create_invoice(original_input).unwrap(), first);
}

#[test]
fn late_failure_rolls_back_number_receipt_snapshots_audit_and_draft_then_retries() {
    let root = tempfile::tempdir().unwrap();
    let path = root.path().join("synthetic.sqlite3");
    let (db, mut input) = fixture(&path);
    select(&db, InvoiceNumberingMode::InvContinuous);
    input.received_paise = "2500".into();
    db.save_draft(input.clone()).unwrap();
    let c = Connection::open(&path).unwrap();
    let before = snapshot(&c);
    c.execute_batch("CREATE TRIGGER synthetic_final_failure BEFORE DELETE ON invoice_drafts BEGIN SELECT CASE WHEN (SELECT count(*) FROM invoices)=1 AND (SELECT count(*) FROM invoice_lines)=1 AND (SELECT count(*) FROM payments)=1 AND (SELECT count(*) FROM payment_allocations)=1 AND (SELECT count(*) FROM invoice_revisions)=1 THEN RAISE(ABORT,'Synthetic final draft failure') ELSE RAISE(ABORT,'Did not reach final writes') END; END;").unwrap();
    assert!(db
        .create_invoice(input.clone())
        .unwrap_err()
        .contains("Synthetic final draft failure"));
    assert_eq!(snapshot(&c), before);
    assert_eq!(db.bootstrap().unwrap().draft.unwrap(), input);
    assert_eq!(next(&db, "2026-10-22"), "INV-0001");
    c.execute_batch("DROP TRIGGER synthetic_final_failure;")
        .unwrap();
    let saved = db.create_invoice(input.clone()).unwrap();
    assert_eq!(saved.invoice_number, "INV-0001");
    assert_eq!(saved.received_paise, "2500");
    assert_eq!(saved.balance_paise, "8000");
    assert!(db.bootstrap().unwrap().draft.is_none());
    assert_eq!(db.create_invoice(input).unwrap(), saved);
    assert_eq!(next(&db, "2026-10-22"), "INV-0002");
}

#[test]
fn overflow_and_configuration_audit_failure_are_atomic_and_do_not_block_xl() {
    for number in [
        "INV-9223372036854775807",
        "INV-9223372036854775808",
        "INV-999999999999999999999999",
        "INV-9223372036854775806",
    ] {
        let root = tempfile::tempdir().unwrap();
        let path = root.path().join("synthetic.sqlite3");
        let (db, input) = fixture(&path);
        let seed = db.create_invoice(input).unwrap();
        let c = Connection::open(&path).unwrap();
        historical(&c, &seed.id, number, "2026-09-01", "CANCELLED").unwrap();
        let before = snapshot(&c);
        assert!(db
            .set_invoice_numbering(InvoiceNumberingConfiguration {
                mode: InvoiceNumberingMode::InvContinuous
            })
            .unwrap_err()
            .contains("sequence limit"));
        assert_eq!(snapshot(&c), before);
        assert_eq!(next(&db, "2026-10-22"), "XL/2026-27/000002");
    }
    let root = tempfile::tempdir().unwrap();
    let path = root.path().join("synthetic.sqlite3");
    let (db, mut input) = fixture(&path);
    let c = Connection::open(&path).unwrap();
    let before = snapshot(&c);
    c.execute_batch("CREATE TRIGGER synthetic_config_failure BEFORE INSERT ON audit_events WHEN NEW.entity_type='invoice_numbering' BEGIN SELECT RAISE(ABORT,'Synthetic configuration audit failure'); END;").unwrap();
    assert!(db
        .set_invoice_numbering(InvoiceNumberingConfiguration {
            mode: InvoiceNumberingMode::InvContinuous
        })
        .unwrap_err()
        .contains("configuration audit failure"));
    assert_eq!(snapshot(&c), before);
    c.execute_batch("DROP TRIGGER synthetic_config_failure;")
        .unwrap();
    select(&db, InvoiceNumberingMode::InvContinuous);
    db.create_invoice(input.clone()).unwrap();
    historical(
        &c,
        &db.bootstrap().unwrap().invoices[0].id,
        "INV-9223372036854775807",
        "2026-09-01",
        "CANCELLED",
    )
    .unwrap();
    input.idempotency_key = "overflow-save".into();
    db.save_draft(input.clone()).unwrap();
    let before = snapshot(&c);
    assert!(db
        .create_invoice(input)
        .unwrap_err()
        .contains("sequence limit"));
    assert_eq!(snapshot(&c), before);
    select(&db, InvoiceNumberingMode::XlFinancialYear);
    assert_eq!(next(&db, "2026-10-22"), "XL/2026-27/000001");
}

#[test]
fn independent_connections_allocate_distinct_continuous_numbers() {
    let root = tempfile::tempdir().unwrap();
    let path = root.path().join("synthetic.sqlite3");
    let (db, input) = fixture(&path);
    select(&db, InvoiceNumberingMode::InvContinuous);
    let other = Backend::open(&path).unwrap();
    let barrier = Arc::new(Barrier::new(2));
    let handles: Vec<_> = [db, other]
        .into_iter()
        .enumerate()
        .map(|(i, db)| {
            let barrier = Arc::clone(&barrier);
            let mut input = input.clone();
            input.idempotency_key = format!("concurrent-{i}");
            std::thread::spawn(move || {
                barrier.wait();
                db.create_invoice(input).unwrap().invoice_number
            })
        })
        .collect();
    let mut numbers: Vec<_> = handles.into_iter().map(|h| h.join().unwrap()).collect();
    numbers.sort();
    assert_eq!(numbers, ["INV-0001", "INV-0002"]);
}

#[test]
fn schema_six_upgrade_preserves_all_existing_rows_and_defaults_to_xl() {
    let root = tempfile::tempdir().unwrap();
    let path = root.path().join("synthetic-v6.sqlite3");
    schema_two::fixture(&path);
    let mut c = Connection::open(&path).unwrap();
    c.execute_batch("PRAGMA foreign_keys=OFF;").unwrap();
    let tx = c.transaction().unwrap();
    for (version, migration) in [
        (3, include_str!("../migrations/0003_party_city.sql")),
        (4, include_str!("../migrations/0004_legacy_openings.sql")),
        (5, include_str!("../migrations/0005_unified_legacy.sql")),
        (6, include_str!("../migrations/0006_manual_openings.sql")),
    ] {
        tx.execute_batch(migration).unwrap();
        tx.execute(
            "INSERT INTO schema_migrations VALUES(?1,?2,'2026-10-22')",
            params![version, sqlite::checksum(migration.as_bytes())],
        )
        .unwrap();
    }
    tx.commit().unwrap();
    sqlite::validate_database_version(&c, 6).unwrap();
    let before = schema_two::records(&path);
    drop(c);
    let db = Backend::open(&path).unwrap();
    assert_eq!(
        db.health().unwrap().schema_version,
        xl_billing_core::infrastructure::sqlite::SCHEMA_VERSION
    );
    let mut after = schema_two::records(&path);
    // Schema 8 appends a presentation-only width column; compare all old fields.
    for row in after.get_mut("workspace_preferences").unwrap() {
        assert_eq!(row.pop().as_deref(), Some("'{}'")); // print options
        assert_eq!(row.pop().as_deref(), Some("'{}'")); // Sales widths
    }
    assert_eq!(after, before);
    assert_eq!(next(&db, "2026-10-22"), "XL/2026-27/000004");
    assert!(db.bootstrap().unwrap().draft.is_some());
    let c = Connection::open(&path).unwrap();
    sqlite::validate_database_version(&c, xl_billing_core::infrastructure::sqlite::SCHEMA_VERSION)
        .unwrap();
}

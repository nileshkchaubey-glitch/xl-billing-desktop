//! Regression checks for transaction ownership and application-side stored-data checks.
//! Every database and fault injection in this file is synthetic and temporary.
use rusqlite::Connection;
use xl_billing_core::*;

fn fixture(path: &std::path::Path) -> (Backend, InvoiceInput) {
    let backend = Backend::open(path).unwrap();
    backend
        .save_business(BusinessInput {
            name: "Synthetic architecture business".into(),
            address: "".into(),
            phone: "".into(),
        })
        .unwrap();
    let party = backend
        .create_party(PartyInput {
            party_type: Default::default(),
            creation: None,
            city: "".into(),
            name: "Synthetic architecture party".into(),
            phone: "".into(),
            address: "".into(),
        })
        .unwrap();
    let item = backend
        .create_item(ItemInput {
            name: "Synthetic architecture item".into(),
            unit: "kg".into(),
            sale_rate_paise: "500".into(),
            qty_precision: 3,
            brand: "Synthetic".into(),
            packing: "Example pack".into(),
        })
        .unwrap();
    let input = InvoiceInput {
        idempotency_key: "architecture-save".into(),
        party_id: party.id,
        invoice_date: "2026-10-15".into(),
        due_date: None,
        notes: "Synthetic only".into(),
        lines: vec![LineInput {
            item_id: item.id,
            packs: "3".into(),
            qty: "1.25".into(),
            rate_paise: "500".into(),
        }],
        discount: DiscountInput {
            kind: "AMOUNT".into(),
            value: "75".into(),
        },
        received_paise: "800".into(),
        payment_method: "Cash".into(),
        editor_state: None,
    };
    (backend, input)
}

#[test]
fn final_draft_clearance_failure_rolls_back_every_issue_write() {
    let directory = tempfile::tempdir().unwrap();
    let path = directory.path().join("late-failure.sqlite3");
    let (backend, input) = fixture(&path);
    backend.save_draft(input.clone()).unwrap();
    let connection = Connection::open(&path).unwrap();
    let audit_before: i64 = connection
        .query_row("SELECT count(*) FROM audit_events", [], |row| row.get(0))
        .unwrap();
    connection.execute_batch("CREATE TRIGGER synthetic_draft_clear_failure BEFORE DELETE ON invoice_drafts BEGIN SELECT RAISE(ABORT, 'Synthetic final write failure'); END;").unwrap();

    assert!(backend.create_invoice(input.clone()).is_err());
    for table in [
        "invoices",
        "invoice_lines",
        "invoice_series",
        "payments",
        "payment_allocations",
    ] {
        let count: i64 = connection
            .query_row(&format!("SELECT count(*) FROM {table}"), [], |row| {
                row.get(0)
            })
            .unwrap();
        assert_eq!(count, 0, "partial {table} rows after final write failure");
    }
    let audit_after: i64 = connection
        .query_row("SELECT count(*) FROM audit_events", [], |row| row.get(0))
        .unwrap();
    assert_eq!(audit_after, audit_before);
    let state = backend.bootstrap().unwrap();
    assert!(state.invoices.is_empty());
    assert_eq!(state.draft.unwrap().idempotency_key, input.idempotency_key);

    connection
        .execute_batch("DROP TRIGGER synthetic_draft_clear_failure;")
        .unwrap();
    let saved = backend.create_invoice(input.clone()).unwrap();
    assert_eq!(saved.invoice_number, "XL/2026-27/000001");
    assert_eq!(saved.total_paise, "1800");
    assert_eq!(saved.received_paise, "800");
    assert_eq!(saved.balance_paise, "1000");
    assert!(backend.bootstrap().unwrap().draft.is_none());
    assert_eq!(backend.create_invoice(input).unwrap().id, saved.id);
    let issue_audits: i64 = connection
        .query_row(
            "SELECT count(*) FROM audit_events WHERE action IN ('ISSUED', 'INITIAL_RECEIPT')",
            [],
            |row| row.get(0),
        )
        .unwrap();
    assert_eq!(issue_audits, 2);
    assert_eq!(backend.health().unwrap().integrity, "ok");
}

#[test]
fn saved_invoice_reads_reject_corrupt_line_and_total_snapshots() {
    let directory = tempfile::tempdir().unwrap();
    let path = directory.path().join("corrupt-snapshot.sqlite3");
    let (backend, input) = fixture(&path);
    let saved = backend.create_invoice(input.clone()).unwrap();
    let connection = Connection::open(&path).unwrap();
    // Normal writes remain blocked by the original immutable snapshot triggers.
    assert!(connection
        .execute("UPDATE invoice_lines SET final_qty_decimal = '99'", [])
        .is_err());
    assert!(connection
        .execute("UPDATE invoices SET total_paise = total_paise + 1", [])
        .is_err());
    // Deliberately damage only this disposable database to exercise read validation.
    connection
        .execute_batch(
            "DROP TRIGGER line_no_update; UPDATE invoice_lines SET final_qty_decimal = '99';",
        )
        .unwrap();
    assert!(backend
        .get_invoice(&saved.id)
        .unwrap_err()
        .contains("line invariant"));
    assert!(backend
        .create_invoice(input.clone())
        .unwrap_err()
        .contains("line invariant"));
    connection.execute_batch("UPDATE invoice_lines SET final_qty_decimal = '3.75'; DROP TRIGGER invoice_update_guard; UPDATE invoices SET subtotal_paise = subtotal_paise + 1, total_paise = total_paise + 1;").unwrap();
    assert!(backend
        .get_invoice(&saved.id)
        .unwrap_err()
        .contains("totals invariant"));
    assert!(backend
        .create_invoice(input)
        .unwrap_err()
        .contains("totals invariant"));
}

//! Independent Phase 1A acceptance checks using synthetic databases only.
use rusqlite::Connection;
use std::sync::{Arc, Barrier};
use xl_billing_core::*;

fn masters(backend: &Backend) -> (String, String) {
    backend
        .save_business(BusinessInput {
            name: "QA Synthetic Wholesale".into(),
            address: "Fictional address".into(),
            phone: "".into(),
        })
        .unwrap();
    let party = backend
        .create_party(PartyInput {
            party_type: Default::default(),
            creation: None,
            city: "".into(),
            name: "QA Party — Synthetic".into(),
            phone: "".into(),
            address: "".into(),
        })
        .unwrap();
    let item = backend
        .create_item(ItemInput {
            name: "QA Synthetic kg".into(),
            unit: "kg".into(),
            sale_rate_paise: "420".into(),
            qty_precision: 3,
            brand: "Synthetic".into(),
            packing: "Example pack".into(),
        })
        .unwrap();
    (party.id, item.id)
}

fn request(party: &str, item: &str, key: &str) -> InvoiceInput {
    InvoiceInput {
        idempotency_key: key.into(),
        party_id: party.into(),
        invoice_date: "2026-10-15".into(),
        due_date: None,
        notes: "Synthetic QA only".into(),
        lines: vec![LineInput {
            item_id: item.into(),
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
    }
}

#[test]
fn invalid_numeric_text_cannot_be_saved_or_change_sequence() {
    let backend = Backend::open(":memory:").unwrap();
    let (party, item) = masters(&backend);
    for packs in [
        "-1",
        "0",
        "1.5",
        "1e3",
        "Infinity",
        "NaN",
        "99999999999999999999999999999999",
    ] {
        let mut input = request(&party, &item, &format!("invalid-packs-{packs}"));
        input.lines[0].packs = packs.into();
        assert!(
            backend.create_invoice(input).is_err(),
            "accepted invalid Packs {packs}"
        );
    }
    for qty in [
        "-1",
        "0",
        "1.0001",
        "1e3",
        "Infinity",
        "NaN",
        "99999999999999999999999999999999",
    ] {
        let mut input = request(&party, &item, &format!("invalid-qty-{qty}"));
        input.lines[0].qty = qty.into();
        assert!(
            backend.create_invoice(input).is_err(),
            "accepted invalid Qty {qty}"
        );
    }
    for rate in ["-1", "1.5", "1e3", "Infinity", "9223372036854775808"] {
        let mut input = request(&party, &item, &format!("invalid-rate-{rate}"));
        input.lines[0].rate_paise = rate.into();
        assert!(
            backend.create_invoice(input).is_err(),
            "accepted invalid rate {rate}"
        );
    }
    let invoice = backend
        .create_invoice(request(&party, &item, "after-invalid"))
        .unwrap();
    assert!(invoice.invoice_number.ends_with("000001"));
    assert_eq!(backend.bootstrap().unwrap().invoices.len(), 1);
}

#[test]
fn fixed_point_half_up_rounding_and_checked_overflow() {
    let backend = Backend::open(":memory:").unwrap();
    let (party, item) = masters(&backend);
    for (quantity, rate, expected) in [
        ("0.005", "100", "1"),
        ("0.015", "100", "2"),
        ("1.255", "100", "126"),
        ("1.25", "8000", "10000"),
    ] {
        let mut input = request(&party, &item, "rounding");
        input.lines[0].qty = quantity.into();
        input.lines[0].rate_paise = rate.into();
        assert_eq!(
            backend.preview_invoice(input).unwrap().total_paise,
            expected
        );
    }
    let mut overflow = request(&party, &item, "overflow");
    overflow.lines[0].qty = "2".into();
    overflow.lines[0].rate_paise = i64::MAX.to_string();
    assert!(backend.create_invoice(overflow).is_err());
    assert!(backend.bootstrap().unwrap().invoices.is_empty());
}

#[test]
fn receipt_and_discount_validation_leave_recoverable_draft() {
    let backend = Backend::open(":memory:").unwrap();
    let (party, item) = masters(&backend);
    let mut input = request(&party, &item, "receipt-draft");
    backend.save_draft(input.clone()).unwrap();
    for received in ["-1", "10501", "1.5", "1e3", "9223372036854775808"] {
        input.received_paise = received.into();
        assert!(
            backend.create_invoice(input.clone()).is_err(),
            "accepted received {received}"
        );
        assert!(backend.bootstrap().unwrap().draft.is_some());
        assert!(backend.bootstrap().unwrap().invoices.is_empty());
    }
    input.received_paise = "0".into();
    for (kind, value) in [
        ("AMOUNT", "10501"),
        ("AMOUNT", "-1"),
        ("PERCENT", "100.01"),
        ("PERCENT", "-1"),
        ("UNKNOWN", "0"),
    ] {
        input.discount = DiscountInput {
            kind: kind.into(),
            value: value.into(),
        };
        assert!(
            backend.create_invoice(input.clone()).is_err(),
            "accepted discount {kind} {value}"
        );
    }
    input.discount = DiscountInput {
        kind: "AMOUNT".into(),
        value: "0".into(),
    };
    input.received_paise = "10500".into();
    let invoice = backend.create_invoice(input).unwrap();
    assert_eq!(invoice.balance_paise, "0");
    assert_eq!(invoice.received_paise, invoice.total_paise);
    assert!(backend.bootstrap().unwrap().draft.is_none());
}

#[test]
fn sql_write_failure_rolls_back_lines_receipt_audit_and_number() {
    let directory = tempfile::tempdir().unwrap();
    let path = directory.path().join("qa.sqlite3");
    let backend = Backend::open(&path).unwrap();
    let (party, item) = masters(&backend);
    let connection = Connection::open(&path).unwrap();
    let audit_before: i64 = connection
        .query_row("SELECT COUNT(*) FROM audit_events", [], |row| row.get(0))
        .unwrap();
    connection.execute_batch("CREATE TRIGGER qa_forced_write_failure BEFORE INSERT ON payment_allocations BEGIN SELECT RAISE(ABORT, 'QA simulated write failure'); END;").unwrap();
    let mut input = request(&party, &item, "retry-after-write-failure");
    input.received_paise = "5000".into();
    assert!(backend.create_invoice(input.clone()).is_err());
    for table in [
        "invoices",
        "invoice_lines",
        "payments",
        "payment_allocations",
    ] {
        let count: i64 = connection
            .query_row(&format!("SELECT COUNT(*) FROM {table}"), [], |row| {
                row.get(0)
            })
            .unwrap();
        assert_eq!(count, 0, "partial {table} rows after failed transaction");
    }
    let audit_after: i64 = connection
        .query_row("SELECT COUNT(*) FROM audit_events", [], |row| row.get(0))
        .unwrap();
    assert_eq!(audit_after, audit_before);
    connection
        .execute_batch("DROP TRIGGER qa_forced_write_failure;")
        .unwrap();
    let invoice = backend.create_invoice(input).unwrap();
    assert!(invoice.invoice_number.ends_with("000001"));
    let (amount, allocated): (i64, i64) = connection.query_row("SELECT p.amount_paise, SUM(a.amount_paise) FROM payments p JOIN payment_allocations a ON a.payment_id=p.id GROUP BY p.id", [], |row| Ok((row.get(0)?, row.get(1)?))).unwrap();
    assert_eq!((amount, allocated), (5000, 5000));
    assert_eq!(backend.health().unwrap().foreign_key_violations, 0);
}

#[test]
fn concurrent_connections_have_unique_numbers_and_replay_one_request() {
    let directory = tempfile::tempdir().unwrap();
    let path = directory.path().join("concurrent.sqlite3");
    let backend = Backend::open(&path).unwrap();
    let (party, item) = masters(&backend);
    let connections: Vec<_> = (0..8).map(|_| Backend::open(&path).unwrap()).collect();
    let barrier = Arc::new(Barrier::new(connections.len()));
    let handles: Vec<_> = connections
        .into_iter()
        .enumerate()
        .map(|(index, connection)| {
            let barrier = Arc::clone(&barrier);
            let mut input = request(&party, &item, &format!("concurrent-{index}"));
            // Four callers represent retransmission of one identical save.
            if index < 4 {
                input.idempotency_key = "same-concurrent-save".into();
            }
            std::thread::spawn(move || {
                barrier.wait();
                connection.create_invoice(input).unwrap()
            })
        })
        .collect();
    let results: Vec<_> = handles
        .into_iter()
        .map(|handle| handle.join().unwrap())
        .collect();
    assert!(results[..4]
        .iter()
        .all(|invoice| invoice.id == results[0].id));
    let invoices = backend.bootstrap().unwrap().invoices;
    assert_eq!(invoices.len(), 5);
    let numbers: std::collections::HashSet<_> = invoices
        .iter()
        .map(|invoice| &invoice.invoice_number)
        .collect();
    assert_eq!(numbers.len(), invoices.len());
    assert_eq!(backend.health().unwrap().integrity, "ok");
}

#[test]
fn raw_draft_text_survives_restart_and_does_not_change_invoice_fingerprint() {
    let directory = tempfile::tempdir().unwrap();
    let path = directory.path().join("incomplete-draft.sqlite3");
    let backend = Backend::open(&path).unwrap();
    let (party, item) = masters(&backend);
    let mut input = request(&party, &item, "raw-draft-recovery");
    let canonical = xl_billing_core::domain::billing::canonical(&input).unwrap();
    let old_envelope = serde_json::to_value(&canonical).unwrap();
    assert!(old_envelope.get("editorState").is_none());
    input.notes = "Latest synthetic note".into();
    input.editor_state = Some(DraftEditorState {
        invoice_date: "29/02/2026".into(),
        due_date: "17/".into(),
        lines: vec![DraftEditorLine {
            item_id: item,
            packs: "".into(),
            qty: "25".into(),
            rate: "4.".into(),
        }],
        discount: "1.234".into(),
        received: "".into(),
    });
    let wire = serde_json::to_string(&input).unwrap();
    let roundtrip: InvoiceInput = serde_json::from_str(&wire).unwrap();
    assert_eq!(roundtrip, input);
    backend.save_draft(roundtrip).unwrap();
    drop(backend);
    let backend = Backend::open(&path).unwrap();
    let recovered = backend.bootstrap().unwrap().draft.unwrap();
    assert_eq!(recovered, input);
    let mut issued = recovered.clone();
    issued.editor_state = None;
    assert_eq!(
        xl_billing_core::domain::billing::canonical(&recovered).unwrap(),
        xl_billing_core::domain::billing::canonical(&issued).unwrap()
    );
    // Invalid financial input still cannot pass native validation.
    issued.lines[0].rate_paise = "4.".into();
    assert!(backend.create_invoice(issued).is_err());
    let state = backend.bootstrap().unwrap();
    assert!(state.invoices.is_empty());
    assert_eq!(state.draft.unwrap(), input);
}

#[test]
fn restart_retains_receipts_snapshots_and_working_draft() {
    let directory = tempfile::tempdir().unwrap();
    let path = directory.path().join("restart.sqlite3");
    let (saved_id, draft_key) = {
        let backend = Backend::open(&path).unwrap();
        let (party, item) = masters(&backend);
        let mut input = request(&party, &item, "persisted-invoice");
        input.lines[0].packs = "3".into();
        input.received_paise = "10000".into();
        let saved = backend.create_invoice(input.clone()).unwrap();
        input.idempotency_key = "persisted-draft".into();
        backend.save_draft(input.clone()).unwrap();
        (saved.id, input.idempotency_key)
    };
    let backend = Backend::open(&path).unwrap();
    let invoice = backend.get_invoice(&saved_id).unwrap();
    assert_eq!(
        (
            &*invoice.total_paise,
            &*invoice.received_paise,
            &*invoice.balance_paise
        ),
        ("31500", "10000", "21500")
    );
    assert_eq!(
        (
            &*invoice.lines[0].packs,
            &*invoice.lines[0].qty,
            &*invoice.lines[0].final_qty
        ),
        ("3", "25", "75")
    );
    assert_eq!(invoice.lines[0].item_name, "QA Synthetic kg");
    let state = backend.bootstrap().unwrap();
    assert_eq!(state.draft.unwrap().idempotency_key, draft_key);
    assert_eq!(state.parties[0].outstanding_paise, "21500");
    backend.clear_draft().unwrap();
    drop(backend);
    assert!(Backend::open(&path)
        .unwrap()
        .bootstrap()
        .unwrap()
        .draft
        .is_none());
}

#[test]
fn calendar_dates_financial_year_boundary_and_piece_precision() {
    let backend = Backend::open(":memory:").unwrap();
    let (party, item) = masters(&backend);
    for date in [
        "2025-02-29",
        "2026-04-31",
        "2026-10-32",
        "2026-1-01",
        "2026-10-15T00:00:00Z",
    ] {
        let mut input = request(&party, &item, &format!("bad-date-{date}"));
        input.invoice_date = date.into();
        assert!(
            backend.create_invoice(input).is_err(),
            "accepted invalid calendar date {date}"
        );
    }
    let mut invalid_due = request(&party, &item, "invalid-due");
    invalid_due.due_date = Some("2026-10-14".into());
    assert!(backend.create_invoice(invalid_due).is_err());
    for (index, date, number) in [
        (0, "2026-03-31", "XL/2025-26/000001"),
        (1, "2026-04-01", "XL/2026-27/000001"),
        (2, "2026-10-15", "XL/2026-27/000002"),
        (3, "2024-02-29", "XL/2023-24/000001"),
    ] {
        let mut input = request(&party, &item, &format!("financial-year-{index}"));
        input.invoice_date = date.into();
        assert_eq!(
            backend.create_invoice(input).unwrap().invoice_number,
            number
        );
    }
    let piece = backend
        .create_item(ItemInput {
            name: "QA Whole Pieces".into(),
            unit: "pcs".into(),
            sale_rate_paise: "100".into(),
            qty_precision: 0,
            brand: "".into(),
            packing: "".into(),
        })
        .unwrap();
    let mut fractional_piece = request(&party, &piece.id, "piece-precision");
    fractional_piece.lines[0].qty = "1.25".into();
    assert!(backend.create_invoice(fractional_piece).is_err());
    assert_eq!(backend.bootstrap().unwrap().invoices.len(), 4);
}

#[test]
fn last_rate_is_party_specific_and_orders_by_business_date() {
    let backend = Backend::open(":memory:").unwrap();
    let (party, item) = masters(&backend);
    let other = backend
        .create_party(PartyInput {
            party_type: Default::default(),
            creation: None,
            city: "".into(),
            name: "QA Other Synthetic Party".into(),
            phone: "".into(),
            address: "".into(),
        })
        .unwrap();
    assert_eq!(backend.last_rate(&party, &item).unwrap(), None);
    for (key, customer, date, rate) in [
        ("rate-original", &party, "2026-10-14", "555"),
        ("rate-other-customer", &other.id, "2026-10-15", "999"),
        ("rate-current", &party, "2026-10-16", "600"),
        ("rate-backdated", &party, "2026-10-13", "300"),
    ] {
        let mut input = request(customer, &item, key);
        input.invoice_date = date.into();
        input.lines[0].rate_paise = rate.into();
        backend.create_invoice(input).unwrap();
    }
    assert_eq!(
        backend.last_rate(&party, &item).unwrap(),
        Some("600".into())
    );
    assert_eq!(
        backend.last_rate(&other.id, &item).unwrap(),
        Some("999".into())
    );
}

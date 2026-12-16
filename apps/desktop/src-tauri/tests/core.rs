use xl_billing_core::*;

fn fixture() -> (Backend, String, String) {
    let backend = Backend::open(":memory:").unwrap();
    backend
        .save_business(BusinessInput {
            name: "Synthetic Wholesale".into(),
            address: "Test address".into(),
            phone: "".into(),
        })
        .unwrap();
    let party = backend
        .create_party(PartyInput {
            party_type: Default::default(),
            creation: None,
            city: "".into(),
            name: "Synthetic Party".into(),
            phone: "".into(),
            address: "".into(),
        })
        .unwrap();
    let item = backend
        .create_item(ItemInput {
            name: "Synthetic kg".into(),
            unit: "kg".into(),
            sale_rate_paise: "420".into(),
            qty_precision: 3,
            brand: "".into(),
            packing: "".into(),
        })
        .unwrap();
    (backend, party.id, item.id)
}

fn input(party: &str, item: &str) -> InvoiceInput {
    InvoiceInput {
        idempotency_key: "core-test-request-1".into(),
        party_id: party.into(),
        invoice_date: "2026-10-15".into(),
        due_date: None,
        notes: "".into(),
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
fn open_box_parcels_decimal_and_half_up() {
    let (backend, party, item) = fixture();
    let mut request = input(&party, &item);
    let open = backend.preview_invoice(request.clone()).unwrap();
    assert_eq!(open.lines[0].final_qty, "25");
    assert_eq!(open.total_paise, "10500");
    request.lines[0].packs = "3".into();
    assert_eq!(
        backend
            .preview_invoice(request.clone())
            .unwrap()
            .total_paise,
        "31500"
    );
    request.lines[0].packs.clear();
    request.lines[0].qty = "1.25".into();
    request.lines[0].rate_paise = "8000".into();
    assert_eq!(
        backend
            .preview_invoice(request.clone())
            .unwrap()
            .total_paise,
        "10000"
    );
    request.lines[0].qty = "0.005".into();
    request.lines[0].rate_paise = "100".into();
    assert_eq!(backend.preview_invoice(request).unwrap().total_paise, "1");
}

#[test]
fn replay_conflict_and_overpayment_are_safe() {
    let (backend, party, item) = fixture();
    let mut request = input(&party, &item);
    request.received_paise = "5000".into();
    backend.save_draft(request.clone()).unwrap();
    let invoice = backend.create_invoice(request.clone()).unwrap();
    assert_eq!(invoice.received_paise, "5000");
    assert_eq!(invoice.balance_paise, "5500");
    assert!(backend.bootstrap().unwrap().draft.is_none());
    assert_eq!(
        backend.create_invoice(request.clone()).unwrap().id,
        invoice.id
    );
    request.lines[0].qty = "26".into();
    assert!(backend
        .create_invoice(request.clone())
        .unwrap_err()
        .contains("idempotency"));
    request.idempotency_key = "core-test-request-2".into();
    request.received_paise = "999999".into();
    assert!(backend.create_invoice(request).is_err());
    assert_eq!(backend.bootstrap().unwrap().invoices.len(), 1);
    assert_eq!(backend.health().unwrap().integrity, "ok");
}

#[test]
fn restart_preserves_snapshots_and_next_number() {
    let directory = tempfile::tempdir().unwrap();
    let path = directory.path().join("billing.sqlite3");
    let (saved_id, party, item) = {
        let backend = Backend::open(&path).unwrap();
        backend
            .save_business(BusinessInput {
                name: "Original Synthetic Business".into(),
                address: "Original".into(),
                phone: "".into(),
            })
            .unwrap();
        let party = backend
            .create_party(PartyInput {
                party_type: Default::default(),
                creation: None,
                city: "".into(),
                name: "Original Synthetic Party".into(),
                phone: "".into(),
                address: "".into(),
            })
            .unwrap()
            .id;
        let item = backend
            .create_item(ItemInput {
                name: "Original Synthetic Item".into(),
                unit: "pcs".into(),
                sale_rate_paise: "420".into(),
                qty_precision: 0,
                brand: "".into(),
                packing: "".into(),
            })
            .unwrap()
            .id;
        let invoice = backend.create_invoice(input(&party, &item)).unwrap();
        backend
            .save_business(BusinessInput {
                name: "Changed Synthetic Business".into(),
                address: "Changed".into(),
                phone: "".into(),
            })
            .unwrap();
        (invoice.id, party, item)
    };
    let backend = Backend::open(&path).unwrap();
    let invoice = backend.get_invoice(&saved_id).unwrap();
    assert_eq!(invoice.business.name, "Original Synthetic Business");
    let mut next = input(&party, &item);
    next.idempotency_key = "restart-next".into();
    assert!(backend
        .create_invoice(next)
        .unwrap()
        .invoice_number
        .ends_with("000002"));
}

#[test]
fn canonical_replay_and_late_draft_cannot_duplicate_finalized_sale() {
    let (backend, party, item) = fixture();
    let request = input(&party, &item);
    let first = backend.create_invoice(request.clone()).unwrap();
    let mut normalized = request.clone();
    normalized.lines[0].qty = "025.000".into();
    normalized.lines[0].rate_paise = "000420".into();
    normalized.discount.value = "0000".into();
    normalized.received_paise = "0000".into();
    assert_eq!(backend.create_invoice(normalized).unwrap().id, first.id);
    backend.save_draft(request).unwrap();
    assert!(backend.bootstrap().unwrap().draft.is_none());
    assert_eq!(backend.bootstrap().unwrap().invoices.len(), 1);
}

#[test]
fn exact_i64_money_survives_json_and_percentage_rounds_half_up() {
    let (backend, party, item) = fixture();
    let mut request = input(&party, &item);
    request.lines[0].qty = "1".into();
    request.lines[0].rate_paise = i64::MAX.to_string();
    let invoice = backend.create_invoice(request).unwrap();
    assert_eq!(invoice.total_paise, "9223372036854775807");
    let encoded = serde_json::to_value(&invoice).unwrap();
    assert_eq!(encoded["totalPaise"].as_str(), Some("9223372036854775807"));
    let mut percentage = input(&party, &item);
    percentage.lines[0].qty = "1".into();
    percentage.lines[0].rate_paise = "5".into();
    percentage.discount = DiscountInput {
        kind: "PERCENT".into(),
        value: "10".into(),
    };
    let totals = backend.preview_invoice(percentage).unwrap();
    assert_eq!(totals.discount_paise, "1");
    assert_eq!(totals.total_paise, "4");
}

#[test]
fn large_fully_paid_invoices_keep_party_outstanding_exact() {
    let (backend, party, item) = fixture();
    for index in 0..3 {
        let mut request = input(&party, &item);
        request.idempotency_key = format!("huge-invoice-{index}");
        request.lines[0].qty = "1".into();
        request.lines[0].rate_paise = i64::MAX.to_string();
        if index < 2 {
            request.received_paise = i64::MAX.to_string();
        }
        backend.create_invoice(request).unwrap();
        let state = backend.bootstrap().unwrap();
        assert_eq!(state.invoices.len(), index + 1);
        assert_eq!(
            state.parties[0].outstanding_paise,
            if index < 2 {
                "0".into()
            } else {
                i64::MAX.to_string()
            }
        );
    }
    assert_eq!(backend.health().unwrap().integrity, "ok");
}

#[test]
fn receivable_aggregate_overflow_preserves_draft_audit_and_next_number() {
    let directory = tempfile::tempdir().unwrap();
    let path = directory.path().join("receivable-limit.sqlite3");
    let backend = Backend::open(&path).unwrap();
    backend
        .save_business(BusinessInput {
            name: "Synthetic Limit Test".into(),
            address: "".into(),
            phone: "".into(),
        })
        .unwrap();
    let party = backend
        .create_party(PartyInput {
            party_type: Default::default(),
            creation: None,
            city: "".into(),
            name: "Synthetic Party".into(),
            phone: "".into(),
            address: "".into(),
        })
        .unwrap();
    let item = backend
        .create_item(ItemInput {
            name: "Synthetic Item".into(),
            unit: "pcs".into(),
            sale_rate_paise: "1".into(),
            qty_precision: 0,
            brand: "".into(),
            packing: "".into(),
        })
        .unwrap();
    let mut large = input(&party.id, &item.id);
    large.lines[0].qty = "1".into();
    large.lines[0].rate_paise = i64::MAX.to_string();
    backend.create_invoice(large).unwrap();
    let mut next = input(&party.id, &item.id);
    next.idempotency_key = "over-aggregate-limit".into();
    next.lines[0].qty = "1".into();
    next.lines[0].rate_paise = "1".into();
    backend.save_draft(next.clone()).unwrap();
    let connection = rusqlite::Connection::open(&path).unwrap();
    let audit_before: i64 = connection
        .query_row("SELECT count(*) FROM audit_events", [], |row| row.get(0))
        .unwrap();
    assert!(backend
        .create_invoice(next.clone())
        .unwrap_err()
        .contains("outstanding"));
    let audit_after: i64 = connection
        .query_row("SELECT count(*) FROM audit_events", [], |row| row.get(0))
        .unwrap();
    assert_eq!(audit_after, audit_before);
    let state = backend.bootstrap().unwrap();
    assert_eq!(state.invoices.len(), 1);
    assert_eq!(state.parties[0].outstanding_paise, i64::MAX.to_string());
    assert_eq!(state.draft.unwrap().idempotency_key, next.idempotency_key);
    let sequence: i64 = connection
        .query_row("SELECT next_sequence FROM invoice_series", [], |row| {
            row.get(0)
        })
        .unwrap();
    assert_eq!(sequence, 2);
    next.received_paise = "1".into();
    let saved = backend.create_invoice(next).unwrap();
    assert!(saved.invoice_number.ends_with("000002"));
    let state = backend.bootstrap().unwrap();
    assert_eq!(state.invoices.len(), 2);
    assert_eq!(state.parties[0].outstanding_paise, i64::MAX.to_string());
    assert!(state.draft.is_none());
    assert_eq!(backend.health().unwrap().integrity, "ok");
}

#[test]
fn migration_checksum_and_unknown_schema_are_rejected() {
    let directory = tempfile::tempdir().unwrap();
    let path = directory.path().join("migration.sqlite3");
    drop(Backend::open(&path).unwrap());
    let connection = rusqlite::Connection::open(&path).unwrap();
    connection
        .execute(
            "UPDATE schema_migrations SET checksum = 'tampered' WHERE version = 1",
            [],
        )
        .unwrap();
    let error = match Backend::open(&path) {
        Ok(_) => panic!("accepted tampered migration"),
        Err(error) => error,
    };
    assert!(error.contains("checksum"));
    connection.execute("INSERT INTO schema_migrations(version, checksum, applied_at) VALUES(999, 'future', '2026-10-15')", []).unwrap();
    let error = match Backend::open(&path) {
        Ok(_) => panic!("accepted future schema"),
        Err(error) => error,
    };
    assert!(error.contains("newer"));
}

#[test]
fn locked_database_fails_visibly_preserves_draft_and_retries_once_unlocked() {
    let directory = tempfile::tempdir().unwrap();
    let path = directory.path().join("locked.sqlite3");
    let backend = Backend::open(&path).unwrap();
    backend
        .save_business(BusinessInput {
            name: "Synthetic Lock Test".into(),
            address: "".into(),
            phone: "".into(),
        })
        .unwrap();
    let party = backend
        .create_party(PartyInput {
            party_type: Default::default(),
            creation: None,
            city: "".into(),
            name: "Synthetic Party".into(),
            phone: "".into(),
            address: "".into(),
        })
        .unwrap();
    let item = backend
        .create_item(ItemInput {
            name: "Synthetic Item".into(),
            unit: "pcs".into(),
            sale_rate_paise: "420".into(),
            qty_precision: 0,
            brand: "".into(),
            packing: "".into(),
        })
        .unwrap();
    let request = input(&party.id, &item.id);
    backend.save_draft(request.clone()).unwrap();
    let blocker = rusqlite::Connection::open(&path).unwrap();
    blocker.execute_batch("BEGIN IMMEDIATE").unwrap();
    assert!(backend
        .create_invoice(request.clone())
        .unwrap_err()
        .contains("busy"));
    assert!(backend.bootstrap().unwrap().invoices.is_empty());
    assert!(backend.bootstrap().unwrap().draft.is_some());
    blocker.execute_batch("ROLLBACK").unwrap();
    assert!(backend
        .create_invoice(request)
        .unwrap()
        .invoice_number
        .ends_with("000001"));
    assert_eq!(backend.health().unwrap().integrity, "ok");
}

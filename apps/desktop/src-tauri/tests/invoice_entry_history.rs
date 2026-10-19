//! Read-only entry assistance on disposable synthetic databases only.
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
fn bounded_party_and_item_history_is_exact_deterministic_and_survives_restart() {
    let root = tempfile::tempdir().unwrap();
    let path = root.path().join("synthetic.sqlite3");
    let db = Backend::open(&path).unwrap();
    let (party, item) = masters(&db);
    assert!(db
        .party_invoice_history(&party)
        .unwrap()
        .invoices
        .is_empty());
    assert!(db.item_rate_history(&party, &item).unwrap().is_empty());
    let other = db
        .create_party(PartyInput {
            creation: None,
            city: String::new(),
            name: "Other synthetic Party".into(),
            phone: String::new(),
            address: String::new(),
        })
        .unwrap();
    for day in 1..=8 {
        let mut input = request(&party, &item, &format!("history-{day}"));
        input.invoice_date = format!("2026-10-{day:02}");
        input.lines[0].rate_paise = if day == 8 {
            "123456789012345".into()
        } else {
            "123".into()
        };
        // Repeated occurrences must not be collapsed into a DISTINCT rate list.
        if day == 8 {
            input.lines[0].qty = "0.001".into();
            input.lines.push(input.lines[0].clone());
        }
        db.create_invoice(input).unwrap();
    }
    let mut input = request(&other.id, &item, "other-party-history");
    input.invoice_date = "2026-10-10".into();
    input.lines[0].rate_paise = "999".into();
    db.create_invoice(input).unwrap();
    let mut input = request(&party, &item, "cancelled-history");
    input.invoice_date = "2026-10-11".into();
    input.lines[0].rate_paise = "777".into();
    let cancelled = db.create_invoice(input).unwrap();
    db.cancel_invoice(CancelInvoiceInput {
        invoice_id: cancelled.id.clone(),
        expected_revision: 1,
        idempotency_key: "history-cancel".into(),
        reason: "Synthetic cancellation".into(),
    })
    .unwrap();
    let before = db.bootstrap().unwrap();
    let history = db.party_invoice_history(&party).unwrap();
    assert_eq!(history.invoices.len(), 5);
    assert_eq!(history.invoices[0].id, cancelled.id);
    assert_eq!(history.invoices[0].balance_paise, "0");
    assert_eq!(history.invoices.last().unwrap().invoice_date, "2026-10-05");
    assert_eq!(
        history.latest_eligible_invoice_id.as_deref(),
        Some(history.invoices[1].id.as_str())
    );
    let rates = db.item_rate_history(&party, &item).unwrap();
    assert_eq!(rates.len(), 5);
    assert_eq!(rates[0].rate_paise, "123456789012345");
    assert_eq!(rates[0].position, 1);
    assert_eq!(rates[1].position, 0);
    assert_eq!(rates[4].invoice_date, "2026-10-05");
    assert_eq!(
        db.last_rate(&party, &item).unwrap().as_deref(),
        Some(rates[0].rate_paise.as_str())
    );
    assert!(db
        .item_rate_history(&party, "unknown-item")
        .unwrap()
        .is_empty());
    assert!(db
        .party_invoice_history("unknown-party")
        .unwrap()
        .invoices
        .is_empty());
    assert_eq!(db.bootstrap().unwrap().invoices, before.invoices);
    drop(db);
    let reopened = Backend::open(&path).unwrap();
    assert_eq!(reopened.party_invoice_history(&party).unwrap(), history);
    assert_eq!(reopened.item_rate_history(&party, &item).unwrap(), rates);
}

#[test]
fn history_same_date_boundaries_are_stable_and_latest_active_survives_five_cancellations() {
    let root = tempfile::tempdir().unwrap();
    let path = root.path().join("synthetic-ties.sqlite3");
    let db = Backend::open(&path).unwrap();
    let (party, item) = masters(&db);
    let active = db
        .create_invoice(request(&party, &item, "active-history"))
        .unwrap();
    let mut cancelled_ids = Vec::new();
    for index in 0..6 {
        let mut input = request(&party, &item, &format!("tie-{index}"));
        input.invoice_date = "2026-10-16".into();
        let row = db.create_invoice(input).unwrap();
        db.cancel_invoice(CancelInvoiceInput {
            invoice_id: row.id.clone(),
            expected_revision: 1,
            idempotency_key: format!("cancel-tie-{index}"),
            reason: "Synthetic history fixture".into(),
        })
        .unwrap();
        cancelled_ids.push(row.id);
    }
    // Inspect only the disposable fixture metadata; financial guards stay enabled.
    let connection = rusqlite::Connection::open(&path).unwrap();
    let mut statement = connection
        .prepare("SELECT created_at,id FROM invoices WHERE status='CANCELLED'")
        .unwrap();
    let mut metadata = statement
        .query_map([], |row| {
            Ok((row.get::<_, String>(0)?, row.get::<_, String>(1)?))
        })
        .unwrap()
        .collect::<Result<Vec<_>, _>>()
        .unwrap();
    metadata.sort_by(|left, right| right.cmp(left));
    cancelled_ids = metadata.into_iter().map(|(_, id)| id).collect();
    let history = db.party_invoice_history(&party).unwrap();
    assert_eq!(
        history
            .invoices
            .iter()
            .map(|row| row.id.clone())
            .collect::<Vec<_>>(),
        cancelled_ids[..5]
    );
    assert_eq!(
        history.latest_eligible_invoice_id.as_deref(),
        Some(active.id.as_str())
    );
    assert_eq!(db.item_rate_history(&party, &item).unwrap().len(), 1);
    drop(db);
    assert_eq!(
        Backend::open(&path)
            .unwrap()
            .party_invoice_history(&party)
            .unwrap(),
        history
    );
}

#[test]
fn entry_history_measurement_on_five_hundred_synthetic_invoices() {
    let db = Backend::open(":memory:").unwrap();
    let (party, item) = masters(&db);
    for index in 0..500 {
        db.create_invoice(request(&party, &item, &format!("scale-history-{index}")))
            .unwrap();
    }
    let started = std::time::Instant::now();
    for _ in 0..20 {
        assert_eq!(db.party_invoice_history(&party).unwrap().invoices.len(), 5);
        assert_eq!(db.item_rate_history(&party, &item).unwrap().len(), 5);
    }
    eprintln!("Synthetic 500-invoice history: 20 query pairs in {:?} (in-memory; diagnostic, not a hardware time gate)", started.elapsed());
}

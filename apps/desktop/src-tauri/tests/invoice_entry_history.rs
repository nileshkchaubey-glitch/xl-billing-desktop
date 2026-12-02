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
fn item_sales_trace_pages_saved_occurrences_across_parties_without_writes() {
    let root = tempfile::tempdir().unwrap();
    let path = root.path().join("synthetic-trace.sqlite3");
    let db = Backend::open(&path).unwrap();
    let (party, item) = masters(&db);
    let other = db
        .create_party(PartyInput {
            creation: None,
            city: "".into(),
            name: "नमूना 客户".into(),
            phone: "".into(),
            address: "".into(),
        })
        .unwrap();
    let first = db
        .create_invoice(request(&party, &item, "trace-first"))
        .unwrap();
    let mut input = request(&other.id, &item, "trace-repeated");
    input.invoice_date = "2026-10-16".into();
    input.lines[0].packs = "3".into();
    input.lines[0].qty = "0.125".into();
    input.lines[0].rate_paise = "9007199254740993".into();
    input.lines.push(input.lines[0].clone());
    let latest = db.create_invoice(input).unwrap();
    let mut input = request(&party, &item, "trace-cancelled");
    input.invoice_date = "2026-10-17".into();
    let cancelled = db.create_invoice(input).unwrap();
    db.cancel_invoice(CancelInvoiceInput {
        invoice_id: cancelled.id,
        expected_revision: 1,
        idempotency_key: "trace-cancel".into(),
        reason: "Synthetic cancellation".into(),
    })
    .unwrap();
    let before = db.bootstrap().unwrap();
    let filter = |offset, limit| ItemSalesTraceFilter {
        item_id: item.clone(),
        offset,
        limit,
    };
    let all = db.item_sales_trace(filter(0, 100)).unwrap();
    assert_eq!(all.rows.len(), 3);
    assert!(!all.has_more);
    assert_eq!(all.rows[0].invoice_id, latest.id);
    assert_eq!(all.rows[0].position, 1);
    assert_eq!(all.rows[1].position, 0);
    assert_eq!(all.rows[0].party_name, "नमूना 客户");
    assert_eq!(all.rows[0].quantity, latest.lines[1].final_qty);
    assert_eq!(all.rows[0].unit, latest.lines[1].unit);
    assert_eq!(all.rows[0].rate_paise, "9007199254740993");
    assert_eq!(all.rows[0].amount_paise, latest.lines[1].amount_paise);
    assert_eq!(all.rows[2].invoice_id, first.id);
    let mut paged = Vec::new();
    for offset in 0..3 {
        let page = db.item_sales_trace(filter(offset, 1)).unwrap();
        assert_eq!(page.has_more, offset < 2);
        paged.extend(page.rows);
    }
    assert_eq!(paged, all.rows);
    assert!(db.item_sales_trace(filter(3, 1)).unwrap().rows.is_empty());
    assert_eq!(db.bootstrap().unwrap(), before);
    assert_eq!(db.get_invoice(&latest.id).unwrap(), latest);
    drop(db);
    assert_eq!(
        Backend::open(&path)
            .unwrap()
            .item_sales_trace(filter(0, 100))
            .unwrap(),
        all
    );
}

#[test]
fn item_sales_trace_validates_page_bounds_and_never_matches_names_or_sql_text() {
    let db = Backend::open(":memory:").unwrap();
    let (party, item) = masters(&db);
    db.create_invoice(request(&party, &item, "trace-bounds"))
        .unwrap();
    for (offset, limit) in [(-1, 25), (0, 0), (0, 101), (0, i64::MAX)] {
        assert!(db
            .item_sales_trace(ItemSalesTraceFilter {
                item_id: item.clone(),
                offset,
                limit
            })
            .is_err());
    }
    for id in ["missing", "QA Synthetic kg", "' OR 1=1 --"] {
        assert!(db
            .item_sales_trace(ItemSalesTraceFilter {
                item_id: id.into(),
                offset: 0,
                limit: 25
            })
            .unwrap()
            .rows
            .is_empty());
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
            input.due_date = Some("2026-10-22".into());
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
    let dated = &history.invoices[1];
    assert_eq!(dated.due_date.as_deref(), Some("2026-10-22"));
    assert_eq!(history.invoices[2].due_date, None);
    assert_eq!(
        before.invoices.iter().find(|row| row.id == dated.id),
        Some(dated)
    );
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
    assert_eq!(reopened.bootstrap().unwrap().invoices, before.invoices);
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

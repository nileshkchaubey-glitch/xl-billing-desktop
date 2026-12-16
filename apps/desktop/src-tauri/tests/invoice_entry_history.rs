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
fn item_sales_trace_pages_saved_occurrences_across_parties_without_writes() {
    let root = tempfile::tempdir().unwrap();
    let path = root.path().join("synthetic-trace.sqlite3");
    let db = Backend::open(&path).unwrap();
    let (party, item) = masters(&db);
    let other = db
        .create_party(PartyInput {
            party_type: Default::default(),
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
        item_id: Some(item.clone()),
        search: None,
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
                item_id: Some(item.clone()),
                search: None,
                offset,
                limit
            })
            .is_err());
    }
    for id in ["missing", "QA Synthetic kg", "' OR 1=1 --"] {
        assert!(db
            .item_sales_trace(ItemSalesTraceFilter {
                item_id: Some(id.into()),
                search: None,
                offset: 0,
                limit: 25
            })
            .unwrap()
            .rows
            .is_empty());
    }
}

#[test]
fn trace_search_combines_master_names_and_dates_with_exact_stable_rate_sort() {
    let db = Backend::open(":memory:").unwrap();
    let (party, item) = masters(&db);
    let other_item = db
        .create_item(ItemInput {
            name: "Synthetic Cable".into(),
            unit: "pcs".into(),
            sale_rate_paise: "100".into(),
            qty_precision: 0,
            brand: "".into(),
            packing: "".into(),
        })
        .unwrap();
    let other_party = db
        .create_party(PartyInput {
            party_type: Default::default(),
            creation: None,
            city: "".into(),
            name: "Other Buyer".into(),
            phone: "".into(),
            address: "".into(),
        })
        .unwrap();
    let mut input = request(&party, &item, "search-rates");
    input.lines[0].qty = "1".into();
    input.lines[0].rate_paise = "9007199254740993".into();
    let mut higher = input.lines[0].clone();
    higher.rate_paise = "9007199254740994".into();
    input.lines = vec![higher, input.lines[0].clone(), input.lines[0].clone()];
    let repeated = db.create_invoice(input).unwrap();
    let other_item_invoice = db
        .create_invoice(request(&party, &other_item.id, "search-cable"))
        .unwrap();
    let other_party_invoice = db
        .create_invoice(request(&other_party.id, &item, "search-other"))
        .unwrap();
    let mut outside = request(&party, &item, "search-outside-period");
    outside.invoice_date = "2026-10-16".into();
    db.create_invoice(outside).unwrap();

    db.update_party(PartyUpdateInput {
        party_type: None,
        party_id: party,
        name: "Renamed Élite Buyer".into(),
        phone: "".into(),
        address: "".into(),
        city: "".into(),
    })
    .unwrap();
    db.update_item(ItemUpdateInput {
        item_id: item,
        name: "Revised नमूना Component".into(),
        brand: "New brand".into(),
        packing: "".into(),
        sale_rate_paise: "900".into(),
    })
    .unwrap();

    let query = ItemSalesTraceSearch {
        item_name: Some("नमूना   comp".into()),
        party_name: Some("ÉLITE renamed".into()),
        from_date: Some("2026-10-15".into()),
        to_date: Some("2026-10-15".into()),
        sort: Some(ItemSalesTraceSort::Rate),
        descending: Some(false),
    };
    let search = |query, offset, limit| {
        db.item_sales_trace(ItemSalesTraceFilter {
            search: Some(query),
            offset,
            limit,
            ..Default::default()
        })
    };
    let before = db.bootstrap().unwrap();
    let first = search(query.clone(), 0, 2).unwrap();
    let next = search(query.clone(), 2, 2).unwrap();
    assert!(first.has_more);
    assert!(!next.has_more);
    assert_eq!(
        first
            .rows
            .iter()
            .map(|row| row.position)
            .collect::<Vec<_>>(),
        [2, 1]
    );
    assert!(first.rows.iter().all(|row| row.invoice_id == repeated.id
        && row.item_name == "QA Synthetic kg"
        && row.party_name == "QA Party — Synthetic"
        && row.rate_paise == "9007199254740993"));
    assert_eq!(next.rows[0].rate_paise, "9007199254740994");
    let descending = search(
        ItemSalesTraceSearch {
            descending: Some(true),
            ..query.clone()
        },
        0,
        10,
    )
    .unwrap();
    assert_eq!(descending.rows[0], next.rows[0]);

    for (only_name, expected) in [
        (
            ItemSalesTraceSearch {
                item_name: query.item_name.clone(),
                ..Default::default()
            },
            other_party_invoice.id,
        ),
        (
            ItemSalesTraceSearch {
                party_name: query.party_name.clone(),
                ..Default::default()
            },
            other_item_invoice.id,
        ),
    ] {
        let page = search(only_name, 0, 25).unwrap();
        assert_eq!(page.rows.len(), 5);
        assert!(page.rows.iter().any(|row| row.invoice_id == expected));
    }
    for order in [ItemSalesTraceSort::Item, ItemSalesTraceSort::Party] {
        let page = search(
            ItemSalesTraceSearch {
                item_name: None,
                party_name: None,
                sort: Some(order),
                ..query.clone()
            },
            0,
            25,
        )
        .unwrap();
        let names: Vec<_> = page
            .rows
            .iter()
            .map(|row| {
                if order == ItemSalesTraceSort::Item {
                    row.item_name.as_str()
                } else {
                    row.party_name.as_str()
                }
            })
            .collect();
        assert_eq!(names.len(), 5);
        assert!(names.windows(2).all(|pair| pair[0] <= pair[1]));
    }
    assert!(search(
        ItemSalesTraceSearch {
            party_name: Some("%'_".into()),
            ..query.clone()
        },
        0,
        25
    )
    .unwrap()
    .rows
    .is_empty());
    assert!(search(
        ItemSalesTraceSearch {
            from_date: Some("2026-02-30".into()),
            ..query.clone()
        },
        0,
        1
    )
    .is_err());
    assert!(search(
        ItemSalesTraceSearch {
            from_date: Some("2026-10-16".into()),
            ..query
        },
        0,
        1
    )
    .is_err());
    assert_eq!(db.bootstrap().unwrap(), before);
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
            party_type: Default::default(),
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
    let filter = ItemSalesTraceFilter {
        search: Some(ItemSalesTraceSearch {
            item_name: Some("synthetic kg".into()),
            party_name: Some("qa party".into()),
            sort: Some(ItemSalesTraceSort::Rate),
            ..Default::default()
        }),
        offset: 475,
        limit: 25,
        ..Default::default()
    };
    let started = std::time::Instant::now();
    let first_read = db.item_sales_trace(filter.clone()).unwrap();
    assert_eq!(first_read.rows.len(), 25);
    assert!(!first_read.has_more);
    for _ in 0..19 {
        assert_eq!(db.item_sales_trace(filter.clone()).unwrap(), first_read);
    }
    eprintln!(
        "Synthetic 500-invoice trace: 20 combined-name, exact-rate page reads in {:?} (in-memory)",
        started.elapsed()
    );
}

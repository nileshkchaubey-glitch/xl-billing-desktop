//! S01 regression: only disposable SQLite data, never owner profiles.
use xl_billing_core::*;

fn setup() -> (tempfile::TempDir, Backend, Party, Item, Item) {
    let tmp = tempfile::tempdir().unwrap();
    let db = Backend::open(tmp.path().join("synthetic-s01.sqlite")).unwrap();
    db.save_business(BusinessInput {
        name: "Synthetic Business".into(),
        address: String::new(),
        phone: String::new(),
    })
    .unwrap();
    let party = db
        .create_party(PartyInput {
            name: "Synthetic café".into(),
            phone: String::new(),
            address: String::new(),
            city: "Surat".into(),
            creation: None,
        })
        .unwrap();
    let box_item = db
        .create_item(ItemInput {
            name: "Old saved box name".into(),
            brand: "B".into(),
            packing: "12".into(),
            unit: "pcs".into(),
            qty_precision: 3,
            sale_rate_paise: "100".into(),
        })
        .unwrap();
    let spoon = db
        .create_item(ItemInput {
            name: "Spoon".into(),
            brand: "".into(),
            packing: "".into(),
            unit: "pcs".into(),
            qty_precision: 0,
            sale_rate_paise: "200".into(),
        })
        .unwrap();
    (tmp, db, party, box_item, spoon)
}
fn invoice(
    db: &Backend,
    party: &Party,
    item: &Item,
    n: usize,
    date: &str,
    qty: &str,
    rate: &str,
) -> Invoice {
    db.create_invoice(InvoiceInput {
        idempotency_key: format!("synthetic-s01-{n}"),
        party_id: party.id.clone(),
        invoice_date: date.into(),
        due_date: None,
        notes: String::new(),
        lines: vec![LineInput {
            item_id: item.id.clone(),
            packs: String::new(),
            qty: qty.into(),
            rate_paise: rate.into(),
        }],
        discount: DiscountInput {
            kind: "AMOUNT".into(),
            value: "0".into(),
        },
        received_paise: "0".into(),
        payment_method: "Cash".into(),
        editor_state: None,
    })
    .unwrap()
}
#[test]
fn all_180_synthetic_issued_invoices_are_ranked_not_only_first_150() {
    let (_tmp, db, party, box_item, _) = setup();
    for n in 0..180 {
        invoice(&db, &party, &box_item, n, "2026-10-20", "1", "100");
    }
    assert_eq!(db.bootstrap().unwrap().invoices.len(), 180);
    let out = db.top_selling_items("2026-10-23".into()).unwrap();
    assert_eq!(out.items.len(), 1);
    assert_eq!(out.items[0].id, box_item.id);
    assert_eq!(out.items[0].qty7, "180000000");
    assert_eq!(out.items[0].qty30, "180000000");
    assert_eq!(out.items[0].amount7, "18000");
    assert_eq!(out.items[0].amount30, "18000");
    assert_eq!(out.excluded_unresolved_lines, 0);
}
#[test]
fn cancellation_boundaries_master_renames_and_exact_fractional_qty() {
    let (_tmp, db, party, item, spoon) = setup();
    invoice(&db, &party, &item, 1, "2026-09-24", "1.125", "100"); // day 30 inclusive
    let active = invoice(&db, &party, &item, 2, "2026-10-23", "1.125", "100");
    let cancelled = invoice(&db, &party, &item, 3, "2026-10-22", "1", "100");
    invoice(&db, &party, &spoon, 4, "2026-10-01", "1", "300"); // sorted after box by qty
    invoice(&db, &party, &item, 5, "2026-09-22", "1", "100"); // older than 30 days
    invoice(&db, &party, &item, 6, "2026-10-24", "1", "100"); // later than as-of
    db.cancel_invoice(CancelInvoiceInput {
        invoice_id: cancelled.id,
        expected_revision: 1,
        idempotency_key: "s01-cancel".into(),
        reason: "Synthetic cancel".into(),
    })
    .unwrap();
    db.update_item(ItemUpdateInput {
        item_id: item.id.clone(),
        name: "New master label".into(),
        brand: item.brand.clone(),
        packing: item.packing.clone(),
        sale_rate_paise: "900".into(),
    })
    .unwrap();
    let out = db.top_selling_items("2026-10-23".into()).unwrap();
    assert_eq!(out.items.len(), 2);
    assert_eq!(out.items[0].id, item.id);
    assert_eq!(out.items[0].name, "Old saved box name");
    assert_eq!(out.items[0].qty7, "1125000");
    assert_eq!(out.items[0].qty30, "2250000");
    assert_eq!(out.items[0].amount7, active.lines[0].amount_paise);
    assert_eq!(
        out.items[0].amount30,
        (active.lines[0].amount_paise.parse::<i64>().unwrap() * 2).to_string()
    );
    assert_eq!(out.items[1].id, spoon.id);
    assert_eq!(out.items[1].qty7, "0");
    assert_eq!(out.items[1].qty30, "1000000");
}
#[test]
fn rejects_invalid_calendar_dates_without_writing_or_falling_back() {
    let (_tmp, db, _, _, _) = setup();
    assert!(db.top_selling_items("2026-02-30".into()).is_err());
    assert!(db.top_selling_items("bad".into()).is_err());
    assert!(db
        .top_selling_items("2026-10-23".into())
        .unwrap()
        .items
        .is_empty());
}

#[test]
fn imported_source_ids_map_to_verified_local_items_and_unresolved_lines_are_disclosed() {
    use rusqlite::{params, Connection};
    use sha2::{Digest, Sha256};
    let (tmp, db, party, item, _) = setup();
    let one = invoice(&db, &party, &item, 1, "2026-10-20", "2", "100");
    let two = invoice(&db, &party, &item, 2, "2026-10-20", "5", "100");
    let business_id = db.bootstrap().unwrap().business.unwrap().id;
    let path = tmp.path().join("synthetic-s01.sqlite");
    let c = Connection::open(path).unwrap();
    c.execute(
        "INSERT INTO import_batches(id,business_id,source_sha256,source_created_at,cutoff_date,synthetic_only,summary_json,created_at)
         VALUES('synthetic-batch',?1,?2,'2026-10-20','2026-10-20',1,'{}','2026-10-20')",
        params![business_id,"b".repeat(64)],
    ).unwrap();
    c.execute(
        "INSERT INTO legacy_source_links(batch_id,collection,source_id,target_id)
         VALUES('synthetic-batch','items','old-item-identity',?1)",
        [&item.id],
    )
    .unwrap();
    for (original, source, unresolved) in [
        (one.clone(), "old-invoice-1", vec![]),
        (two.clone(), "old-invoice-2", vec![1usize]),
    ] {
        let mut snap = original;
        snap.lines[0].item_id = "old-item-identity".into();
        snap.imported = Some(ImportedInvoiceInfo {
            source_id: source.into(),
            batch_id: "synthetic-batch".into(),
            source_version: "synthetic/v1".into(),
            source_state: "active".into(),
            source_balance_paise: snap.balance_paise.clone(),
            source_paid_paise: "0".into(),
            tax_paise: "0".into(),
            settlement_discount_paise: "0".into(),
            payment_terms: String::new(),
            dispatch_status: String::new(),
            unresolved_item_lines: unresolved,
        });
        let json = serde_json::to_string(&snap).unwrap();
        let sha = format!("{:x}", Sha256::digest(json.as_bytes()));
        c.execute(
            "INSERT INTO imported_invoice_snapshots(invoice_id,batch_id,source_collection,source_id,source_version,source_state,state_date,snapshot_json,snapshot_sha256)
             VALUES(?1,'synthetic-batch','invoices',?2,'synthetic/v1','active',NULL,?3,?4)",
            params![snap.id,source,json,sha],
        ).unwrap();
    }
    drop(c);
    let ranked = db.top_selling_items("2026-10-23".into()).unwrap();
    assert_eq!(ranked.items.len(), 1);
    assert_eq!(ranked.items[0].id, item.id);
    assert_eq!(ranked.items[0].qty7, "2000000"); // first imported line; second unresolved excluded
    assert_eq!(ranked.items[0].amount7, "200");
    assert_eq!(ranked.excluded_unresolved_lines, 1);
    let summary = db.party_item_sales(analytics_filter()).unwrap();
    assert_eq!(summary.excluded_unresolved_lines_in_window, 1);
    let signals = db
        .reorder_opportunities(xl_billing_core::application::reorder::ReorderFilter {
            through: "2026-10-23".into(),
            history_days: 30,
            party_id: None,
            offset: 0,
            limit: 200,
            expected_dataset_token: None,
            follow_up_only: false,
        })
        .unwrap();
    assert_eq!(signals.excluded_unresolved_lines, 1);
    assert!(!signals.rows.is_empty());
    assert!(signals
        .rows
        .iter()
        .all(|r| r.status == "HISTORY_ONLY" && r.estimated_next_date.is_none()));
    assert_eq!(summary.total_rows, 1);
    assert_eq!(summary.rows[0].party_id, party.id);
    assert_eq!(summary.rows[0].item_id, item.id);
    assert_eq!(summary.rows[0].quantity_micro_units, "2000000");
    assert_eq!(summary.rows[0].line_value_paise, "200");
    let mut f = analytics_filter();
    f.expected_dataset_token = Some(summary.dataset_token);
    let details = db.party_item_sales_details(f).unwrap();
    assert_eq!(details.excluded_unresolved_lines_in_window, 1);
    assert_eq!(details.total_rows, 1);
    assert!(details.rows[0].imported);
    assert_eq!(details.rows[0].item_id, item.id);
    assert_eq!(details.rows[0].invoice_id, one.id);
    assert_eq!(details.rows[0].line_value_paise, "200");
    // One affected Party must not block otherwise supported reorder signals
    // belonging to another verified Party identity.
    let other = db
        .create_party(PartyInput {
            name: "Another synthetic Party".into(),
            phone: "".into(),
            address: "".into(),
            city: "Surat".into(),
            creation: None,
        })
        .unwrap();
    for (n, date) in ["2026-10-21", "2026-10-28", "2026-11-04", "2026-11-11"]
        .iter()
        .enumerate()
    {
        invoice(&db, &party, &item, 30 + n, date, "1", "100");
        invoice(&db, &other, &item, 40 + n, date, "1", "100");
    }
    let mut f = xl_billing_core::application::reorder::ReorderFilter {
        through: "2026-11-22".into(),
        history_days: 90,
        party_id: None,
        offset: 0,
        limit: 200,
        expected_dataset_token: None,
        follow_up_only: false,
    };
    let result = db.reorder_opportunities(f.clone()).unwrap();
    assert_eq!(result.excluded_unresolved_lines, 1);
    assert_eq!(result.incomplete_parties, 1);
    assert_eq!(result.unattributed_lines, 0);
    assert_eq!(result.scoped_unresolved_lines, 1);
    assert!(result
        .rows
        .iter()
        .filter(|r| r.party_id == party.id)
        .all(|r| r.status == "HISTORY_ONLY"));
    assert_eq!(
        result
            .rows
            .iter()
            .filter(|r| r.party_id == other.id && r.status == "LATE")
            .count(),
        2
    );
    f.party_id = Some(other.id.clone());
    let scoped = db.reorder_opportunities(f.clone()).unwrap();
    assert_eq!(scoped.scoped_unresolved_lines, 0);
    assert_eq!(scoped.excluded_unresolved_lines, 1);
    assert_eq!(scoped.follow_up_parties, 1);
    f.party_id = None;
    f.follow_up_only = true;
    let follow = db.reorder_opportunities(f).unwrap();
    assert_eq!(follow.follow_ups.len(), 1);
    assert_eq!(follow.follow_ups[0].party.party_id, other.id);
}

fn analytics_filter() -> xl_billing_core::application::sales_analytics::PartyItemSalesFilter {
    xl_billing_core::application::sales_analytics::PartyItemSalesFilter {
        from_date: "2026-09-24".into(),
        to_date: "2026-10-23".into(),
        party_id: None,
        item_id: None,
        offset: 0,
        limit: 200,
        expected_dataset_token: None,
        export_all: false,
    }
}

#[test]
fn party_item_summary_counts_distinct_dates_and_invoices_without_using_master_rate() {
    let (_tmp, db, party, item, spoon) = setup();
    let a = invoice(&db, &party, &item, 1, "2026-09-24", "1.125", "100");
    let b = invoice(&db, &party, &item, 2, "2026-10-23", "2", "200");
    invoice(&db, &party, &item, 3, "2026-10-23", "1", "300");
    invoice(&db, &party, &spoon, 4, "2026-10-23", "1", "100");
    invoice(&db, &party, &item, 5, "2026-09-23", "1", "100");
    invoice(&db, &party, &item, 6, "2026-10-24", "1", "100");
    let cancelled = invoice(&db, &party, &item, 7, "2026-10-22", "1", "100");
    db.cancel_invoice(CancelInvoiceInput {
        invoice_id: cancelled.id,
        expected_revision: 1,
        idempotency_key: "analytics-cancel".into(),
        reason: "Synthetic cancel".into(),
    })
    .unwrap();
    db.update_item(ItemUpdateInput {
        item_id: item.id.clone(),
        name: "Changed master".into(),
        brand: item.brand.clone(),
        packing: item.packing.clone(),
        sale_rate_paise: "99000".into(),
    })
    .unwrap();
    let mut filter = analytics_filter();
    filter.party_id = Some(party.id.clone());
    filter.limit = 1;
    let page = db.party_item_sales(filter.clone()).unwrap();
    assert_eq!(page.total_rows, 2);
    assert_eq!(page.rows.len(), 1);
    let row = &page.rows[0];
    assert_eq!(row.item_id, item.id);
    assert_eq!(row.item_name, "Old saved box name");
    assert_eq!(row.quantity_micro_units, "4125000");
    let expected = a.lines[0].amount_paise.parse::<i64>().unwrap()
        + b.lines[0].amount_paise.parse::<i64>().unwrap()
        + 300;
    assert_eq!(row.line_value_paise, expected.to_string());
    assert_eq!(row.invoice_count, 3);
    assert_eq!(row.purchase_day_count, 2);
    assert_eq!(row.first_purchase_date, "2026-09-24");
    assert_eq!(row.last_purchase_date, "2026-10-23");
    assert!(!row.last_purchase_invoice_number.is_empty());
    assert_eq!(row.party_id, party.id);
    filter.offset = 1;
    filter.expected_dataset_token = Some(page.dataset_token.clone());
    let second = db.party_item_sales(filter.clone()).unwrap();
    assert_eq!(second.dataset_token, page.dataset_token);
    assert_eq!(second.rows[0].item_id, spoon.id);
    invoice(&db, &party, &spoon, 8, "2026-10-23", "1", "100");
    assert!(db.party_item_sales(filter).unwrap_err().contains("changed"));
}

#[test]
fn analytics_scope_is_exact_and_invalid_ranges_fail_closed() {
    let (_tmp, db, party, item, spoon) = setup();
    let other = db
        .create_party(PartyInput {
            name: "Second synthetic party".into(),
            phone: String::new(),
            address: String::new(),
            city: "Surat".into(),
            creation: None,
        })
        .unwrap();
    invoice(&db, &party, &item, 1, "2026-10-20", "2", "100");
    invoice(&db, &other, &item, 2, "2026-10-20", "3", "100");
    invoice(&db, &party, &spoon, 3, "2026-10-20", "4", "100");
    let mut filter = analytics_filter();
    filter.item_id = Some(item.id);
    let both = db.party_item_sales(filter.clone()).unwrap();
    assert_eq!(both.total_rows, 2);
    assert_eq!(both.rows[0].party_id, other.id);
    filter.party_id = Some(party.id);
    let only = db.party_item_sales(filter.clone()).unwrap();
    assert_eq!(only.total_rows, 1);
    assert_eq!(only.rows[0].quantity_micro_units, "2000000");
    filter.party_id = Some("not-present".into());
    assert!(db.party_item_sales(filter.clone()).unwrap().rows.is_empty());
    filter.limit = 201;
    assert!(db.party_item_sales(filter.clone()).is_err());
    filter.limit = 200;
    filter.from_date = "2025-01-01".into();
    assert!(db.party_item_sales(filter.clone()).is_err());
    filter.from_date = "2026-02-30".into();
    assert!(db.party_item_sales(filter).is_err());
}

#[test]
fn detail_and_summary_share_snapshot_and_export_exact_saved_values() {
    let (_tmp, db, party, item, spoon) = setup();
    let a = invoice(&db, &party, &item, 1, "2026-10-19", "1.125", "100");
    let b = invoice(&db, &party, &item, 2, "2026-10-20", "2", "250");
    invoice(&db, &party, &spoon, 3, "2026-10-20", "1", "300");
    let mut f = analytics_filter();
    f.party_id = Some(party.id.clone());
    f.item_id = Some(item.id.clone());
    f.limit = 1;
    let summary = db.party_item_sales(f.clone()).unwrap();
    f.expected_dataset_token = Some(summary.dataset_token.clone());
    let detail = db.party_item_sales_details(f.clone()).unwrap();
    assert_eq!(detail.dataset_token, summary.dataset_token);
    assert_eq!(detail.total_rows, 2);
    assert_eq!(detail.rows[0].invoice_id, b.id);
    assert_eq!(detail.rows[0].rate_paise, "250");
    assert_eq!(detail.rows[0].quantity_micro_units, "2000000");
    f.offset = 1;
    let next = db.party_item_sales_details(f.clone()).unwrap();
    assert_eq!(next.rows[0].invoice_id, a.id);
    assert_eq!(next.rows[0].quantity_micro_units, "1125000");
    f.export_all = true;
    assert!(db.party_item_sales_details(f.clone()).is_err());
    f.offset = 0;
    let export = db.party_item_sales_details(f.clone()).unwrap();
    assert_eq!(export.rows.len(), 2);
    assert_eq!(
        export
            .rows
            .iter()
            .map(|r| r.line_value_paise.parse::<i64>().unwrap())
            .sum::<i64>()
            .to_string(),
        summary.rows[0].line_value_paise
    );
    let all = db.party_item_sales(f.clone()).unwrap();
    assert_eq!(all.rows, summary.rows);
    f.expected_dataset_token = None;
    assert!(db.party_item_sales_details(f.clone()).is_err());
    f.expected_dataset_token = Some(summary.dataset_token);
    invoice(&db, &party, &item, 4, "2026-10-21", "1", "100");
    assert!(db
        .party_item_sales_details(f.clone())
        .unwrap_err()
        .contains("changed"));
    assert!(db.party_item_sales(f).unwrap_err().contains("changed"));
}

#[test]
fn period_sales_reconciles_net_invoices_across_calendar_buckets() {
    use xl_billing_core::application::period_sales::PeriodSalesFilter;
    let (_tmp, db, party, item, _) = setup();
    let discounted = db
        .create_invoice(InvoiceInput {
            idempotency_key: "period-net-discount".into(),
            party_id: party.id.clone(),
            invoice_date: "2025-12-31".into(),
            due_date: None,
            notes: String::new(),
            lines: vec![LineInput {
                item_id: item.id.clone(),
                packs: String::new(),
                qty: "2".into(),
                rate_paise: "100".into(),
            }],
            discount: DiscountInput {
                kind: "AMOUNT".into(),
                value: "25".into(),
            },
            received_paise: "0".into(),
            payment_method: "Cash".into(),
            editor_state: None,
        })
        .unwrap();
    assert_eq!(discounted.total_paise, "175");
    invoice(&db, &party, &item, 1, "2026-01-02", "3", "100");
    let cancelled = invoice(&db, &party, &item, 2, "2026-01-02", "1", "100");
    db.cancel_invoice(CancelInvoiceInput {
        invoice_id: cancelled.id,
        expected_revision: 1,
        idempotency_key: "period-cancel".into(),
        reason: "Synthetic cancellation".into(),
    })
    .unwrap();
    let mut f = PeriodSalesFilter {
        party_id: Some(party.id.clone()),
        from_date: "2025-12-30".into(),
        to_date: "2026-01-02".into(),
        as_of_date: "2030-01-01".into(),
        group_by: "DAY".into(),
    };
    let day = db.period_sales(f.clone()).unwrap();
    assert_eq!(day.rows.len(), 4);
    assert_eq!(
        day.rows
            .iter()
            .map(|r| r.net_sales_paise.as_str())
            .collect::<Vec<_>>(),
        vec!["0", "175", "0", "300"]
    );
    assert_eq!(day.net_sales_paise, "475");
    assert_eq!(day.invoice_count, 2);
    assert!(day.rows.iter().all(|r| !r.partial));
    assert_eq!(
        day.dataset_token,
        db.period_sales(f.clone()).unwrap().dataset_token
    );
    for grouping in ["MONTH", "YEAR"] {
        f.group_by = grouping.into();
        let result = db.period_sales(f.clone()).unwrap();
        assert_eq!(result.rows.len(), 2);
        assert_eq!(result.net_sales_paise, day.net_sales_paise);
        assert_eq!(result.invoice_count, day.invoice_count);
        assert!(result.rows.iter().all(|r| r.partial));
        assert_ne!(result.dataset_token, day.dataset_token);
    }
    f.party_id = Some("unmatched-party".into());
    assert_eq!(db.period_sales(f.clone()).unwrap().net_sales_paise, "0");
    f.group_by = "INVALID".into();
    assert!(db.period_sales(f.clone()).is_err());
    f.group_by = "YEAR".into();
    f.as_of_date = "2025-12-31".into();
    assert!(db.period_sales(f).is_err());
}

#[test]
fn reorder_deduplicates_days_and_separates_party_and_item_cadence() {
    use xl_billing_core::application::reorder::ReorderFilter;
    let (_tmp, db, party, item, spoon) = setup();
    for (n, date) in [
        "2026-10-01",
        "2026-10-08",
        "2026-10-15",
        "2026-10-22",
        "2026-10-22",
    ]
    .iter()
    .enumerate()
    {
        invoice(&db, &party, &item, n, date, "1", "100");
    }
    invoice(&db, &party, &spoon, 5, "2026-10-29", "1", "200");
    invoice(&db, &party, &item, 6, "2026-11-05", "1", "100"); // outside reference date
    let cancelled = invoice(&db, &party, &item, 7, "2026-10-30", "1", "100");
    db.cancel_invoice(CancelInvoiceInput {
        invoice_id: cancelled.id,
        expected_revision: 1,
        idempotency_key: "reorder-cancel".into(),
        reason: "Synthetic cancellation".into(),
    })
    .unwrap();
    let mut f = ReorderFilter {
        through: "2026-11-02".into(),
        history_days: 365,
        party_id: Some(party.id.clone()),
        offset: 0,
        limit: 200,
        expected_dataset_token: None,
        follow_up_only: false,
    };
    let result = db.reorder_opportunities(f.clone()).unwrap();
    assert_eq!(result.total_rows, 3);
    assert_eq!(result.late_items, 1);
    assert_eq!(result.late_parties, 0);
    let row = &result.rows[0];
    assert_eq!(row.item_id.as_deref(), Some(item.id.as_str()));
    assert_eq!(row.purchase_days, 4);
    assert_eq!(row.invoice_count, 5);
    assert_eq!(row.median_gap_days, Some(7));
    assert_eq!(row.days_since, 11);
    assert_eq!(row.days_late, Some(4));
    assert!(row.party_bought_since_item);
    assert_eq!(
        result
            .rows
            .iter()
            .find(|r| r.item_id.is_none())
            .unwrap()
            .status,
        "NOT_DUE"
    );
    assert_eq!(
        result
            .rows
            .iter()
            .find(|r| r.item_id.as_deref() == Some(spoon.id.as_str()))
            .unwrap()
            .status,
        "HISTORY_ONLY"
    );
    f.limit = 1;
    f.offset = 1;
    f.expected_dataset_token = Some(result.dataset_token);
    assert_eq!(db.reorder_opportunities(f.clone()).unwrap().rows.len(), 1);
    invoice(&db, &party, &item, 8, "2026-11-01", "1", "100");
    assert!(db.reorder_opportunities(f).unwrap_err().contains("changed"));
}

#[test]
fn reorder_withholds_irregular_signals_and_rounds_even_median() {
    use xl_billing_core::application::reorder::ReorderFilter;
    let (_tmp, db, party, item, spoon) = setup();
    for (n, date) in ["2026-09-01", "2026-09-02", "2026-09-10", "2026-10-01"]
        .iter()
        .enumerate()
    {
        invoice(&db, &party, &item, n, date, "1", "100");
    }
    for (n, date) in [
        "2026-10-01",
        "2026-10-07",
        "2026-10-14",
        "2026-10-22",
        "2026-10-30",
    ]
    .iter()
    .enumerate()
    {
        invoice(&db, &party, &spoon, 10 + n, date, "1", "100");
    }
    let mut f = ReorderFilter {
        through: "2026-11-05".into(),
        history_days: 365,
        party_id: None,
        offset: 0,
        limit: 200,
        expected_dataset_token: None,
        follow_up_only: false,
    };
    let result = db.reorder_opportunities(f.clone()).unwrap();
    let irregular = result
        .rows
        .iter()
        .find(|r| r.item_id.as_deref() == Some(item.id.as_str()))
        .unwrap();
    assert_eq!(irregular.status, "HISTORY_ONLY");
    assert_eq!(irregular.estimated_next_date, None);
    let regular = result
        .rows
        .iter()
        .find(|r| r.item_id.as_deref() == Some(spoon.id.as_str()))
        .unwrap();
    assert_eq!(regular.median_gap_days, Some(8));
    assert_eq!(regular.status, "DUE_SOON");
    f.history_days = 366;
    assert!(db.reorder_opportunities(f).is_err());
}

#[test]
fn follow_up_groups_full_dataset_before_paging_and_limits_previews() {
    use xl_billing_core::application::reorder::ReorderFilter;
    let (_tmp, db, party, item, spoon) = setup();
    let other = db
        .create_party(PartyInput {
            name: "Another synthetic Party".into(),
            phone: "".into(),
            address: "".into(),
            city: "Surat".into(),
            creation: None,
        })
        .unwrap();
    let extra: Vec<_> = (0..2)
        .map(|n| {
            db.create_item(ItemInput {
                name: format!("Synthetic extra {n}"),
                brand: "".into(),
                packing: "".into(),
                unit: "pcs".into(),
                qty_precision: 0,
                sale_rate_paise: "100".into(),
            })
            .unwrap()
        })
        .collect();
    for (n, date) in ["2026-10-01", "2026-10-08", "2026-10-15", "2026-10-22"]
        .iter()
        .enumerate()
    {
        for (j, product) in [&item, &spoon, &extra[0], &extra[1]]
            .into_iter()
            .enumerate()
        {
            invoice(&db, &party, product, n * 10 + j, date, "1", "100");
        }
    }
    for (n, date) in ["2026-10-04", "2026-10-11", "2026-10-18", "2026-10-25"]
        .iter()
        .enumerate()
    {
        invoice(&db, &other, &item, 100 + n, date, "1", "100");
    }
    let mut f = ReorderFilter {
        through: "2026-11-04".into(),
        history_days: 90,
        party_id: None,
        offset: 0,
        limit: 1,
        expected_dataset_token: None,
        follow_up_only: true,
    };
    let first = db.reorder_opportunities(f.clone()).unwrap();
    assert_eq!(first.total_rows, 2);
    assert_eq!(first.follow_up_parties, 2);
    assert!(first.rows.is_empty());
    let g = &first.follow_ups[0];
    assert_eq!(g.party.party_id, party.id);
    assert_eq!(g.party.invoice_count, 16);
    assert_eq!(g.overdue_items, 4);
    assert_eq!(g.preview_items.len(), 3);
    assert_eq!(g.max_days_late, 6);
    f.offset = 1;
    f.expected_dataset_token = Some(first.dataset_token.clone());
    let second = db.reorder_opportunities(f.clone()).unwrap();
    assert_eq!(second.follow_ups[0].party.party_id, other.id);
    assert_eq!(second.dataset_token, first.dataset_token);
    f.follow_up_only = false;
    assert!(db
        .reorder_opportunities(f.clone())
        .unwrap_err()
        .contains("changed"));
    f.follow_up_only = true;
    invoice(&db, &party, &item, 200, "2026-11-01", "1", "100");
    assert!(db.reorder_opportunities(f).unwrap_err().contains("changed"));
}

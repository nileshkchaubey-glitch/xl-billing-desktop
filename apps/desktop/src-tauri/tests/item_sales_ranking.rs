//! S01 regression: only disposable SQLite data, never owner profiles.
use xl_billing_core::application::demand_trends::DemandTrendsFilter;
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
            party_type: Default::default(),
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
    basket_invoice(db, party, n, date, &[(item, qty, rate)])
}

fn basket_invoice(
    db: &Backend,
    party: &Party,
    n: usize,
    date: &str,
    items: &[(&Item, &str, &str)],
) -> Invoice {
    db.create_invoice(InvoiceInput {
        idempotency_key: format!("synthetic-s01-{n}"),
        party_id: party.id.clone(),
        invoice_date: date.into(),
        due_date: None,
        notes: String::new(),
        lines: items
            .iter()
            .map(|(item, qty, rate)| LineInput {
                item_id: item.id.clone(),
                packs: String::new(),
                qty: (*qty).into(),
                rate_paise: (*rate).into(),
            })
            .collect(),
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
    let deleted = invoice(&db, &party, &item, 99, "2026-10-22", "8", "100");
    for (original, source, state, unresolved) in [
        (one.clone(), "old-invoice-1", "active", vec![]),
        (two.clone(), "old-invoice-2", "active", vec![1usize]),
        (deleted, "old-invoice-3", "deleted", vec![]),
    ] {
        let mut snap = original;
        snap.lines[0].item_id = "old-item-identity".into();
        snap.imported = Some(ImportedInvoiceInfo {
            source_id: source.into(),
            batch_id: "synthetic-batch".into(),
            source_version: "synthetic/v1".into(),
            source_state: state.into(),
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
             VALUES(?1,'synthetic-batch','invoices',?2,'synthetic/v1',?3,NULL,?4,?5)",
            params![snap.id,source,state,json,sha],
        ).unwrap();
    }
    drop(c);
    let customers = customer_report(&db, customer_filter("2026-10-23"));
    assert_eq!(customers["importCutoff"], "2026-10-20");
    assert_eq!(customers["comparisonMayBeIncomplete"], true);
    assert_eq!(
        customers["rows"][0]["current"],
        serde_json::json!({
            "netPaise": "700", "invoiceCount": 2, "purchaseDays": 1
        })
    );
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
            party_type: Default::default(),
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

fn customer_filter(
    through: &str,
) -> xl_billing_core::application::customer_value::CustomerValueFilter {
    xl_billing_core::application::customer_value::CustomerValueFilter {
        through: through.into(),
        period_days: 30,
        party_id: None,
        signal: None,
        offset: 0,
        limit: 50,
        expected_dataset_token: None,
    }
}

fn customer_report(
    db: &Backend,
    filter: xl_billing_core::application::customer_value::CustomerValueFilter,
) -> serde_json::Value {
    serde_json::to_value(db.customer_value(filter).unwrap()).unwrap()
}

#[test]
fn customer_value_uses_equal_leap_year_windows_and_exact_net_invoice_paise() {
    use serde_json::json;
    let (_tmp, db, party, item, _) = setup();
    let old = invoice(&db, &party, &item, 1, "2024-01-30", "1", "500");
    invoice(&db, &party, &item, 2, "2024-01-31", "1", "500");
    invoice(&db, &party, &item, 3, "2024-02-29", "1", "500");
    invoice(&db, &party, &item, 4, "2024-03-01", "1", "100");
    let discounted = db
        .create_invoice(InvoiceInput {
            idempotency_key: "customer-net-discount".into(),
            party_id: party.id.clone(),
            invoice_date: "2024-03-30".into(),
            due_date: None,
            notes: String::new(),
            lines: vec![LineInput {
                item_id: item.id.clone(),
                packs: "".into(),
                qty: "3".into(),
                rate_paise: "100".into(),
            }],
            discount: DiscountInput {
                kind: "AMOUNT".into(),
                value: "25".into(),
            },
            received_paise: "50".into(),
            payment_method: "Cash".into(),
            editor_state: None,
        })
        .unwrap();
    let cancelled = invoice(&db, &party, &item, 5, "2024-03-30", "1", "900");
    db.cancel_invoice(CancelInvoiceInput {
        invoice_id: cancelled.id,
        expected_revision: 1,
        idempotency_key: "customer-cancel".into(),
        reason: "Synthetic cancel".into(),
    })
    .unwrap();
    let deleted = invoice(&db, &party, &item, 6, "2024-03-30", "1", "700");
    db.move_invoice_to_bin(MoveInvoiceToBinInput {
        invoice_id: deleted.id,
        expected_revision: 1,
        idempotency_key: "customer-delete".into(),
        reason: "Synthetic deletion".into(),
    })
    .unwrap();
    invoice(&db, &party, &item, 7, "2024-03-01", "1", "100");
    invoice(&db, &party, &item, 8, "2024-03-31", "1", "900");
    let report = customer_report(&db, customer_filter("2024-03-30"));
    assert_eq!(
        report["current"],
        json!({"fromDate":"2024-03-01","toDate":"2024-03-30"})
    );
    assert_eq!(
        report["prior"],
        json!({"fromDate":"2024-01-31","toDate":"2024-02-29"})
    );
    let row = &report["rows"][0];
    assert_eq!(
        row["current"],
        json!({"netPaise":"475","invoiceCount":3,"purchaseDays":2})
    );
    assert_eq!(
        row["prior"],
        json!({"netPaise":"1000","invoiceCount":2,"purchaseDays":2})
    );
    assert_eq!(row["changePaise"], "-525");
    assert_eq!(row["changePercent"], "-52.50");
    assert_eq!(row["lastInvoiceId"], discounted.id);
    assert_eq!(row["firstObservedDate"], old.invoice_date);
    assert_eq!(row["daysSince"], 0);
    assert_eq!(row["cadenceSupported"], false);
    assert_eq!(row["signals"], json!(["DECLINING"]));
}

#[test]
fn customer_value_ranks_full_scope_and_withholds_unsupported_signals() {
    use serde_json::json;
    use xl_billing_core::application::customer_value::CustomerSignal;
    let (tmp, db, party, item, _) = setup();
    for (n, date) in ["2026-10-10", "2026-10-17", "2026-10-24", "2026-10-31"]
        .iter()
        .enumerate()
    {
        invoice(&db, &party, &item, n, date, "1", "100");
    }
    let mut customers = Vec::new();
    for (n, rate) in ["500", "400", "400", "300", "200", "100"]
        .iter()
        .enumerate()
    {
        let customer = db
            .create_party(PartyInput {
                party_type: Default::default(),
                name: format!("Synthetic customer {n}"),
                phone: "".into(),
                address: "".into(),
                city: "".into(),
                creation: None,
            })
            .unwrap();
        invoice(&db, &customer, &item, 10 + n, "2026-11-20", "1", rate);
        customers.push(customer);
    }
    for (n, date) in ["2026-11-21", "2026-11-22", "2026-11-23"]
        .iter()
        .enumerate()
    {
        invoice(&db, &customers[0], &item, 20 + n, date, "1", "100");
    }
    let through = "2026-12-06";
    let mut first = customer_filter(through);
    first.limit = 1;
    let first = customer_report(&db, first);
    assert_eq!(first["totalRows"], 7);
    assert_eq!(first["highValueThresholdPaise"], "400");
    assert_eq!(
        first["rows"][0]["signals"],
        json!(["HIGH_VALUE", "FREQUENT", "NEW_OBSERVED"])
    );
    assert_eq!(first["rows"][0]["changePercent"], serde_json::Value::Null);

    let token = first["datasetToken"].as_str().unwrap();
    let mut next = customer_filter(through);
    next.offset = 1;
    next.limit = 1;
    assert!(db.customer_value(next).is_err());
    let mut next = customer_filter(through);
    next.offset = 1;
    next.limit = 1;
    next.expected_dataset_token = Some(token.into());
    let second = customer_report(&db, next);
    assert_eq!(second["rows"][0]["current"]["netPaise"], "400");
    let mut high = customer_filter(through);
    high.signal = Some(CustomerSignal::HighValue);
    assert_eq!(customer_report(&db, high)["totalRows"], 3);
    let mut scoped = customer_filter(through);
    scoped.party_id = Some(customers[2].id.clone());
    let scoped = customer_report(&db, scoped);
    assert_eq!(
        scoped["rows"][0]["signals"],
        json!(["HIGH_VALUE", "NEW_OBSERVED"])
    );
    assert_eq!(scoped["rows"][0]["cadenceSupported"], false);

    let mut late = customer_filter(through);
    late.signal = Some(CustomerSignal::Inactive);
    let late = customer_report(&db, late);
    assert_eq!(late["totalRows"], 1);
    assert_eq!(late["rows"][0]["signals"], json!(["DECLINING", "INACTIVE"]));
    assert_eq!(
        late["rows"][0]["gaps"],
        json!({"medianDays":7,"minDays":7,"maxDays":7})
    );
    assert_eq!(late["rows"][0]["daysSince"], 36);

    let c = rusqlite::Connection::open(tmp.path().join("synthetic-s01.sqlite")).unwrap();
    c.execute("INSERT INTO import_batches(id,business_id,source_sha256,source_created_at,cutoff_date,synthetic_only,summary_json,created_at)
        SELECT 'customer-test-batch',id,?1,'2026-11-01','2026-11-01',1,'{}','2026-11-01' FROM businesses", ["a".repeat(64)]).unwrap();
    let mut scoped = customer_filter(through);
    scoped.party_id = Some(party.id);
    let covered = customer_report(&db, scoped);
    assert_eq!(covered["comparisonMayBeIncomplete"], true);
    assert_eq!(covered["rows"][0]["signals"], json!([]));
    assert_eq!(covered["rows"][0]["prior"]["netPaise"], "400");
    let mut stale = customer_filter(through);
    stale.expected_dataset_token = Some(token.into());
    stale.offset = 1;
    assert!(db.customer_value(stale).err().unwrap().contains("changed"));
    assert!(db.customer_value(customer_filter("2026-02-29")).is_err());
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
            party_type: Default::default(),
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
            party_type: Default::default(),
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

fn cross_sell_party(db: &Backend, name: &str) -> Party {
    db.create_party(PartyInput {
        party_type: Default::default(),
        name: name.into(),
        phone: String::new(),
        address: String::new(),
        city: "Surat".into(),
        creation: None,
    })
    .unwrap()
}

fn cross_sell_filter(party: &Party) -> xl_billing_core::application::cross_sell::CrossSellFilter {
    xl_billing_core::application::cross_sell::CrossSellFilter {
        through: "2026-10-23".into(),
        history_days: 4,
        party_id: party.id.clone(),
        offset: 0,
        limit: 1,
        expected_dataset_token: None,
    }
}

#[test]
fn cross_sell_counts_distinct_baskets_and_buyers_and_rejects_stale_pages() {
    let (_tmp, db, target, anchor, suggested) = setup();
    let buyers = [
        cross_sell_party(&db, "Buyer one"),
        cross_sell_party(&db, "Buyer two"),
        cross_sell_party(&db, "Buyer three"),
    ];
    let alternate = db
        .create_item(ItemInput {
            name: "Alternate".into(),
            brand: String::new(),
            packing: String::new(),
            unit: "pack".into(),
            qty_precision: 0,
            sale_rate_paise: "100".into(),
        })
        .unwrap();
    let filter = cross_sell_filter(&target);
    let target_invoice = invoice(&db, &target, &anchor, 1, "2026-10-20", "1", "100");
    let pair = [
        (&anchor, "1", "100"),
        (&suggested, "1", "200"),
        (&alternate, "1", "100"),
    ];
    for n in 0..4 {
        basket_invoice(&db, &buyers[n % 3], 2 + n, "2026-10-21", &pair);
    }
    let duplicate = basket_invoice(
        &db,
        &buyers[0],
        6,
        "2026-10-22",
        &[pair[0], pair[0], pair[1], pair[1], pair[2]],
    );
    let cancelled = basket_invoice(&db, &buyers[0], 7, "2026-10-23", &pair);
    db.cancel_invoice(CancelInvoiceInput {
        invoice_id: cancelled.id,
        expected_revision: 1,
        idempotency_key: "cross-sell-cancel".into(),
        reason: "Synthetic cancel".into(),
    })
    .unwrap();
    // A target purchase before the displayed window does not exclude the item.
    invoice(&db, &target, &suggested, 8, "2026-10-19", "1", "200");
    let first = serde_json::to_value(db.cross_sell(filter.clone()).unwrap()).unwrap();
    assert_eq!(first["totalRows"], 2);
    assert_eq!(first["coverage"]["completeBaskets"], 6);
    let row = &first["rows"][0];
    assert_eq!(row["supportingInvoices"], 5);
    assert_eq!(row["anchorInvoices"], 6);
    assert_eq!(row["buyingParties"], 3);
    assert_eq!(row["targetInvoice"]["id"], target_invoice.id);
    assert_eq!(row["supportingInvoice"]["id"], duplicate.id);
    let mut next = filter.clone();
    next.offset = 1;
    assert!(db.cross_sell(next.clone()).is_err());
    next.expected_dataset_token = Some(first["datasetToken"].as_str().unwrap().into());
    let second = serde_json::to_value(db.cross_sell(next.clone()).unwrap()).unwrap();
    assert!(row["suggestedItemId"].as_str() < second["rows"][0]["suggestedItemId"].as_str());
    let mut other_scope = next.clone();
    other_scope.party_id = buyers[0].id.clone();
    assert!(db.cross_sell(other_scope).is_err());

    invoice(&db, &target, &suggested, 9, "2026-10-23", "1", "200");
    assert!(db.cross_sell(next).err().unwrap().contains("changed"));
    // The newly purchased item can become an anchor but cannot be suggested.
    invoice(&db, &buyers[0], &anchor, 10, "2026-10-23", "1", "100");
    let after = serde_json::to_value(
        db.cross_sell(xl_billing_core::application::cross_sell::CrossSellFilter {
            limit: 2,
            ..filter
        })
        .unwrap(),
    )
    .unwrap();
    assert_eq!(after["totalRows"], 2);
    assert_eq!(after["rows"][0]["suggestedItemId"], alternate.id);
    assert_eq!(after["rows"][1]["suggestedItemId"], alternate.id);
    assert_eq!(after["rows"][0]["anchorItemId"], suggested.id);
    assert_eq!(after["rows"][0]["anchorInvoices"], 6);
    assert_eq!(after["rows"][1]["anchorItemId"], anchor.id);
    assert_eq!(after["rows"][1]["anchorInvoices"], 7);
}

#[test]
fn cross_sell_withholds_sparse_history_and_enforces_both_thresholds() {
    let (_tmp, db, target, anchor, suggested) = setup();
    let first = cross_sell_party(&db, "First buyer");
    let second = cross_sell_party(&db, "Second buyer");
    let third = cross_sell_party(&db, "Third buyer");
    let fourth = cross_sell_party(&db, "Fourth buyer");
    let filter = cross_sell_filter(&target);
    let pair = [(&anchor, "1", "100"), (&suggested, "1", "200")];
    for n in 0..5 {
        basket_invoice(
            &db,
            if n < 4 { &first } else { &second },
            n,
            "2026-10-21",
            &pair,
        );
    }
    let report = |filter| serde_json::to_value(db.cross_sell(filter).unwrap()).unwrap();
    let sparse = report(filter.clone());
    assert_eq!(sparse["coverage"]["targetBaskets"], 0);
    assert_eq!(sparse["totalRows"], 0);

    invoice(&db, &target, &anchor, 5, "2026-10-21", "1", "100");
    assert_eq!(
        report(filter.clone())["totalRows"],
        0,
        "five invoices from two Parties"
    );

    // Four invoices from three Parties still fall below the invoice threshold.
    let other = db
        .create_item(ItemInput {
            name: "Sparse alternative".into(),
            brand: String::new(),
            packing: String::new(),
            unit: "pcs".into(),
            qty_precision: 0,
            sale_rate_paise: "100".into(),
        })
        .unwrap();
    let sparse_pair = [pair[0], (&other, "1", "100")];
    for (n, buyer) in [&first, &third, &fourth, &fourth].into_iter().enumerate() {
        basket_invoice(&db, buyer, 6 + n, "2026-10-22", &sparse_pair);
    }
    assert_eq!(report(filter.clone())["totalRows"], 0);

    basket_invoice(&db, &third, 10, "2026-10-22", &pair);
    let supported = report(filter);
    assert_eq!(supported["totalRows"], 1);
    assert_eq!(supported["rows"][0]["supportingInvoices"], 6);
    assert_eq!(supported["rows"][0]["anchorInvoices"], 11);
}

#[test]
fn cross_sell_drops_partial_import_baskets_and_withholds_incomplete_targets() {
    use rusqlite::{params, Connection};
    use sha2::{Digest, Sha256};
    let (tmp, db, target, anchor, suggested) = setup();
    let buyers = [
        cross_sell_party(&db, "Import buyer one"),
        cross_sell_party(&db, "Import buyer two"),
        cross_sell_party(&db, "Import buyer three"),
    ];
    let pair = [(&anchor, "1", "100"), (&suggested, "1", "200")];
    let target_ref = invoice(&db, &target, &anchor, 1, "2026-10-20", "1", "100");
    for n in 0..4 {
        basket_invoice(&db, &buyers[n % 3], n + 2, "2026-10-21", &pair);
    }
    let complete = basket_invoice(
        &db,
        &buyers[2],
        6,
        "2026-10-22",
        &[pair[0], pair[0], pair[1]],
    );
    let partial = basket_invoice(&db, &buyers[0], 7, "2026-10-23", &pair);
    let deleted = basket_invoice(&db, &buyers[1], 8, "2026-10-23", &pair);
    let c = Connection::open(tmp.path().join("synthetic-s01.sqlite")).unwrap();
    let business = db.bootstrap().unwrap().business.unwrap();
    c.execute(
        "INSERT INTO import_batches(id,business_id,source_sha256,source_created_at,cutoff_date,synthetic_only,summary_json,created_at)
         VALUES('cross-batch',?1,?2,'2026-10-20','2026-10-20',1,'{}','2026-10-20')",
        params![business.id, "c".repeat(64)],
    ).unwrap();
    for (source, target) in [("old-anchor", &anchor.id), ("old-suggested", &suggested.id)] {
        c.execute(
            "INSERT INTO legacy_source_links(batch_id,collection,source_id,target_id)
             VALUES('cross-batch','items',?1,?2)",
            params![source, target],
        )
        .unwrap();
    }
    let import = |mut snapshot: Invoice, state: &str, item_ids: &[&str]| {
        for (line, source_id) in snapshot.lines.iter_mut().zip(item_ids) {
            line.item_id = (*source_id).into();
        }
        snapshot.lines.truncate(item_ids.len());
        // The same verified Item can have different saved units in imported history.
        if snapshot.lines.len() == 3 {
            snapshot.lines[1].unit = "box".into();
        }
        snapshot.imported = Some(ImportedInvoiceInfo {
            source_id: snapshot.id.clone(),
            batch_id: "cross-batch".into(),
            source_version: "synthetic/v1".into(),
            source_state: state.into(),
            source_balance_paise: snapshot.balance_paise.clone(),
            source_paid_paise: "0".into(),
            tax_paise: "0".into(),
            settlement_discount_paise: "0".into(),
            payment_terms: String::new(),
            dispatch_status: String::new(),
            unresolved_item_lines: vec![],
        });
        let json = serde_json::to_string(&snapshot).unwrap();
        let sha = format!("{:x}", Sha256::digest(json.as_bytes()));
        c.execute(
            "INSERT INTO imported_invoice_snapshots(invoice_id,batch_id,source_collection,source_id,source_version,source_state,state_date,snapshot_json,snapshot_sha256)
             VALUES(?1,'cross-batch','invoices',?1,'synthetic/v1',?2,NULL,?3,?4)",
            params![snapshot.id, state, json, sha],
        ).unwrap();
    };
    import(
        complete.clone(),
        "active",
        &["old-anchor", "old-anchor", "old-suggested"],
    );
    import(partial, "active", &["old-anchor", "missing-link"]);
    import(deleted, "deleted", &["old-anchor", "old-suggested"]);

    let filter = cross_sell_filter(&target);
    let report = |filter| serde_json::to_value(db.cross_sell(filter).unwrap()).unwrap();
    let covered = report(filter.clone());
    assert_eq!(covered["coverage"]["unresolvedLines"], 1);
    assert_eq!(covered["coverage"]["excludedBaskets"], 1);
    assert_eq!(covered["coverage"]["completeBaskets"], 6);
    assert_eq!(covered["totalRows"], 1);
    assert_eq!(covered["rows"][0]["supportingInvoices"], 5);
    assert_eq!(covered["rows"][0]["anchorInvoices"], 6);
    assert_eq!(covered["rows"][0]["supportingInvoice"]["id"], complete.id);

    let mut earlier = filter.clone();
    earlier.history_days += 1;
    let before_cutoff = report(earlier);
    assert_eq!(before_cutoff["coverage"]["windowStartsBeforeCutoff"], true);
    assert_eq!(before_cutoff["totalRows"], 0);

    let affected = report(cross_sell_filter(&buyers[0]));
    assert_eq!(affected["coverage"]["targetGap"], true);
    assert_eq!(affected["totalRows"], 0);
    // A header-only import still represents missing basket history.
    import(target_ref, "active", &[]);
    let empty_import = report(filter);
    assert_eq!(empty_import["coverage"]["targetGap"], true);
    assert_eq!(empty_import["coverage"]["excludedBaskets"], 2);
    assert_eq!(empty_import["totalRows"], 0);

    let demand = demand_filter("2026-10-23", 2);
    let observed = demand_report(&db, demand.clone());
    assert_eq!(observed["coverage"]["startsBeforeCutoff"], false);
    assert_eq!(observed["coverage"]["unresolvedImportedLines"], 1);
    assert_eq!(observed["coverage"]["headerOnlyImports"], 1);
    let rows = observed["rows"].as_array().unwrap();
    assert_eq!(rows.len(), 3);
    let saved_box = rows.iter().find(|row| row["unit"] == "box").unwrap();
    assert_eq!(saved_box["itemId"], anchor.id);
    assert_eq!(saved_box["current"]["quantityMicroUnits"], "1000000");
    assert_eq!(saved_box["current"]["latestInvoice"]["id"], complete.id);
    assert_eq!(saved_box["prior"]["invoiceCount"], 0);
    assert!(saved_box["quantityTrend"].is_null());
    let saved_pcs = rows
        .iter()
        .find(|row| row["unit"] == "pcs" && row["itemId"] == anchor.id)
        .unwrap();
    assert_eq!(saved_pcs["current"]["quantityMicroUnits"], "2000000");
    assert_eq!(
        rows.iter()
            .find(|row| row["itemId"] == suggested.id)
            .unwrap()["current"]["invoiceCount"],
        1
    );

    let selected_buyer = DemandTrendsFilter {
        party_id: Some(buyers[2].id.clone()),
        ..demand.clone()
    };
    let complete_scope = demand_report(&db, selected_buyer.clone());
    assert_eq!(complete_scope["coverage"]["unresolvedImportedLines"], 0);
    assert_eq!(complete_scope["coverage"]["headerOnlyImports"], 0);
    assert!(complete_scope["rows"]
        .as_array()
        .unwrap()
        .iter()
        .all(|row| row["quantityTrend"].is_string()));
    let cutoff_scope = demand_report(
        &db,
        DemandTrendsFilter {
            period_days: 3,
            ..selected_buyer
        },
    );
    assert_eq!(cutoff_scope["coverage"]["startsBeforeCutoff"], true);
    assert!(cutoff_scope["rows"]
        .as_array()
        .unwrap()
        .iter()
        .all(|row| row["quantityTrend"].is_null()));
    let missing_scope = demand_report(
        &db,
        DemandTrendsFilter {
            party_id: Some(target.id),
            ..demand
        },
    );
    assert_eq!(missing_scope["coverage"]["headerOnlyImports"], 1);
    assert_eq!(missing_scope["totalRows"], 0);
}

fn demand_filter(through: &str, period_days: u16) -> DemandTrendsFilter {
    DemandTrendsFilter {
        through: through.into(),
        period_days,
        item_id: None,
        party_id: None,
        offset: 0,
        limit: 50,
        expected_dataset_token: None,
    }
}

fn demand_report(db: &Backend, filter: DemandTrendsFilter) -> serde_json::Value {
    serde_json::to_value(db.demand_trends(filter).unwrap()).unwrap()
}

#[test]
fn demand_trends_counts_exact_line_values_distinct_invoices_and_leap_day_boundaries() {
    use serde_json::json;
    let (_tmp, db, party, item, _) = setup();
    invoice(&db, &party, &item, 1, "2024-01-30", "2", "200");
    invoice(&db, &party, &item, 2, "2024-01-31", "1.125", "200");
    let prior = invoice(&db, &party, &item, 3, "2024-02-29", "0.375", "200");
    basket_invoice(
        &db,
        &party,
        4,
        "2024-03-01",
        &[(&item, "1.125", "200"), (&item, "0.125", "200")],
    );
    invoice(&db, &party, &item, 5, "2024-03-01", "0.250", "200");
    let current = invoice(&db, &party, &item, 9, "2024-03-30", "0.125", "200");
    let cancelled = invoice(&db, &party, &item, 6, "2024-03-30", "2", "200");
    db.cancel_invoice(CancelInvoiceInput {
        invoice_id: cancelled.id,
        expected_revision: 1,
        idempotency_key: "demand-cancel".into(),
        reason: "Synthetic cancellation".into(),
    })
    .unwrap();
    let deleted = invoice(&db, &party, &item, 7, "2024-03-30", "2", "200");
    db.move_invoice_to_bin(MoveInvoiceToBinInput {
        invoice_id: deleted.id,
        expected_revision: 1,
        idempotency_key: "demand-delete".into(),
        reason: "Synthetic deletion".into(),
    })
    .unwrap();
    invoice(&db, &party, &item, 8, "2024-03-31", "2", "200");
    let report = demand_report(&db, demand_filter("2024-03-30", 30));
    assert_eq!(
        report["current"],
        json!({"fromDate":"2024-03-01","toDate":"2024-03-30"})
    );
    assert_eq!(
        report["prior"],
        json!({"fromDate":"2024-01-31","toDate":"2024-02-29"})
    );
    assert_eq!(report["totalRows"], 1);
    let row = &report["rows"][0];
    assert_eq!(row["itemId"], item.id);
    assert_eq!(row["unit"], "pcs");
    assert_eq!(
        row["current"],
        json!({
            "quantityMicroUnits":"1625000","lineValuePaise":"325","invoiceCount":3,"purchaseDays":2,
            "latestInvoice":{"id":current.id,"number":current.invoice_number,"date":"2024-03-30"}
        })
    );
    assert_eq!(
        row["prior"],
        json!({
            "quantityMicroUnits":"1500000","lineValuePaise":"300","invoiceCount":2,"purchaseDays":2,
            "latestInvoice":{"id":prior.id,"number":prior.invoice_number,"date":"2024-02-29"}
        })
    );
    assert_eq!(
        row["quantityChange"],
        json!({"absolute":"125000","percent":"8.33"})
    );
    assert_eq!(
        row["valueChange"],
        json!({"absolute":"25","percent":"8.33"})
    );
    assert_eq!(row["quantityTrend"], "HIGHER");
}

#[test]
fn demand_trends_ranks_exact_paise_validates_pages_and_distinguishes_zero_prior() {
    use serde_json::json;
    let (_tmp, db, party, item, spoon) = setup();
    let costly = invoice(&db, &party, &item, 1, "2026-12-06", "1", "9007199254740993");
    invoice(
        &db,
        &party,
        &spoon,
        2,
        "2026-12-06",
        "2",
        "4503599627370496",
    );
    invoice(&db, &party, &spoon, 3, "2026-12-05", "1", "0");
    let mut filter = demand_filter("2026-12-06", 1);
    filter.limit = 1;
    let first = demand_report(&db, filter.clone());
    let row = &first["rows"][0];
    assert_eq!(first["totalRows"], 2);
    assert_eq!(row["itemId"], item.id);
    assert_eq!(row["current"]["lineValuePaise"], "9007199254740993");
    assert_eq!(row["current"]["latestInvoice"]["id"], costly.id);
    assert_eq!(row["prior"]["invoiceCount"], 0);
    assert_eq!(row["quantityTrend"], "NO_PRIOR_PURCHASES");
    assert!(row["quantityChange"]["percent"].is_null());
    assert!(row["valueChange"]["percent"].is_null());

    let mut next = DemandTrendsFilter {
        offset: 1,
        ..filter.clone()
    };
    assert!(db.demand_trends(next.clone()).is_err());
    next.expected_dataset_token = Some(first["datasetToken"].as_str().unwrap().into());
    let second = demand_report(&db, next.clone());
    let row = &second["rows"][0];
    assert_eq!(row["itemId"], spoon.id);
    assert_eq!(row["prior"]["invoiceCount"], 1);
    assert_eq!(row["prior"]["lineValuePaise"], "0");
    assert_eq!(
        row["quantityChange"],
        json!({"absolute":"1000000","percent":"100.00"})
    );
    assert!(row["valueChange"]["percent"].is_null());
    assert!(db
        .demand_trends(DemandTrendsFilter {
            offset: 2,
            ..next.clone()
        })
        .err()
        .unwrap()
        .contains("out of range"));
    assert!(db
        .demand_trends(DemandTrendsFilter {
            item_id: Some(item.id.clone()),
            ..next.clone()
        })
        .err()
        .unwrap()
        .contains("changed"));
    assert!(db
        .demand_trends(DemandTrendsFilter {
            limit: 201,
            ..filter.clone()
        })
        .is_err());
    assert!(db
        .demand_trends(DemandTrendsFilter {
            period_days: 184,
            ..filter.clone()
        })
        .is_err());
    assert!(db.demand_trends(demand_filter("2026-02-29", 1)).is_err());

    db.cancel_invoice(CancelInvoiceInput {
        invoice_id: costly.id,
        expected_revision: 1,
        idempotency_key: "demand-token-change".into(),
        reason: "Synthetic cancellation".into(),
    })
    .unwrap();
    assert!(db.demand_trends(next).err().unwrap().contains("changed"));
    let empty = demand_report(
        &db,
        DemandTrendsFilter {
            item_id: Some(item.id.clone()),
            ..filter
        },
    );
    assert_eq!(empty["totalRows"], 0);

    let prior_only = demand_report(&db, demand_filter("2026-12-07", 1));
    let row = &prior_only["rows"][0];
    assert_eq!(row["current"]["invoiceCount"], 0);
    assert_eq!(row["quantityTrend"], "LOWER");
    assert_eq!(
        row["valueChange"],
        json!({"absolute":"-9007199254740992","percent":"-100.00"})
    );

    invoice(&db, &party, &item, 4, "2026-12-08", "1", "200");
    invoice(&db, &party, &spoon, 5, "2026-12-08", "2", "100");
    let tied = demand_report(&db, demand_filter("2026-12-08", 1));
    let mut identities = [item.id.as_str(), spoon.id.as_str()];
    identities.sort_unstable();
    assert_eq!(tied["rows"][0]["itemId"], identities[0]);
    assert_eq!(tied["rows"][1]["itemId"], identities[1]);
}

#[test]
fn rolling_reorder_cutoffs_use_only_observed_history() {
    use chrono::{Days, NaiveDate};
    use xl_billing_core::application::reorder::ReorderFilter;

    let (_tmp, db, party, weekly, variable) = setup();
    let start = NaiveDate::from_ymd_opt(2023, 12, 28).unwrap();
    let date = |day| start.checked_add_days(Days::new(day)).unwrap();
    let cases = [
        (&weekly, [0, 7, 14, 21, 28, 35, 42, 49]),
        (&variable, [0, 6, 14, 20, 29, 35, 43, 50]),
    ];

    // Preserve each training snapshot before any later purchase is added.
    // The completed fixture must reproduce the exact result at the same cutoff.
    let mut snapshots = Vec::new();
    let mut median_error = 0;
    let mut last_gap_error = 0;
    let mut weekly_error = 0;
    for (series, (item, dates)) in cases.into_iter().enumerate() {
        for (index, day) in dates.into_iter().enumerate() {
            let issued = invoice(
                &db,
                &party,
                item,
                series * dates.len() + index,
                &date(day).to_string(),
                "1",
                "100",
            );
            let cutoff = ReorderFilter {
                through: date(day).to_string(),
                history_days: 365,
                party_id: Some(party.id.clone()),
                offset: 0,
                limit: 200,
                expected_dataset_token: None,
                follow_up_only: false,
            };
            let report = db.reorder_opportunities(cutoff.clone()).unwrap();
            let row = report
                .rows
                .iter()
                .find(|row| row.item_id.as_deref() == Some(item.id.as_str()))
                .unwrap();
            assert_eq!(row.last_invoice_id, issued.id);
            assert_eq!(row.purchase_days, index + 1);
            assert_eq!(row.invoice_count, index + 1);
            if index < 3 {
                assert_eq!(row.status, "HISTORY_ONLY");
                assert_eq!(row.estimated_next_date, None);
            } else if let Some(next_day) = dates.get(index + 1) {
                let actual = date(*next_day);
                let predicted = NaiveDate::parse_from_str(
                    row.estimated_next_date.as_deref().unwrap(),
                    "%Y-%m-%d",
                )
                .unwrap();
                median_error += (predicted - actual).num_days().abs();
                last_gap_error += (date(day + day - dates[index - 1]) - actual)
                    .num_days()
                    .abs();
                weekly_error += (date(day + 7) - actual).num_days().abs();

                // Store the item signal rather than the Party-wide result:
                // the two independently planted Item histories overlap.
                snapshots.push((cutoff, item.id.clone(), serde_json::to_value(row).unwrap()));
            }
        }
    }

    for (cutoff, item_id, expected) in &snapshots {
        let replay = db.reorder_opportunities(cutoff.clone()).unwrap();
        let row = replay
            .rows
            .iter()
            .find(|row| row.item_id.as_ref() == Some(item_id))
            .unwrap();
        assert_eq!(serde_json::to_value(row).unwrap(), *expected);
    }
    assert_eq!(snapshots.len(), 8);
    assert_eq!((median_error, last_gap_error, weekly_error), (6, 9, 4));
}

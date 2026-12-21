//! Stock and purchase reports (#102, spec #48 section 10). Report totals must equal
//! `item_stock` and the Payment-Out allocations. Synthetic data only; every database lives
//! in a temporary folder.
use rusqlite::{params, Connection};
use std::path::PathBuf;
use xl_billing_core::*;

struct Shop {
    db: Backend,
    path: PathBuf,
    supplier: String,
    both: String,
    customer: String,
    container: String,
    foil: String,
    tape: String,
    spoon: String,
    _dir: tempfile::TempDir,
}

fn party(db: &Backend, name: &str, party_type: PartyType) -> String {
    db.create_party(PartyInput {
        party_type,
        creation: None,
        city: "".into(),
        name: name.into(),
        phone: "".into(),
        address: "".into(),
    })
    .unwrap()
    .id
}

fn item(db: &Backend, name: &str) -> String {
    db.create_item(ItemInput {
        name: name.into(),
        unit: "pcs".into(),
        sale_rate_paise: "200".into(),
        qty_precision: 0,
        brand: "".into(),
        packing: "".into(),
    })
    .unwrap()
    .id
}

fn shop() -> Shop {
    let dir = tempfile::tempdir().unwrap();
    let path = dir.path().join("reports.sqlite3");
    let db = Backend::open(&path).unwrap();
    db.save_business(BusinessInput {
        name: "Synthetic Report Wholesale".into(),
        address: "".into(),
        phone: "".into(),
    })
    .unwrap();
    let supplier = party(&db, "Synthetic Supplier Alpha", PartyType::Supplier);
    let both = party(&db, "Synthetic Both Beta", PartyType::Both);
    let customer = party(&db, "Synthetic Customer Gamma", PartyType::Customer);
    let container = item(&db, "Synthetic Container");
    let foil = item(&db, "Synthetic Foil roll");
    let tape = item(&db, "Synthetic Tape");
    let spoon = item(&db, "Synthetic Spoon");
    let lid = item(&db, "Synthetic Lid");
    // No screen deactivates Items yet; an inactive Item without stock must stay out.
    Connection::open(&path)
        .unwrap()
        .execute("UPDATE items SET is_active=0 WHERE id=?1", [&lid])
        .unwrap();
    Shop {
        db,
        path,
        supplier,
        both,
        customer,
        container,
        foil,
        tape,
        spoon,
        _dir: dir,
    }
}

fn sql_i64(s: &Shop, sql: &str) -> i64 {
    Connection::open(&s.path)
        .unwrap()
        .query_row(sql, [], |r| r.get(0))
        .unwrap()
}

fn opening(s: &Shop) {
    s.db.save_opening_stock(OpeningStockInput {
        idempotency_key: "opening".into(),
        start_date: "2026-10-01".into(),
        lines: [
            (&s.container, "200", Some("130")),
            (&s.foil, "30", Some("120")),
            (&s.tape, "10", None),
        ]
        .iter()
        .map(|(item, qty, rate)| OpeningStockLine {
            item_id: (*item).clone(),
            qty: (*qty).into(),
            cost_rate_paise: rate.map(Into::into),
        })
        .collect(),
    })
    .unwrap();
}

#[allow(clippy::too_many_arguments)]
fn bill(
    s: &Shop,
    supplier: &str,
    key: &str,
    date: &str,
    item: &str,
    qty: &str,
    rate: &str,
    discount: &str,
    charges: &str,
) -> PurchaseBill {
    s.db.create_purchase(PurchaseInput {
        idempotency_key: key.into(),
        supplier_id: supplier.into(),
        supplier_bill_no: "".into(),
        bill_date: date.into(),
        due_date: None,
        notes: "Synthetic purchase".into(),
        lines: vec![PurchaseLineInput {
            item_id: item.into(),
            packs: "".into(),
            qty: qty.into(),
            rate_kind: "UNIT".into(),
            rate_paise: rate.into(),
        }],
        discount: DiscountInput {
            kind: "AMOUNT".into(),
            value: discount.into(),
        },
        other_charges_label: if charges.is_empty() { "" } else { "Freight" }.into(),
        other_charges_paise: charges.into(),
        round_off_paise: Some("0".into()),
        editor_state: None,
        paid_now: None,
    })
    .unwrap()
}

fn sale(s: &Shop, key: &str, date: &str, lines: &[(&str, &str, &str)]) -> Invoice {
    s.db.create_invoice(InvoiceInput {
        idempotency_key: key.into(),
        party_id: s.customer.clone(),
        invoice_date: date.into(),
        due_date: None,
        notes: "Synthetic sale".into(),
        lines: lines
            .iter()
            .map(|(item, qty, rate)| LineInput {
                item_id: (*item).into(),
                packs: "".into(),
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

fn pay(
    s: &Shop,
    supplier: &str,
    key: &str,
    date: &str,
    method: &str,
    target: (&str, &str, &str, &str),
) -> SupplierPayment {
    s.db.create_payment_out(SupplierPaymentInput {
        idempotency_key: key.into(),
        supplier_id: supplier.into(),
        payment_date: date.into(),
        amount_paise: target.2.into(),
        method: method.into(),
        reference: "Synthetic ref".into(),
        notes: "".into(),
        allocations: vec![SupplierPaymentAllocationInput {
            kind: target.0.into(),
            target_id: target.1.into(),
            amount_paise: target.2.into(),
            expected_due_paise: target.3.into(),
        }],
    })
    .unwrap()
}

fn summary(s: &Shop, as_of: Option<&str>) -> StockSummary {
    s.db.stock_summary(StockSummaryFilter {
        as_of_date: as_of.map(Into::into),
    })
    .unwrap()
}

fn row<'a>(summary: &'a StockSummary, item: &str) -> &'a StockSummaryRow {
    summary.rows.iter().find(|r| r.item_id == item).unwrap()
}

/// Opening 2026-10-01, a purchase on 10-10 and a sale on 10-15 that takes Foil short.
fn stocked() -> Shop {
    let s = shop();
    opening(&s);
    bill(
        &s,
        &s.supplier,
        "b1",
        "2026-10-10",
        &s.container,
        "500",
        "137",
        "0",
        "",
    );
    sale(
        &s,
        "s1",
        "2026-10-15",
        &[(&s.container, "200", "180"), (&s.foil, "50", "200")],
    );
    s
}

#[test]
fn before_stock_starts_reports_are_empty() {
    let s = shop();
    let empty = summary(&s, None);
    assert_eq!(empty.start_date, None);
    assert!(empty.rows.is_empty());
    assert_eq!(empty.total_value_paise, "0");
    let overview = s.db.stock_purchase_overview().unwrap();
    assert!(!overview.stock_started);
    assert_eq!(
        (
            overview.stock_value_paise.as_str(),
            overview.to_pay_paise.as_str()
        ),
        ("0", "0")
    );
}

#[test]
fn stock_summary_totals_equal_item_stock_and_classify_low_short_and_cost_missing() {
    let s = stocked();
    let c = Connection::open(&s.path).unwrap();
    c.execute(
        "UPDATE items SET min_stock_milli=?1 WHERE id=?2",
        params![600_000, s.container],
    )
    .unwrap();
    c.execute(
        "UPDATE items SET min_stock_milli=?1 WHERE id=?2",
        params![5_000, s.spoon],
    )
    .unwrap();
    let now = summary(&s, None);
    assert_eq!(now.start_date.as_deref(), Some("2026-10-01"));
    // Every row equals the item_stock cache; the inactive Lid without stock is left out.
    let cache = s.db.item_stock().unwrap();
    assert_eq!(now.rows.len(), 4);
    for r in &now.rows {
        let k = cache.rows.iter().find(|k| k.item_id == r.item_id).unwrap();
        assert_eq!((&r.qty, &r.value_paise), (&k.qty, &k.value_paise));
        assert_eq!(r.unit_cost_millipaise, k.unit_cost_millipaise);
        assert_eq!(r.cost_missing, k.cost_missing);
    }
    let total = sql_i64(&s, "SELECT COALESCE(sum(value_paise),0) FROM item_stock");
    assert_eq!(now.total_value_paise, total.to_string());
    // Container: 200 @130 + 500 @137 = 700 worth 94,500; sold 200 at 135 = 27,000.
    let container = row(&now, &s.container);
    assert_eq!(
        (
            container.qty.as_str(),
            container.value_paise.as_str(),
            container.unit_cost_millipaise.as_deref()
        ),
        ("500", "67500", Some("135000"))
    );
    assert_eq!((container.status.as_str(), container.low), ("LOW", true));
    assert_eq!(container.min_stock.as_deref(), Some("600"));
    let foil = row(&now, &s.foil);
    assert_eq!((foil.qty.as_str(), foil.status.as_str()), ("-20", "SHORT"));
    assert!(foil.short && !foil.low);
    let tape = row(&now, &s.tape);
    assert_eq!(
        (
            tape.status.as_str(),
            tape.cost_missing,
            tape.value_paise.as_str()
        ),
        ("COST_MISSING", true, "0")
    );
    let spoon = row(&now, &s.spoon);
    assert_eq!((spoon.qty.as_str(), spoon.status.as_str()), ("0", "LOW"));
    assert_eq!(
        (now.short_count, now.low_count, now.cost_missing_count),
        (1, 2, 1)
    );
    let overview = s.db.stock_purchase_overview().unwrap();
    assert!(overview.stock_started);
    assert_eq!(overview.stock_value_paise, now.total_value_paise);
    assert_eq!(
        (
            overview.short_count,
            overview.low_count,
            overview.cost_missing_count
        ),
        (1, 2, 1)
    );
}

#[test]
fn stock_as_on_date_excludes_later_movements() {
    let s = stocked();
    let before = summary(&s, Some("2026-10-05"));
    let container = row(&before, &s.container);
    assert_eq!(
        (container.qty.as_str(), container.value_paise.as_str()),
        ("200", "26000")
    );
    assert_eq!(container.unit_cost_millipaise.as_deref(), Some("130000"));
    let foil = row(&before, &s.foil);
    assert_eq!((foil.qty.as_str(), foil.status.as_str()), ("30", "OK"));
    assert_eq!(before.total_value_paise, "29600");
    let mid = summary(&s, Some("2026-10-12"));
    let container = row(&mid, &s.container);
    assert_eq!(
        (
            container.qty.as_str(),
            container.value_paise.as_str(),
            container.unit_cost_millipaise.as_deref()
        ),
        ("700", "94500", Some("135000"))
    );
    // A date after every row equals now.
    let later = summary(&s, Some("2027-03-31"));
    assert_eq!(
        later,
        StockSummary {
            as_of_date: Some("2027-03-31".into()),
            ..summary(&s, None)
        }
    );
    // A backdated purchase (posted after the sale, dated before it) counts on its date.
    bill(
        &s,
        &s.both,
        "b-back",
        "2026-10-03",
        &s.foil,
        "10",
        "125",
        "0",
        "",
    );
    let back = summary(&s, Some("2026-10-05"));
    let foil = row(&back, &s.foil);
    let dated: i64 = sql_i64(
        &s,
        &format!(
            "SELECT sum(value_paise) FROM stock_movements WHERE item_id='{}' AND business_date<='2026-10-05'",
            s.foil
        ),
    );
    assert_eq!(
        (foil.qty.as_str(), foil.value_paise.clone()),
        ("40", dated.to_string())
    );
    let unit = (i128::from(dated) * 1000 * 1000 + 20_000) / 40_000;
    assert_eq!(foil.unit_cost_millipaise, Some(unit.to_string()));
    let total = sql_i64(&s, "SELECT COALESCE(sum(value_paise),0) FROM item_stock");
    assert_eq!(summary(&s, None).total_value_paise, total.to_string());
    assert!(s
        .db
        .stock_summary(StockSummaryFilter {
            as_of_date: Some("2026-02-30".into())
        })
        .is_err());
}

#[test]
fn item_ledger_running_balance_matches_the_stock_ledger() {
    let s = stocked();
    let second = sale(&s, "s2", "2026-10-20", &[(&s.container, "100", "180")]);
    s.db.cancel_invoice(CancelInvoiceInput {
        invoice_id: second.id.clone(),
        expected_revision: second.revision,
        idempotency_key: "cancel-s2".into(),
        reason: "Synthetic cancel".into(),
    })
    .unwrap();
    let all =
        s.db.item_stock_ledger(ItemStockLedgerFilter {
            item_id: s.container.clone(),
            from_date: None,
            to_date: None,
        })
        .unwrap();
    // No backdated rows: the running balance equals the balance stored on every row.
    let stored =
        s.db.item_stock_movements(StockMovementFilter {
            item_id: s.container.clone(),
            offset: 0,
            limit: 500,
        })
        .unwrap();
    assert_eq!(all.rows.len(), 5);
    for r in &all.rows {
        let m = stored.rows.iter().find(|m| m.id == r.id).unwrap();
        assert_eq!(
            (&r.balance_qty, &r.balance_value_paise),
            (&m.balance_qty, &m.balance_value_paise)
        );
    }
    let kinds: Vec<_> = all.rows.iter().map(|r| r.kind.as_str()).collect();
    assert_eq!(
        kinds,
        ["OPENING", "PURCHASE", "SALE", "SALE", "SALE_REVERSAL"]
    );
    assert_eq!(all.rows[0].source_reference, "OPENING");
    assert!(all.rows[1].source_reference.starts_with("PUR/"));
    assert_eq!(
        (all.opening_qty.as_str(), all.opening_value_paise.as_str()),
        ("0", "0")
    );
    // In: 200 + 500 + 100 back; out: 200 + 100.
    assert_eq!((all.in_qty.as_str(), all.out_qty.as_str()), ("800", "300"));
    assert_eq!(
        (all.in_value_paise.as_str(), all.out_value_paise.as_str()),
        ("108000", "40500")
    );
    let cache = s.db.item_stock().unwrap();
    let k = cache
        .rows
        .iter()
        .find(|k| k.item_id == s.container)
        .unwrap();
    assert_eq!(
        (&all.closing_qty, &all.closing_value_paise),
        (&k.qty, &k.value_paise)
    );
    // A range: opening is every row before it.
    let range =
        s.db.item_stock_ledger(ItemStockLedgerFilter {
            item_id: s.container.clone(),
            from_date: Some("2026-10-12".into()),
            to_date: Some("2026-10-15".into()),
        })
        .unwrap();
    assert_eq!(
        (
            range.opening_qty.as_str(),
            range.opening_value_paise.as_str()
        ),
        ("700", "94500")
    );
    assert_eq!(range.rows.len(), 1);
    assert_eq!(
        (
            range.rows[0].out_qty.as_str(),
            range.rows[0].value_paise.as_str()
        ),
        ("200", "-27000")
    );
    assert_eq!(
        (
            range.closing_qty.as_str(),
            range.closing_value_paise.as_str()
        ),
        ("500", "67500")
    );
    assert!(s
        .db
        .item_stock_ledger(ItemStockLedgerFilter {
            item_id: s.container.clone(),
            from_date: Some("2026-10-20".into()),
            to_date: Some("2026-10-01".into()),
        })
        .is_err());
    assert!(s
        .db
        .item_stock_ledger(ItemStockLedgerFilter {
            item_id: "missing".into(),
            from_date: None,
            to_date: None,
        })
        .is_err());
}

/// Bills: Alpha 10-10 (68,500 − 500 + 1,000 = 69,000), Beta 11-05 (10,000), Alpha 11-20
/// cancelled, Alpha 12-15 (2,000) and Alpha 09-01 before stock start (3,000); opening To pay
/// for Alpha (3,000 on 10-01). Payments: Alpha UPI 5,000, Beta Cash 2,000, Alpha Cash 1,000
/// reversed.
fn purchased() -> (Shop, Vec<PurchaseBill>) {
    let s = shop();
    opening(&s);
    let b1 = bill(
        &s,
        &s.supplier,
        "b1",
        "2026-10-10",
        &s.container,
        "500",
        "137",
        "500",
        "1000",
    );
    let b2 = bill(
        &s,
        &s.both,
        "b2",
        "2026-11-05",
        &s.foil,
        "100",
        "100",
        "0",
        "",
    );
    let cancelled = bill(
        &s,
        &s.supplier,
        "b3",
        "2026-11-20",
        &s.foil,
        "10",
        "100",
        "0",
        "",
    );
    s.db.cancel_purchase(CancelPurchaseInput {
        purchase_id: cancelled.id.clone(),
        expected_revision: cancelled.revision,
        idempotency_key: "cancel-b3".into(),
        reason: "Synthetic cancel".into(),
    })
    .unwrap();
    let b4 = bill(
        &s,
        &s.supplier,
        "b4",
        "2026-12-15",
        &s.foil,
        "20",
        "100",
        "0",
        "",
    );
    let b5 = bill(
        &s,
        &s.supplier,
        "b5",
        "2026-09-01",
        &s.foil,
        "30",
        "100",
        "0",
        "",
    );
    let opening =
        s.db.create_opening_payable(OpeningPayableInput {
            idempotency_key: "op".into(),
            supplier_id: s.supplier.clone(),
            opening_date: "2026-10-01".into(),
            amount_paise: "3000".into(),
            notes: "Synthetic old dues".into(),
        })
        .unwrap();
    pay(
        &s,
        &s.supplier,
        "p1",
        "2026-10-20",
        "UPI",
        ("PURCHASE", &b1.id, "5000", "69000"),
    );
    pay(
        &s,
        &s.both,
        "p2",
        "2026-11-10",
        "CASH",
        ("PURCHASE", &b2.id, "2000", "10000"),
    );
    let wrong = pay(
        &s,
        &s.supplier,
        "p3",
        "2026-10-21",
        "CASH",
        ("OPENING", &opening.id, "1000", "3000"),
    );
    s.db.reverse_payment_out(ReversePaymentOutInput {
        payment_id: wrong.id,
        idempotency_key: "rev-p3".into(),
        reason: "Synthetic wrong payment".into(),
    })
    .unwrap();
    (s, vec![b1, b2, b4, b5])
}

#[test]
fn purchase_report_totals_equal_active_bills() {
    let (s, bills) = purchased();
    let all =
        s.db.purchase_report(PurchaseReportFilter {
            supplier_id: None,
            from_date: None,
            to_date: None,
        })
        .unwrap();
    // Cancelled bill excluded; oldest first.
    let numbers: Vec<_> = all.rows.iter().map(|r| r.purchase_number.clone()).collect();
    assert_eq!(
        numbers,
        [&bills[3], &bills[0], &bills[1], &bills[2]].map(|b| b.purchase_number.clone())
    );
    assert_eq!(all.bill_count, 4);
    let b1 = &all.rows[1];
    assert_eq!(
        (
            b1.subtotal_paise.as_str(),
            b1.discount_paise.as_str(),
            b1.other_charges_paise.as_str(),
            b1.round_off_paise.as_str(),
            b1.total_paise.as_str(),
            b1.paid_paise.as_str(),
            b1.to_pay_paise.as_str()
        ),
        ("68500", "500", "1000", "0", "69000", "5000", "64000")
    );
    assert_eq!(
        (
            all.subtotal_paise.as_str(),
            all.discount_paise.as_str(),
            all.other_charges_paise.as_str(),
            all.total_paise.as_str(),
            all.paid_paise.as_str(),
            all.to_pay_paise.as_str()
        ),
        ("83500", "500", "1000", "84000", "7000", "77000")
    );
    let page =
        s.db.list_purchases(PurchaseFilter {
            supplier_id: None,
            from_date: None,
            to_date: None,
            status: None,
            search: None,
            offset: 0,
            limit: 50,
        })
        .unwrap();
    assert_eq!(all.total_paise, page.active_total_paise);
    let total = sql_i64(
        &s,
        "SELECT sum(total_paise) FROM purchase_bills WHERE status='ACTIVE'",
    );
    assert_eq!(all.total_paise, total.to_string());
    let alpha_october =
        s.db.purchase_report(PurchaseReportFilter {
            supplier_id: Some(s.supplier.clone()),
            from_date: Some("2026-10-01".into()),
            to_date: Some("2026-11-30".into()),
        })
        .unwrap();
    assert_eq!(alpha_october.bill_count, 1);
    assert_eq!(alpha_october.total_paise, "69000");
}

#[test]
fn payment_out_report_totals_equal_active_payments() {
    let (s, _) = purchased();
    let all =
        s.db.payment_out_report(PaymentOutReportFilter {
            supplier_id: None,
            from_date: None,
            to_date: None,
            method: None,
        })
        .unwrap();
    assert_eq!((all.payment_count, all.total_paise.as_str()), (2, "7000"));
    assert!(all.rows[0].paid_for.starts_with("PUR/"));
    let methods: Vec<_> = all
        .by_method
        .iter()
        .map(|m| (m.method.as_str(), m.payment_count, m.amount_paise.as_str()))
        .collect();
    assert_eq!(methods, [("CASH", 1, "2000"), ("UPI", 1, "5000")]);
    let listed =
        s.db.list_payments_out(SupplierPaymentFilter {
            supplier_id: None,
            from_date: None,
            to_date: None,
            status: None,
            offset: 0,
            limit: 50,
        })
        .unwrap();
    assert_eq!(all.total_paise, listed.active_total_paise);
    let allocated = sql_i64(
        &s,
        "SELECT sum(a.amount_paise) FROM supplier_payment_allocations a JOIN supplier_payments p ON p.id=a.payment_id WHERE p.status='ACTIVE'",
    );
    assert_eq!(all.total_paise, allocated.to_string());
    let upi =
        s.db.payment_out_report(PaymentOutReportFilter {
            supplier_id: None,
            from_date: None,
            to_date: None,
            method: Some("UPI".into()),
        })
        .unwrap();
    assert_eq!((upi.payment_count, upi.total_paise.as_str()), (1, "5000"));
    let beta =
        s.db.payment_out_report(PaymentOutReportFilter {
            supplier_id: Some(s.both.clone()),
            from_date: Some("2026-11-01".into()),
            to_date: Some("2026-11-30".into()),
            method: None,
        })
        .unwrap();
    assert_eq!((beta.payment_count, beta.total_paise.as_str()), (1, "2000"));
    assert!(s
        .db
        .payment_out_report(PaymentOutReportFilter {
            supplier_id: None,
            from_date: None,
            to_date: None,
            method: Some("CHEQUE".into()),
        })
        .is_err());
}

#[test]
fn who_i_have_to_pay_equals_supplier_to_pay_with_ageing_buckets() {
    let (s, _) = purchased();
    let report =
        s.db.payables_report(PayablesFilter {
            as_of_date: Some("2026-12-21".into()),
        })
        .unwrap();
    assert_eq!(report.rows.len(), 2);
    // Largest first: Alpha 64,000 + 2,000 + 3,000 + opening 3,000 = 72,000; Beta 8,000.
    let alpha = &report.rows[0];
    let beta = &report.rows[1];
    assert_eq!(alpha.supplier_id, s.supplier);
    for r in &report.rows {
        assert_eq!(
            r.to_pay_paise,
            s.db.supplier_to_pay(&r.supplier_id).unwrap().to_pay_paise
        );
    }
    assert_eq!(alpha.to_pay_paise, "72000");
    // 12-15 → 6 days; 10-10 (72 days) and the 10-01 opening (81) → 61–90; 09-01 → 111.
    assert_eq!(
        (
            alpha.days_0_to_30_paise.as_str(),
            alpha.days_31_to_60_paise.as_str(),
            alpha.days_61_to_90_paise.as_str(),
            alpha.days_90_plus_paise.as_str()
        ),
        ("2000", "0", "67000", "3000")
    );
    assert_eq!(
        (alpha.open_count, alpha.oldest_date.as_str()),
        (4, "2026-09-01")
    );
    assert_eq!(alpha.oldest_due_date, "2026-09-01");
    // Beta 11-05 → 46 days.
    assert_eq!(
        (
            beta.to_pay_paise.as_str(),
            beta.days_31_to_60_paise.as_str()
        ),
        ("8000", "8000")
    );
    assert_eq!(
        (
            report.to_pay_paise.as_str(),
            report.days_0_to_30_paise.as_str(),
            report.days_31_to_60_paise.as_str(),
            report.days_61_to_90_paise.as_str(),
            report.days_90_plus_paise.as_str()
        ),
        ("80000", "2000", "8000", "67000", "3000")
    );
    // IPC names (camelCase) match packages/contracts.
    let json = serde_json::to_value(&report).unwrap();
    for key in [
        "days0To30Paise",
        "days31To60Paise",
        "days61To90Paise",
        "days90PlusPaise",
    ] {
        assert!(json["rows"][0].get(key).is_some(), "{key}");
        assert!(json.get(key).is_some(), "{key}");
    }
    // The customer never shows; a fully paid supplier drops out.
    assert!(report.rows.iter().all(|r| r.supplier_id != s.customer));
    let overview = s.db.stock_purchase_overview().unwrap();
    assert_eq!(
        (overview.to_pay_paise.as_str(), overview.suppliers_to_pay),
        ("80000", 2)
    );
    let open = s.db.supplier_open_bills(&s.both).unwrap();
    pay(
        &s,
        &s.both,
        "p4",
        "2026-12-01",
        "BANK",
        ("PURCHASE", &open[0].id, "8000", "8000"),
    );
    let after =
        s.db.payables_report(PayablesFilter {
            as_of_date: Some("2026-12-21".into()),
        })
        .unwrap();
    assert_eq!(after.rows.len(), 1);
    assert_eq!(after.to_pay_paise, "72000");
}

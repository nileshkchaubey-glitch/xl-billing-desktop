//! Profit of a bill, party, item and month (#103, FIN-20): the proof cases of the issue.
//! Amounts in paise. Synthetic data only, in temporary folders.
#[path = "support/schema_sixteen.rs"]
mod schema_sixteen;
use rusqlite::Connection;
use std::path::PathBuf;
use xl_billing_core::*;

const DB: &str = "xl-billing-test-profile.sqlite3";

struct Shop {
    db: Backend,
    path: PathBuf,
    supplier: String,
    customer: String,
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

fn shop() -> Shop {
    let dir = tempfile::tempdir().unwrap();
    let path = dir.path().join(DB);
    let db = Backend::open(&path).unwrap();
    db.save_business(BusinessInput {
        name: "Synthetic Profit Wholesale".into(),
        address: "".into(),
        phone: "".into(),
    })
    .unwrap();
    Shop {
        supplier: party(&db, "Synthetic Supplier", PartyType::Supplier),
        customer: party(&db, "Synthetic Customer", PartyType::Customer),
        db,
        path,
        _dir: dir,
    }
}

fn item(s: &Shop, name: &str) -> String {
    s.db.create_item(ItemInput {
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

/// A new item with this opening stock; no rate means Cost missing.
fn stocked(s: &Shop, name: &str, qty: &str, rate: Option<&str>) -> String {
    let id = item(s, name);
    s.db.save_opening_stock(OpeningStockInput {
        idempotency_key: format!("open-{id}"),
        start_date: "2026-11-01".into(),
        lines: vec![OpeningStockLine {
            item_id: id.clone(),
            qty: qty.into(),
            cost_rate_paise: rate.map(Into::into),
        }],
    })
    .unwrap();
    id
}

/// (item, qty, rate per unit)
type L<'a> = (&'a str, &'a str, &'a str);

fn amount(value: &str) -> DiscountInput {
    DiscountInput {
        kind: "AMOUNT".into(),
        value: value.into(),
    }
}

fn buy(s: &Shop, key: &str, lines: &[L<'_>], discount: &str, charges: &str) -> PurchaseBill {
    s.db.create_purchase(PurchaseInput {
        idempotency_key: key.into(),
        supplier_id: s.supplier.clone(),
        supplier_bill_no: "".into(),
        bill_date: "2026-12-10".into(),
        due_date: None,
        notes: "".into(),
        lines: lines
            .iter()
            .map(|(item, qty, rate)| PurchaseLineInput {
                item_id: (*item).into(),
                packs: "".into(),
                qty: (*qty).into(),
                rate_kind: "UNIT".into(),
                rate_paise: (*rate).into(),
            })
            .collect(),
        discount: amount(discount),
        other_charges_label: "Freight".into(),
        other_charges_paise: charges.into(),
        round_off_paise: None,
        editor_state: None,
        paid_now: None,
    })
    .unwrap()
}

fn sale(party: &str, date: &str, key: &str, lines: &[L<'_>], discount: &str) -> InvoiceInput {
    InvoiceInput {
        idempotency_key: key.into(),
        party_id: party.into(),
        invoice_date: date.into(),
        due_date: None,
        notes: "".into(),
        lines: lines
            .iter()
            .map(|(item, qty, rate)| LineInput {
                item_id: (*item).into(),
                packs: "".into(),
                qty: (*qty).into(),
                rate_paise: (*rate).into(),
            })
            .collect(),
        discount: amount(discount),
        received_paise: "0".into(),
        payment_method: "Cash".into(),
        editor_state: None,
    }
}

fn sell(s: &Shop, key: &str, lines: &[L<'_>], discount: &str) -> Invoice {
    s.db.create_invoice(sale(&s.customer, "2026-12-11", key, lines, discount))
        .unwrap()
}

fn cancel(s: &Shop, bill: &Invoice) {
    s.db.cancel_invoice(CancelInvoiceInput {
        invoice_id: bill.id.clone(),
        expected_revision: bill.revision,
        idempotency_key: format!("cancel-{}", bill.id),
        reason: "Synthetic cancel".into(),
    })
    .unwrap();
}

fn count(s: &Shop, key: &str, item: &str, qty: &str, rate: Option<&str>) {
    s.db.adjust_stock(StockAdjustInput {
        idempotency_key: key.into(),
        item_id: item.into(),
        counted_qty: qty.into(),
        cost_rate_paise: rate.map(Into::into),
        reason: "DAMAGED".into(),
        note: "".into(),
    })
    .unwrap();
}

fn fix(s: &Shop, key: &str, item: &str, rate: &str) {
    s.db.fix_cost(FixCostInput {
        idempotency_key: key.into(),
        item_id: item.into(),
        cost_rate_paise: rate.into(),
        reason: "OPENING_MISTAKE".into(),
        note: "".into(),
    })
    .unwrap();
}

fn type_cost(s: &Shop, item: &str, cost: &str) {
    s.db.save_item_costs(ItemCostsInput {
        idempotency_key: format!("type-{item}"),
        lines: vec![ItemCostInput {
            item_id: item.into(),
            cost_paise: cost.into(),
        }],
        old_bills: None,
    })
    .unwrap();
}

fn report_of(
    db: &Backend,
    group: ProfitGroup,
    from: Option<&str>,
    to: Option<&str>,
) -> ProfitReport {
    db.profit_report(ProfitFilter {
        from_date: from.map(Into::into),
        to_date: to.map(Into::into),
        group,
    })
    .unwrap()
}

fn report(s: &Shop) -> ProfitReport {
    report_of(&s.db, ProfitGroup::Bill, None, None)
}

/// (status, sale, cost, profit, % of sale) of one bill.
fn profit(s: &Shop, bill: &Invoice) -> (ProfitStatus, String, String, String, String) {
    let b = s.db.invoice_profit(&bill.id).unwrap().bill;
    let text = |v: Option<String>| v.unwrap_or_else(|| "-".into());
    (
        b.status,
        b.sale_paise,
        text(b.cost_paise),
        text(b.profit_paise),
        text(b.percent_of_sale),
    )
}

fn earned(status: ProfitStatus, v: [&str; 4]) -> (ProfitStatus, String, String, String, String) {
    (status, v[0].into(), v[1].into(), v[2].into(), v[3].into())
}

/// (stock cost adjustments, stock corrections, purchase charges, purchase discounts)
fn period_lines(r: &ProfitReport) -> [&str; 4] {
    [
        &r.stock_cost_adjustments_paise,
        &r.stock_corrections_paise,
        &r.purchase_charges_paise,
        &r.purchase_discounts_paise,
    ]
}

#[test]
fn case_1_bill_profit_is_total_after_discount_less_cost() {
    let s = shop();
    let cup = stocked(&s, "Synthetic Cup", "0", Some("100"));
    buy(&s, "one", &[(&cup, "1000", "100")], "2000", "10000");
    let bill = sell(&s, "bill", &[(&cup, "500", "125")], "2500");
    assert_eq!(
        profit(&s, &bill),
        earned(ProfitStatus::Exact, ["60000", "54000", "6000", "10.0"])
    );
    // The freight is inside the item cost, so it is not a period line.
    let r = report(&s);
    assert_eq!(period_lines(&r), ["0"; 4]);
    assert_eq!(r.profit_after_paise, "6000");
}

#[test]
fn case_2_the_bill_discount_is_shared_over_the_lines() {
    let s = shop();
    let cup = stocked(&s, "Synthetic Cup", "500", Some("108"));
    let lid = stocked(&s, "Synthetic Lid", "100", Some("224"));
    let foil = stocked(&s, "Synthetic Foil", "10", Some("11800"));
    let lines: [L<'_>; 3] = [
        (&cup, "500", "125"),
        (&lid, "100", "210"),
        (&foil, "10", "14000"),
    ];
    let bill = sell(&s, "bill", &lines, "3500");
    assert_eq!(
        profit(&s, &bill),
        earned(ProfitStatus::Exact, ["220000", "194400", "25600", "11.6"])
    );
    let explained: Vec<_> =
        s.db.invoice_profit(&bill.id)
            .unwrap()
            .lines
            .into_iter()
            .map(|l| {
                assert_eq!(l.source.as_deref(), Some("STOCK"));
                (
                    l.discount_share_paise,
                    l.sale_paise,
                    l.unit_cost_millipaise.unwrap(),
                    l.profit_paise.unwrap(),
                )
            })
            .collect();
    let line = |v: [&str; 4]| (v[0].into(), v[1].into(), v[2].into(), v[3].into());
    assert_eq!(
        explained,
        [
            line(["979", "61521", "108000", "7521"]),
            line(["329", "20671", "224000", "-1729"]),
            line(["2192", "137808", "11800000", "19808"]),
        ]
    );
    // The items add up to the bill, discount shares included.
    let items = report_of(&s.db, ProfitGroup::Item, None, None);
    let earned: Vec<_> = items.rows.iter().map(|r| r.profit_paise.as_str()).collect();
    assert_eq!(earned, ["7521", "19808", "-1729"]); // Cup, Foil, Lid
    assert_eq!(items.profit_paise, "25600");
}

#[test]
fn case_3_spec_example_2_with_freight_in_the_cost() {
    let s = shop();
    let container = stocked(&s, "Synthetic Container", "200", Some("130"));
    let foil = item(&s, "Synthetic Foil");
    let lines: [L<'_>; 2] = [(&container, "500", "137"), (&foil, "12", "4875")];
    buy(&s, "one", &lines, "2540", "15000");
    let bill = sell(&s, "bill", &[(&container, "200", "180")], "1000");
    assert_eq!(
        profit(&s, &bill),
        earned(ProfitStatus::Exact, ["35000", "28920", "6080", "17.4"])
    );
}

#[test]
fn case_4_a_later_fill_and_a_count_are_period_lines_and_the_bill_stays() {
    let s = shop();
    let roll = stocked(&s, "Synthetic Roll", "30", Some("120"));
    let bill = sell(&s, "bill", &[(&roll, "50", "200")], "0");
    let before = profit(&s, &bill);
    assert_eq!(
        before,
        earned(ProfitStatus::Estimated, ["10000", "6000", "4000", "40.0"])
    );
    buy(&s, "buy", &[(&roll, "100", "130")], "0", "");
    count(&s, "count", &roll, "78", None);
    assert_eq!(profit(&s, &bill), before);
    let r = report(&s);
    assert_eq!(period_lines(&r), ["-200", "-260", "0", "0"]);
    assert_eq!(
        (r.profit_paise, r.profit_after_paise),
        ("4000".into(), "3540".into())
    );
    // The fill has the date of its purchase; the count has the date of the day it was made.
    let day = |day| report_of(&s.db, ProfitGroup::Bill, Some(day), Some(day));
    assert_eq!(period_lines(&day("2026-12-10")), ["-200", "0", "0", "0"]);
    assert_eq!(period_lines(&day("2026-12-11")), ["0"; 4]);
}

#[test]
fn case_5_and_9_a_bill_without_a_cost_is_left_out_and_every_group_adds_up() {
    let s = shop();
    let other = party(&s.db, "Synthetic Another", PartyType::Customer);
    let a = stocked(&s, "Synthetic A", "1", Some("194400"));
    let b = stocked(&s, "Synthetic B", "1", Some("408000"));
    let c = stocked(&s, "Synthetic C", "1", Some("156000"));
    let d = item(&s, "Synthetic D");
    let save = |party: &str, date: &str, key: &str, lines: &[L<'_>]| {
        s.db.create_invoice(sale(party, date, key, lines, "0"))
            .unwrap()
    };
    save(&s.customer, "2026-11-30", "a", &[(&a, "1", "220000")]);
    save(&other, "2026-12-01", "b", &[(&b, "1", "480000")]);
    save(&other, "2026-12-02", "c", &[(&c, "1", "150000")]);
    // The known line of a bill with a missing cost stays out too.
    let lines: [L<'_>; 3] = [(&d, "2", "700"), (&a, "1", "900"), (&d, "1", "500")];
    let missing = save(&s.customer, "2026-12-03", "d", &lines);

    let groups = [
        ProfitGroup::Bill,
        ProfitGroup::Party,
        ProfitGroup::Item,
        ProfitGroup::Month,
    ];
    let reports = groups.map(|g| report_of(&s.db, g, None, None));
    for r in &reports {
        assert_eq!(
            (r.counted_count, r.bill_count, r.need_cost_count),
            (3, 4, 1)
        );
        assert_eq!(
            [&r.sale_paise, &r.cost_paise, &r.profit_paise],
            ["850000", "758400", "91600"]
        );
        assert_eq!(r.percent_of_sale.as_deref(), Some("10.8"));
    }
    let bills: Vec<_> = reports[0]
        .bills
        .iter()
        .map(|b| (b.profit_paise.as_deref(), b.percent_of_sale.as_deref()))
        .collect();
    assert_eq!(
        bills,
        [
            (Some("25600"), Some("11.6")),
            (Some("72000"), Some("15.0")),
            (Some("-6000"), Some("-4.0")),
            (None, None),
        ]
    );
    // The bill says which item needs a cost, once.
    let last = &reports[0].bills[3];
    assert_eq!(
        (&last.invoice_id, last.status),
        (&missing.id, ProfitStatus::Missing)
    );
    assert_eq!(last.missing_items.len(), 1);
    assert_eq!(last.missing_items[0].item_id, d);

    let rows = |r: &ProfitReport| -> Vec<(String, String, i64, i64)> {
        assert!(r.bills.is_empty());
        r.rows
            .iter()
            .map(|r| {
                (
                    r.name.clone(),
                    r.profit_paise.clone(),
                    r.counted_count,
                    r.bill_count,
                )
            })
            .collect()
    };
    let row =
        |name: &str, profit: &str, counted, bills| (name.into(), profit.into(), counted, bills);
    assert_eq!(
        rows(&reports[1]),
        [
            row("Synthetic Another", "66000", 2, 2),
            row("Synthetic Customer", "25600", 1, 2)
        ]
    );
    assert_eq!(
        rows(&reports[2]),
        [
            row("Synthetic A", "25600", 1, 2),
            row("Synthetic B", "72000", 1, 1),
            row("Synthetic C", "-6000", 1, 1),
            row("Synthetic D", "0", 0, 1)
        ]
    );
    assert_eq!(
        rows(&reports[3]),
        [row("2026-11", "25600", 1, 1), row("2026-12", "66000", 2, 3)]
    );

    let december = report_of(
        &s.db,
        ProfitGroup::Bill,
        Some("2026-12-01"),
        Some("2026-12-31"),
    );
    assert_eq!(
        (december.bills.len(), december.profit_paise),
        (3, "66000".into())
    );
}

#[test]
fn case_6_a_first_cost_is_not_a_profit() {
    let s = shop();
    let jar = stocked(&s, "Synthetic Jar", "100", None);
    fix(&s, "first", &jar, "1000");
    assert_eq!(period_lines(&report(&s)), ["0"; 4]);
    // From here the cost is known: a change of it counts.
    fix(&s, "second", &jar, "1100");
    assert_eq!(period_lines(&report(&s)), ["0", "10000", "0", "0"]);

    // The same when Adjust Stock is the first stock entry of an item.
    let lid = item(&s, "Synthetic Lid");
    count(&s, "lid", &lid, "5", Some("1000"));
    assert_eq!(period_lines(&report(&s))[1], "10000");
    count(&s, "lost", &lid, "4", None);
    assert_eq!(period_lines(&report(&s))[1], "9000");
}

#[test]
fn case_7_an_estimated_sale_is_not_counted_again_by_the_purchase_that_fills_it() {
    let s = shop();
    stocked(&s, "Synthetic Other", "1", Some("1")); // stock is started
    let jar = item(&s, "Synthetic Jar");
    type_cost(&s, &jar, "1000");
    let bill = sell(&s, "bill", &[(&jar, "10", "1500")], "0");
    buy(&s, "buy", &[(&jar, "20", "1000")], "0", "");
    let adjustment: i64 = Connection::open(&s.path)
        .unwrap()
        .query_row(
            "SELECT sum(value_paise) FROM stock_movements WHERE kind='COST_ADJUSTMENT'",
            [],
            |r| r.get(0),
        )
        .unwrap();
    assert_eq!(adjustment, -10_000);
    assert_eq!(period_lines(&report(&s)), ["0"; 4]);
    assert_eq!(
        profit(&s, &bill),
        earned(ProfitStatus::Estimated, ["15000", "10000", "5000", "33.3"])
    );
    let line = s.db.invoice_profit(&bill.id).unwrap().lines.remove(0);
    assert_eq!(line.source.as_deref(), Some("TYPED"));

    // Now the cost is known. Short stock filled at another rate is a period line again.
    sell(&s, "short", &[(&jar, "15", "1500")], "0");
    buy(&s, "dear", &[(&jar, "10", "1200")], "0", "");
    assert_eq!(period_lines(&report(&s)), ["-1000", "0", "0", "0"]);
}

#[test]
fn case_8_only_an_old_purchase_has_freight_and_discount_period_lines() {
    let dir = tempfile::tempdir().unwrap();
    let path = dir.path().join(DB);
    schema_sixteen::fixture(&path);
    let s = Shop {
        db: Backend::open(&path).unwrap(),
        path,
        supplier: "s".into(),
        customer: "c".into(),
        _dir: dir,
    };
    buy(&s, "new", &[("foil", "10", "5000")], "700", "900");
    let r = report(&s);
    assert_eq!(period_lines(&r), ["0", "0", "-15000", "2540"]);
    // The old bill keeps the cost that 0.3.1 saved.
    assert_eq!(r.bills[0].cost_paise.as_deref(), Some("27000"));
    assert_eq!(
        (r.profit_paise, r.profit_after_paise),
        ("8000".into(), "-4460".into())
    );
    let before = report_of(&s.db, ProfitGroup::Month, None, Some("2026-12-09"));
    assert_eq!(period_lines(&before), ["0"; 4]);
}

/// The purchase as 0.3.1 and older saved it: no item cost on its lines.
fn saved_before_schema_17(s: &Shop, bill: &PurchaseBill) {
    let c = Connection::open(&s.path).unwrap();
    let guard: String = c
        .query_row(
            "SELECT sql FROM sqlite_master WHERE name='purchase_line_no_update'",
            [],
            |r| r.get(0),
        )
        .unwrap();
    c.execute_batch("DROP TRIGGER purchase_line_no_update")
        .unwrap();
    c.execute(
        "UPDATE purchase_lines SET cost_paise=NULL WHERE purchase_id=?1",
        [&bill.id],
    )
    .unwrap();
    c.execute_batch(&guard).unwrap();
}

#[test]
fn freight_and_discount_of_an_old_purchase_are_counted_once() {
    // 100 cups at ₹10, all sold at ₹20. With ₹100 freight the shop earned ₹900 (it was
    // shown as ₹800); with ₹100 discount ₹1,100 (it was shown as ₹1,200).
    for (discount, freight, [charge, off], after, cost) in [
        ("0", "10000", ["-10000", "0"], "90000", "110000"),
        ("10000", "0", ["0", "10000"], "110000", "90000"),
    ] {
        let s = shop();
        let cup = item(&s, "Synthetic Cup");
        let old = buy(&s, "old", &[(&cup, "100", "1000")], discount, freight);
        saved_before_schema_17(&s, &old);
        let bill = sell(&s, "bill", &[(&cup, "100", "2000")], "0");
        // The bill has the line amount as its cost, and the period line has the rest.
        assert_eq!(
            s.db.invoice_profit(&bill.id).unwrap().lines[0]
                .source
                .as_deref(),
            Some("LAST_BUY")
        );
        assert_eq!(
            profit(&s, &bill),
            earned(
                ProfitStatus::Estimated,
                ["200000", "100000", "100000", "50.0"]
            )
        );
        let r = report(&s);
        assert_eq!(period_lines(&r), ["0", "0", charge, off]);
        assert_eq!(r.profit_after_paise, after);

        // Bought by this version, both are in the item cost, and only there.
        let s = shop();
        let cup = item(&s, "Synthetic Cup");
        buy(&s, "new", &[(&cup, "100", "1000")], discount, freight);
        sell(&s, "bill", &[(&cup, "100", "2000")], "0");
        let r = report(&s);
        assert_eq!(r.cost_paise, cost);
        assert_eq!(period_lines(&r), ["0"; 4]);
        assert_eq!(r.profit_after_paise, after);
    }
}

#[test]
fn cancelled_and_imported_bills_are_out_and_an_edit_uses_its_new_lines() {
    let s = shop();
    let cup = stocked(&s, "Synthetic Cup", "100", Some("100"));
    let edited = sell(&s, "edited", &[(&cup, "10", "150")], "0");
    let edited =
        s.db.amend_invoice(AmendInvoiceInput {
            invoice_id: edited.id.clone(),
            expected_revision: edited.revision,
            input: sale(
                &s.customer,
                "2026-12-12",
                "edit",
                &[(&cup, "4", "150")],
                "0",
            ),
            reason: "Synthetic edit".into(),
        })
        .unwrap();
    let cancelled = sell(&s, "cancelled", &[(&cup, "5", "150")], "0");
    cancel(&s, &cancelled);
    let imported = sell(&s, "imported", &[(&cup, "1", "150")], "0");
    let c = Connection::open(&s.path).unwrap();
    c.execute_batch("PRAGMA foreign_keys=OFF;").unwrap();
    c.execute(
        "INSERT INTO imported_invoice_snapshots VALUES(?1,'batch','invoices','old-1','1','active',NULL,'{}',?2)",
        [&imported.id, &"0".repeat(64)],
    )
    .unwrap();

    assert_eq!(
        profit(&s, &edited),
        earned(ProfitStatus::Exact, ["600", "400", "200", "33.3"])
    );
    let out = |status, sale| earned(status, [sale, "-", "-", "-"]);
    assert_eq!(profit(&s, &cancelled), out(ProfitStatus::Cancelled, "750"));
    assert_eq!(profit(&s, &imported), out(ProfitStatus::Imported, "150"));
    let r = report(&s);
    assert_eq!((r.counted_count, r.bill_count, r.imported_count), (1, 1, 1));
    assert_eq!(r.profit_paise, "200");
    let listed: Vec<_> = r.bills.iter().map(|b| b.status).collect();
    assert_eq!(listed, [ProfitStatus::Imported, ProfitStatus::Exact]);
    // Only the bill made here is in a group.
    let parties = report_of(&s.db, ProfitGroup::Party, None, None).rows;
    assert_eq!((parties.len(), parties[0].bill_count), (1, 1));
}

#[test]
fn a_free_bill_has_no_percent_and_bad_input_is_refused() {
    let s = shop();
    let cup = stocked(&s, "Synthetic Cup", "10", Some("100"));
    let free = sell(&s, "free", &[(&cup, "2", "0")], "0");
    assert_eq!(
        profit(&s, &free),
        earned(ProfitStatus::Exact, ["0", "200", "-200", "-"])
    );
    assert!(s.db.invoice_profit("no-such-bill").is_err());
    for (from, to) in [("2026-13-01", "2026-12-31"), ("2026-12-02", "2026-12-01")] {
        let filter = ProfitFilter {
            from_date: Some(from.into()),
            to_date: Some(to.into()),
            group: ProfitGroup::Bill,
        };
        assert!(s.db.profit_report(filter).is_err(), "{from}");
    }
}

//! Purchase bills (#97, spec #48 sections 4, 5 and 12, FIN-14). Synthetic data only;
//! every database lives in a temporary folder.
use rusqlite::{params, Connection};
use std::path::PathBuf;
use xl_billing_core::{infrastructure::sqlite, *};

const START: &str = "2026-11-01";
const U: i64 = 1000;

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
    let path = dir.path().join("purchases.sqlite3");
    let db = Backend::open(&path).unwrap();
    db.save_business(BusinessInput {
        name: "Synthetic Purchase Wholesale".into(),
        address: "".into(),
        phone: "".into(),
    })
    .unwrap();
    let supplier = party(&db, "Synthetic Supplier One", PartyType::Supplier);
    let customer = party(&db, "Synthetic Customer One", PartyType::Customer);
    Shop {
        db,
        path,
        supplier,
        customer,
        _dir: dir,
    }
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

fn opening(s: &Shop, lines: &[(&str, &str, Option<&str>)]) {
    s.db.save_opening_stock(OpeningStockInput {
        idempotency_key: format!("open-{}", lines[0].0),
        start_date: START.into(),
        lines: lines
            .iter()
            .map(|(item, qty, rate)| OpeningStockLine {
                item_id: (*item).into(),
                qty: (*qty).into(),
                cost_rate_paise: rate.map(Into::into),
            })
            .collect(),
    })
    .unwrap();
}

/// (item, packs, qty, rate kind, rate)
type L<'a> = (&'a str, &'a str, &'a str, &'a str, &'a str);

fn bill(supplier: &str, key: &str, date: &str, lines: &[L<'_>]) -> PurchaseInput {
    PurchaseInput {
        idempotency_key: key.into(),
        supplier_id: supplier.into(),
        supplier_bill_no: "".into(),
        bill_date: date.into(),
        due_date: None,
        notes: "Synthetic purchase".into(),
        lines: lines
            .iter()
            .map(|(item, packs, qty, kind, rate)| PurchaseLineInput {
                item_id: (*item).into(),
                packs: (*packs).into(),
                qty: (*qty).into(),
                rate_kind: (*kind).into(),
                rate_paise: (*rate).into(),
            })
            .collect(),
        discount: DiscountInput {
            kind: "AMOUNT".into(),
            value: "0".into(),
        },
        other_charges_label: "".into(),
        other_charges_paise: "".into(),
        round_off_paise: None,
        editor_state: None,
        paid_now: None,
    }
}

fn buy(s: &Shop, key: &str, date: &str, lines: &[L<'_>]) -> PurchaseBill {
    s.db.create_purchase(bill(&s.supplier, key, date, lines))
        .unwrap()
}

fn sale(s: &Shop, key: &str, date: &str, item: &str, qty: &str) -> Invoice {
    s.db.create_invoice(InvoiceInput {
        idempotency_key: key.into(),
        party_id: s.customer.clone(),
        invoice_date: date.into(),
        due_date: None,
        notes: "Synthetic sale".into(),
        lines: vec![LineInput {
            item_id: item.into(),
            packs: "".into(),
            qty: qty.into(),
            rate_paise: "200".into(),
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

fn amend(
    s: &Shop,
    p: &PurchaseBill,
    key: &str,
    date: &str,
    lines: &[L<'_>],
) -> Result<PurchaseBill, String> {
    s.db.amend_purchase(AmendPurchaseInput {
        purchase_id: p.id.clone(),
        expected_revision: p.revision,
        input: bill(&s.supplier, key, date, lines),
        reason: "Synthetic edit".into(),
    })
}

fn cancel(s: &Shop, p: &PurchaseBill, key: &str) -> Result<PurchaseBill, String> {
    s.db.cancel_purchase(CancelPurchaseInput {
        purchase_id: p.id.clone(),
        expected_revision: p.revision,
        idempotency_key: key.into(),
        reason: "Synthetic cancel".into(),
    })
}

fn bin(s: &Shop, p: &PurchaseBill, key: &str) -> Result<PurchaseBinEntry, String> {
    s.db.move_purchase_to_bin(MovePurchaseToBinInput {
        purchase_id: p.id.clone(),
        expected_revision: p.revision,
        idempotency_key: key.into(),
        reason: "Synthetic bin".into(),
    })
}

#[derive(Debug, PartialEq, Eq)]
struct Row {
    kind: String,
    source: String,
    qty: i64,
    value: i64,
    balance_qty: i64,
    balance_value: i64,
}

fn rows(s: &Shop, column: &str, value: &str) -> Vec<Row> {
    Connection::open(&s.path)
        .unwrap()
        .prepare(&format!("SELECT kind,source_type,qty_milli,value_paise,balance_qty_milli,balance_value_paise FROM stock_movements WHERE {column}=?1 ORDER BY seq"))
        .unwrap()
        .query_map([value], |r| {
            Ok(Row {
                kind: r.get(0)?,
                source: r.get(1)?,
                qty: r.get(2)?,
                value: r.get(3)?,
                balance_qty: r.get(4)?,
                balance_value: r.get(5)?,
            })
        })
        .unwrap()
        .map(Result::unwrap)
        .collect()
}

fn row(kind: &str, source: &str, qty: i64, value: i64, bq: i64, bv: i64) -> Row {
    Row {
        kind: kind.into(),
        source: source.into(),
        qty,
        value,
        balance_qty: bq,
        balance_value: bv,
    }
}

fn stock_of(s: &Shop, item: &str) -> ItemStockRow {
    s.db.item_stock()
        .unwrap()
        .rows
        .into_iter()
        .find(|r| r.item_id == item)
        .unwrap()
}

fn count(s: &Shop, sql: &str) -> i64 {
    Connection::open(&s.path)
        .unwrap()
        .query_row(sql, [], |r| r.get(0))
        .unwrap()
}

fn ledger_ok(s: &Shop) {
    let health = s.db.health().unwrap();
    assert_eq!(health.integrity, "ok");
    let c = Connection::open(&s.path).unwrap();
    sqlite::validate_database_version(&c, sqlite::SCHEMA_VERSION).unwrap();
    let leftovers: i64 = c
        .query_row("SELECT count(*) FROM purchase_edit_context", [], |r| {
            r.get(0)
        })
        .unwrap();
    assert_eq!(leftovers, 0);
}

#[test]
fn spec_example_1_totals_and_stock_value_with_freight_and_discount() {
    let s = shop();
    let container = item(&s.db, "Synthetic Container 500ml");
    let foil = item(&s.db, "Synthetic Foil 9in");
    opening(&s, &[(&container, "200", Some("130"))]);
    let mut input = bill(
        &s.supplier,
        "ex1",
        "2026-12-10",
        &[
            (&container, "10", "50", "UNIT", "137"),
            (&foil, "", "12", "UNIT", "4875"),
        ],
    );
    input.supplier_bill_no = "SUP/881".into();
    input.discount = DiscountInput {
        kind: "PERCENT".into(),
        value: "2".into(),
    };
    input.other_charges_label = "Freight".into();
    input.other_charges_paise = "15000".into();
    let preview = s.db.preview_purchase(input.clone()).unwrap();
    assert_eq!(preview.total_paise, "139500");
    assert_eq!(count(&s, "SELECT count(*) FROM purchase_series"), 0);

    let p = s.db.create_purchase(input.clone()).unwrap();
    assert_eq!(p.purchase_number, "PUR/2026-27/000001");
    assert_eq!(
        (
            p.lines[0].amount_paise.as_str(),
            p.lines[0].final_qty.as_str(),
            p.lines[1].amount_paise.as_str()
        ),
        ("68500", "500", "58500")
    );
    assert_eq!(p.subtotal_paise, "127000");
    assert_eq!(p.discount_paise, "2540");
    assert_eq!(p.other_charges_paise, "15000");
    assert_eq!(p.round_off_paise, "40");
    assert_eq!(p.total_paise, "139500");
    assert_eq!(
        (p.paid_paise.as_str(), p.to_pay_paise.as_str()),
        ("0", "139500")
    );
    assert_eq!(p.supplier_bill_no.as_deref(), Some("SUP/881"));
    assert_eq!(p.status, "ACTIVE");

    // Owner answer 3A (#242): discount and freight are shared into stock value, round-off is not.
    assert_eq!(
        rows(&s, "source_id", &p.id),
        vec![
            row("PURCHASE", "PURCHASE", 500 * U, 75_221, 700 * U, 101_221),
            row("PURCHASE", "PURCHASE", 12 * U, 64_239, 12 * U, 64_239),
        ]
    );
    let c = stock_of(&s, &container);
    assert_eq!((c.qty.as_str(), c.value_paise.as_str()), ("700", "101221"));
    assert_eq!(c.unit_cost_millipaise.as_deref(), Some("144601"));
    assert_eq!(c.purchase_rate_paise.as_deref(), Some("137"));
    assert_eq!(stock_of(&s, &foil).value_paise, "64239");
    assert_eq!(
        stock_of(&s, &foil).purchase_rate_paise.as_deref(),
        Some("4875")
    );

    // Replay: same key and data returns the same bill; different data is refused.
    assert_eq!(s.db.create_purchase(input.clone()).unwrap(), p);
    let mut other = input.clone();
    other.notes = "changed".into();
    assert!(s.db.create_purchase(other).is_err());
    assert_eq!(count(&s, "SELECT count(*) FROM purchase_bills"), 1);
    assert_eq!(
        count(
            &s,
            "SELECT count(*) FROM audit_events WHERE action='PURCHASE_SAVED'"
        ),
        1
    );
    let detail = s.db.get_purchase(&p.id).unwrap();
    assert!(detail.stock_posted && detail.bin_entry.is_none());
    assert_eq!(detail.revisions.len(), 1);
    assert_eq!(detail.revisions[0].action, "SAVED");
    assert_eq!(detail.revisions[0].purchase, p);
    ledger_ok(&s);
}

#[test]
fn pack_rate_line_is_packs_times_pack_rate() {
    let s = shop();
    let container = item(&s.db, "Synthetic Container");
    opening(&s, &[(&container, "0", Some("100"))]);
    let p = buy(
        &s,
        "pack",
        "2026-12-01",
        &[(&container, "10", "50", "PACK", "6850")],
    );
    assert_eq!(p.lines[0].rate_kind, "PACK");
    assert_eq!(p.lines[0].amount_paise, "68500");
    assert_eq!(p.lines[0].unit_rate_paise, "137");
    assert_eq!(p.total_paise, "68500");
    assert_eq!(stock_of(&s, &container).value_paise, "68500");
    assert_eq!(
        stock_of(&s, &container).purchase_rate_paise.as_deref(),
        Some("137")
    );
    // A pack rate needs Packs; an unknown rate type is refused.
    let err =
        s.db.create_purchase(bill(
            &s.supplier,
            "pack-open",
            "2026-12-01",
            &[(&container, "", "50", "PACK", "6850")],
        ))
        .unwrap_err();
    assert!(err.contains("pack rate needs Packs"), "{err}");
    assert!(s
        .db
        .create_purchase(bill(
            &s.supplier,
            "box",
            "2026-12-01",
            &[(&container, "1", "1", "BOX", "1")],
        ))
        .is_err());
    // Rate history (Alt+Down): newest first, at most 5.
    for n in 0..6 {
        buy(
            &s,
            &format!("h{n}"),
            &format!("2026-12-0{}", n + 2),
            &[(&container, "", "1", "UNIT", &format!("{}", 140 + n))],
        );
    }
    let rates = s.db.item_purchase_rates(&container).unwrap();
    assert_eq!(rates.last_rate_paise.as_deref(), Some("145"));
    assert_eq!(rates.history.len(), 5);
    assert_eq!(rates.history[0].bill_date, "2026-12-07");
    assert_eq!(rates.history[4].unit_rate_paise, "141");
}

#[test]
fn financial_year_numbers_and_failed_saves_use_no_number() {
    let s = shop();
    let i = item(&s.db, "Synthetic Cup");
    let customer_only = s.customer.clone();
    assert_eq!(
        s.db.preview_purchase_number("2026-12-01").unwrap(),
        "PUR/2026-27/000001"
    );
    assert_eq!(
        buy(&s, "a", "2026-12-01", &[(&i, "", "1", "UNIT", "10")]).purchase_number,
        "PUR/2026-27/000001"
    );
    assert_eq!(
        buy(&s, "b", "2027-03-31", &[(&i, "", "1", "UNIT", "10")]).purchase_number,
        "PUR/2026-27/000002"
    );
    // Failures before or after numbering consume no number.
    assert!(s
        .db
        .create_purchase(bill(
            &customer_only,
            "c1",
            "2026-12-02",
            &[(&i, "", "1", "UNIT", "10")]
        ))
        .is_err());
    assert!(s
        .db
        .create_purchase(bill(
            &s.supplier,
            "c2",
            "2026-12-02",
            &[(&i, "", "0", "UNIT", "10")]
        ))
        .is_err());
    let c = Connection::open(&s.path).unwrap();
    c.execute_batch("CREATE TRIGGER synthetic_late_failure BEFORE INSERT ON purchase_revisions BEGIN SELECT RAISE(ABORT,'Synthetic late failure'); END;").unwrap();
    assert!(s
        .db
        .create_purchase(bill(
            &s.supplier,
            "c3",
            "2026-12-02",
            &[(&i, "", "1", "UNIT", "10")]
        ))
        .is_err());
    c.execute_batch("DROP TRIGGER synthetic_late_failure;")
        .unwrap();
    assert_eq!(count(&s, "SELECT count(*) FROM purchase_bills"), 2);
    assert_eq!(count(&s, "SELECT count(*) FROM purchase_lines"), 2);
    assert_eq!(
        s.db.preview_purchase_number("2026-12-02").unwrap(),
        "PUR/2026-27/000003"
    );
    assert_eq!(
        buy(&s, "c3", "2026-12-02", &[(&i, "", "1", "UNIT", "10")]).purchase_number,
        "PUR/2026-27/000003"
    );
    // April starts a new financial year at 000001.
    assert_eq!(
        buy(&s, "d", "2027-04-01", &[(&i, "", "1", "UNIT", "10")]).purchase_number,
        "PUR/2027-28/000001"
    );
    assert_eq!(
        buy(&s, "e", "2027-03-30", &[(&i, "", "1", "UNIT", "10")]).purchase_number,
        "PUR/2026-27/000004"
    );
    // Numbers never move back.
    assert!(c
        .execute("UPDATE purchase_series SET next_sequence=1", [])
        .is_err());
    assert!(c.execute("DELETE FROM purchase_series", []).is_err());
}

#[test]
fn duplicate_supplier_bill_no_is_refused_per_supplier_per_year() {
    let s = shop();
    let i = item(&s.db, "Synthetic Plate");
    let second = party(&s.db, "Synthetic Supplier Two", PartyType::Both);
    let with_no = |supplier: &str, key: &str, date: &str, no: &str| {
        let mut input = bill(supplier, key, date, &[(&i, "", "1", "UNIT", "10")]);
        input.supplier_bill_no = no.into();
        s.db.create_purchase(input)
    };
    let first = with_no(&s.supplier, "1", "2026-12-01", "INV-12 A").unwrap();
    let err = with_no(&s.supplier, "2", "2026-12-05", " inv-12a ").unwrap_err();
    assert!(
        err.contains("already saved") && err.contains("PUR/2026-27/000001"),
        "{err}"
    );
    // Another supplier, another financial year and blank numbers are fine.
    with_no(&second, "3", "2026-12-05", "INV-12 A").unwrap();
    with_no(&s.supplier, "4", "2027-04-02", "INV-12 A").unwrap();
    with_no(&s.supplier, "5", "2026-12-05", "").unwrap();
    with_no(&s.supplier, "6", "2026-12-05", "   ").unwrap();
    // An edit cannot create a duplicate either.
    let other = with_no(&s.supplier, "7", "2026-12-06", "INV-13").unwrap();
    let mut edit = bill(
        &s.supplier,
        "7-edit",
        "2026-12-06",
        &[(&i, "", "1", "UNIT", "10")],
    );
    edit.supplier_bill_no = "inv-12 a".into();
    let err =
        s.db.amend_purchase(AmendPurchaseInput {
            purchase_id: other.id.clone(),
            expected_revision: 1,
            input: edit.clone(),
            reason: "Synthetic".into(),
        })
        .unwrap_err();
    assert!(err.contains("already saved"), "{err}");
    // Keeping its own number on edit is fine; after cancelling the first bill it can be re-entered.
    edit.supplier_bill_no = "INV-13".into();
    s.db.amend_purchase(AmendPurchaseInput {
        purchase_id: other.id,
        expected_revision: 1,
        input: edit,
        reason: "Synthetic".into(),
    })
    .unwrap();
    cancel(&s, &first, "cancel-first").unwrap();
    with_no(&s.supplier, "8", "2026-12-07", "INV-12A").unwrap();
    // The database refuses an active duplicate even without Rust.
    let c = Connection::open(&s.path).unwrap();
    let err = c
        .execute_batch("INSERT INTO purchase_bills(id,business_id,supplier_id,series_id,financial_year,purchase_number,supplier_bill_no,supplier_bill_key,idempotency_key,request_hash,bill_date,subtotal_paise,discount_kind,discount_value,discount_paise,total_paise,supplier_name_snapshot,supplier_phone_snapshot,supplier_address_snapshot,created_at,updated_at) SELECT 'raw',business_id,supplier_id,series_id,financial_year,'PUR/2026-27/999999',supplier_bill_no,supplier_bill_key,'raw-key','h',bill_date,0,'AMOUNT','0',0,0,'x','','','t','t' FROM purchase_bills WHERE supplier_bill_key='inv-12a' AND status='ACTIVE' AND financial_year='2026-27' AND supplier_id=(SELECT supplier_id FROM purchase_bills WHERE idempotency_key='8')")
        .unwrap_err()
        .to_string();
    assert!(err.contains("UNIQUE"), "{err}");
}

#[test]
fn only_supplier_or_both_parties_can_supply() {
    let s = shop();
    let i = item(&s.db, "Synthetic Spoon");
    let input = bill(
        &s.customer,
        "c",
        "2026-12-01",
        &[(&i, "", "1", "UNIT", "10")],
    );
    let err = s.db.preview_purchase(input.clone()).unwrap_err();
    assert!(err.contains("is a Customer"), "{err}");
    assert!(s.db.create_purchase(input).is_err());
    let both = party(&s.db, "Synthetic Both", PartyType::Both);
    s.db.create_purchase(bill(
        &both,
        "b",
        "2026-12-01",
        &[(&i, "", "1", "UNIT", "10")],
    ))
    .unwrap();
    assert_eq!(count(&s, "SELECT count(*) FROM purchase_series"), 1);
}

#[test]
fn edit_reverses_old_rows_and_posts_new_ones() {
    let s = shop();
    let i = item(&s.db, "Synthetic Bowl");
    opening(&s, &[(&i, "0", Some("100"))]);
    let p = buy(&s, "p", "2026-12-01", &[(&i, "", "10", "UNIT", "100")]);
    let after = amend(
        &s,
        &p,
        "edit-1",
        "2026-12-02",
        &[(&i, "", "12", "UNIT", "110")],
    )
    .unwrap();
    // Auto round-off to the rupee changes To pay only; stock still gets the line amount 1,320.
    assert_eq!(
        (
            after.revision,
            after.round_off_paise.as_str(),
            after.total_paise.as_str()
        ),
        (2, "-20", "1300")
    );
    assert_eq!(after.purchase_number, p.purchase_number);
    assert_eq!(
        rows(&s, "source_id", &p.id),
        vec![
            row("PURCHASE", "PURCHASE", 10 * U, 1000, 10 * U, 1000),
            row("PURCHASE_REVERSAL", "PURCHASE", -10 * U, -1000, 0, 0),
            row("PURCHASE", "PURCHASE", 12 * U, 1320, 12 * U, 1320),
        ]
    );
    assert_eq!(stock_of(&s, &i).purchase_rate_paise.as_deref(), Some("110"));
    // Replay is safe; reused key with other data, stale revision, supplier or FY change are refused.
    assert_eq!(
        s.db.amend_purchase(AmendPurchaseInput {
            purchase_id: p.id.clone(),
            expected_revision: 1,
            input: bill(
                &s.supplier,
                "edit-1",
                "2026-12-02",
                &[(&i, "", "12", "UNIT", "110")]
            ),
            reason: "Synthetic edit".into(),
        })
        .unwrap(),
        after
    );
    assert!(amend(
        &s,
        &p,
        "edit-1",
        "2026-12-02",
        &[(&i, "", "13", "UNIT", "110")]
    )
    .is_err());
    let stale = amend(
        &s,
        &p,
        "edit-2",
        "2026-12-02",
        &[(&i, "", "13", "UNIT", "110")],
    )
    .unwrap_err();
    assert!(stale.contains("reload"), "{stale}");
    let other = party(&s.db, "Synthetic Supplier Three", PartyType::Supplier);
    let moved =
        s.db.amend_purchase(AmendPurchaseInput {
            purchase_id: p.id.clone(),
            expected_revision: 2,
            input: bill(
                &other,
                "edit-3",
                "2026-12-02",
                &[(&i, "", "13", "UNIT", "110")],
            ),
            reason: "Synthetic".into(),
        })
        .unwrap_err();
    assert!(moved.contains("supplier and the financial year"), "{moved}");
    assert!(amend(
        &s,
        &after,
        "edit-4",
        "2027-04-01",
        &[(&i, "", "13", "UNIT", "110")]
    )
    .is_err());
    let no_reason = s.db.amend_purchase(AmendPurchaseInput {
        purchase_id: p.id.clone(),
        expected_revision: 2,
        input: bill(
            &s.supplier,
            "edit-5",
            "2026-12-02",
            &[(&i, "", "13", "UNIT", "110")],
        ),
        reason: "  ".into(),
    });
    assert!(no_reason.is_err());
    assert_eq!(rows(&s, "source_id", &p.id).len(), 3);
    let detail = s.db.get_purchase(&p.id).unwrap();
    assert_eq!(
        detail
            .revisions
            .iter()
            .map(|r| (r.revision, r.action.as_str()))
            .collect::<Vec<_>>(),
        vec![(1, "SAVED"), (2, "AMENDED")]
    );
    assert_eq!(detail.revisions[0].purchase, p);
    // The database refuses direct changes outside an edit.
    let c = Connection::open(&s.path).unwrap();
    assert!(c
        .execute("UPDATE purchase_bills SET notes='x'", [])
        .is_err());
    assert!(c.execute("DELETE FROM purchase_bills", []).is_err());
    assert!(c.execute("DELETE FROM purchase_lines", []).is_err());
    assert!(c
        .execute("UPDATE purchase_lines SET rate_paise=1", [])
        .is_err());
    assert!(c.execute("DELETE FROM purchase_revisions", []).is_err());
    ledger_ok(&s);
}

#[test]
fn editing_a_sold_typo_purchase_posts_normalising_adjustments() {
    // Opening 10 @ ₹1; a typo purchase 10 @ ₹100; 15 sold; the rate is then fixed to ₹1.
    let s = shop();
    let i = item(&s.db, "Synthetic Typo Item");
    opening(&s, &[(&i, "10", Some("100"))]);
    let p = buy(&s, "typo", "2026-12-01", &[(&i, "", "10", "UNIT", "10000")]);
    let sold = sale(&s, "sale", "2026-12-02", &i, "15");
    let sale_rows = rows(&s, "source_id", &sold.id);
    assert_eq!(
        sale_rows,
        vec![row("SALE", "INVOICE", -15 * U, -75_750, 5 * U, 25_250)]
    );
    amend(
        &s,
        &p,
        "fix",
        "2026-12-01",
        &[(&i, "", "10", "UNIT", "100")],
    )
    .unwrap();
    assert_eq!(
        rows(&s, "source_id", &p.id),
        vec![
            row("PURCHASE", "PURCHASE", 10 * U, 100_000, 20 * U, 101_000),
            row(
                "PURCHASE_REVERSAL",
                "PURCHASE",
                -10 * U,
                -100_000,
                -5 * U,
                -74_750
            ),
            row("COST_ADJUSTMENT", "PURCHASE", 0, 49_500, -5 * U, -25_250),
            row("PURCHASE", "PURCHASE", 10 * U, 1000, 5 * U, -24_250),
            row("COST_ADJUSTMENT", "PURCHASE", 0, 24_750, 5 * U, 500),
        ]
    );
    // The old sale keeps its frozen cost; item stock equals the ledger.
    assert_eq!(rows(&s, "source_id", &sold.id), sale_rows);
    let st = stock_of(&s, &i);
    assert_eq!((st.qty.as_str(), st.value_paise.as_str()), ("5", "500"));
    ledger_ok(&s);
}

#[test]
fn cancel_and_bin_reverse_stock_exactly_once_and_retry_safely() {
    let s = shop();
    let i = item(&s.db, "Synthetic Glass");
    opening(&s, &[(&i, "5", Some("100"))]);
    let older = buy(&s, "older", "2026-12-01", &[(&i, "", "10", "UNIT", "90")]);
    let p = buy(&s, "p", "2026-12-03", &[(&i, "", "10", "UNIT", "120")]);
    assert_eq!(stock_of(&s, &i).purchase_rate_paise.as_deref(), Some("120"));
    let cancelled = cancel(&s, &p, "cancel").unwrap();
    assert_eq!(
        (cancelled.status.as_str(), cancelled.revision),
        ("CANCELLED", 2)
    );
    // Last buy rate falls back to the newest active purchase.
    assert_eq!(stock_of(&s, &i).purchase_rate_paise.as_deref(), Some("90"));
    assert_eq!(cancel(&s, &p, "cancel").unwrap(), cancelled);
    assert!(cancel(&s, &cancelled, "cancel-again").is_err());
    assert!(amend(
        &s,
        &cancelled,
        "edit-cancelled",
        "2026-12-03",
        &[(&i, "", "1", "UNIT", "1")]
    )
    .is_err());
    assert_eq!(
        rows(&s, "source_id", &p.id),
        vec![
            row("PURCHASE", "PURCHASE", 10 * U, 1200, 25 * U, 2600),
            row(
                "PURCHASE_REVERSAL",
                "PURCHASE",
                -10 * U,
                -1200,
                15 * U,
                1400
            ),
        ]
    );
    // Move-to-bin: cancel + bin entry in one step; a retry returns the same entry.
    let entry = bin(&s, &older, "bin").unwrap();
    assert_eq!(entry.purchase_number, older.purchase_number);
    assert_eq!(entry.total_paise, "900");
    assert_eq!(bin(&s, &older, "bin").unwrap(), entry);
    assert!(bin(&s, &cancelled, "bin-cancelled").is_err());
    assert_eq!(rows(&s, "source_id", &older.id).len(), 2);
    assert_eq!(stock_of(&s, &i).qty, "5");
    assert_eq!(stock_of(&s, &i).value_paise, "500");
    assert!(stock_of(&s, &i).purchase_rate_paise.is_none());
    let detail = s.db.get_purchase(&older.id).unwrap();
    assert_eq!(detail.bin_entry, Some(entry));
    assert_eq!(detail.purchase.status, "CANCELLED");
    assert_eq!(
        count(&s, "SELECT count(*) FROM audit_events WHERE action IN ('PURCHASE_CANCELLED','PURCHASE_MOVED_TO_BIN')"),
        3
    );
    // The database refuses a second reversal, a bin entry without a matching cancel, and bin edits.
    let c = Connection::open(&s.path).unwrap();
    assert!(c
        .execute("UPDATE purchase_bin_entries SET reason='x'", [])
        .is_err());
    assert!(c.execute("DELETE FROM purchase_bin_entries", []).is_err());
    let fake = c.execute(
        "INSERT INTO purchase_bin_entries(id,business_id,purchase_id,deleted_at,reason,idempotency_key,request_hash,original_snapshot_json,original_snapshot_hash,bill_date,purchase_number,supplier_name,total_paise) SELECT '00000000-0000-0000-0000-000000000000',business_id,id,'2026-12-03T00:00:00.000Z','x','k',?1,'{}',?1,bill_date,purchase_number,supplier_name_snapshot,'1200' FROM purchase_bills WHERE id=?2",
        params!["0".repeat(64), p.id],
    );
    assert!(fake.is_err());
    let list =
        s.db.list_purchases(PurchaseFilter {
            supplier_id: None,
            from_date: None,
            to_date: None,
            status: Some("CANCELLED".into()),
            search: None,
            offset: 0,
            limit: 10,
        })
        .unwrap();
    assert_eq!(list.total_rows, 2);
    assert_eq!(list.active_total_paise, "0");
    assert!(list.rows.iter().any(|r| r.in_bin) && list.rows.iter().any(|r| !r.in_bin));
    ledger_ok(&s);
}

#[test]
fn purchase_into_negative_stock_posts_the_example_3_adjustment() {
    let s = shop();
    let i = item(&s.db, "Synthetic Packet");
    opening(&s, &[(&i, "30", Some("120"))]);
    sale(&s, "short", "2026-11-10", &i, "50");
    let p = buy(&s, "fill", "2026-11-12", &[(&i, "", "100", "UNIT", "130")]);
    assert_eq!(
        rows(&s, "source_id", &p.id),
        vec![
            row("PURCHASE", "PURCHASE", 100 * U, 13_000, 80 * U, 10_600),
            row("COST_ADJUSTMENT", "PURCHASE", 0, -200, 80 * U, 10_400),
        ]
    );
    let st = stock_of(&s, &i);
    assert_eq!((st.qty.as_str(), st.value_paise.as_str()), ("80", "10400"));
    assert_eq!(st.unit_cost_millipaise.as_deref(), Some("130000"));
    let page =
        s.db.item_stock_movements(StockMovementFilter {
            item_id: i.clone(),
            offset: 0,
            limit: 2,
        })
        .unwrap();
    assert_eq!(page.rows[0].kind, "COST_ADJUSTMENT");
    assert_eq!(page.rows[0].source_reference, p.purchase_number);
    assert!(page.rows[0].reason.contains("negative stock"));
    ledger_ok(&s);
}

#[test]
fn purchases_outside_stock_post_nothing() {
    let s = shop();
    let i = item(&s.db, "Synthetic Lid");
    let other = item(&s.db, "Synthetic Straw");
    // Before stock started: saved, numbered, rate kept, no stock rows.
    let early = buy(&s, "early", "2026-11-20", &[(&i, "", "10", "UNIT", "50")]);
    assert_eq!(count(&s, "SELECT count(*) FROM stock_movements"), 0);
    assert_eq!(stock_of(&s, &i).purchase_rate_paise.as_deref(), Some("50"));
    assert!(!s.db.get_purchase(&early.id).unwrap().stock_posted);
    std::thread::sleep(std::time::Duration::from_millis(5));
    opening(&s, &[(&i, "10", Some("50")), (&other, "1", Some("10"))]);
    // Saved before stock started: an edit or cancel later still posts nothing.
    let edited = amend(
        &s,
        &early,
        "early-edit",
        "2026-11-20",
        &[(&i, "", "12", "UNIT", "50")],
    )
    .unwrap();
    cancel(&s, &edited, "early-cancel").unwrap();
    assert_eq!(rows(&s, "source_id", &early.id), vec![]);
    // Dated before the stock start date: saved, posts nothing.
    let backdated = buy(&s, "back", "2026-10-31", &[(&other, "", "3", "UNIT", "10")]);
    assert_eq!(rows(&s, "source_id", &backdated.id), vec![]);
    assert!(!s.db.get_purchase(&backdated.id).unwrap().stock_posted);
    // On the start date it posts.
    let on_start = buy(&s, "on", START, &[(&other, "", "3", "UNIT", "10")]);
    assert_eq!(rows(&s, "source_id", &on_start.id).len(), 1);
    // An edit that moves a posted bill before the start date takes its stock back out.
    amend(
        &s,
        &on_start,
        "on-edit",
        "2026-10-30",
        &[(&other, "", "3", "UNIT", "10")],
    )
    .unwrap();
    assert_eq!(rows(&s, "source_id", &on_start.id).len(), 2);
    assert_eq!(stock_of(&s, &other).qty, "1");
    ledger_ok(&s);
}

#[test]
fn mixed_sequence_keeps_item_stock_equal_to_the_ledger() {
    let s = shop();
    let a = item(&s.db, "Synthetic Mixed A");
    let b = item(&s.db, "Synthetic Mixed B");
    opening(&s, &[(&a, "20", Some("100")), (&b, "0", Some("50"))]);
    let p1 = buy(
        &s,
        "p1",
        "2026-11-05",
        &[(&a, "2", "10", "PACK", "1100"), (&b, "", "7", "UNIT", "55")],
    );
    sale(&s, "s1", "2026-11-06", &a, "35");
    sale(&s, "s2", "2026-11-06", &b, "9");
    let p2 = buy(&s, "p2", "2026-11-07", &[(&b, "", "10", "UNIT", "60")]);
    let p1 = amend(
        &s,
        &p1,
        "p1-edit",
        "2026-11-05",
        &[(&a, "3", "10", "PACK", "1000")],
    )
    .unwrap();
    let p3 = buy(
        &s,
        "p3",
        "2026-11-08",
        &[(&a, "", "4", "UNIT", "95"), (&b, "", "1", "UNIT", "0")],
    );
    cancel(&s, &p2, "p2-cancel").unwrap();
    s.db.adjust_stock(StockAdjustInput {
        idempotency_key: "adj".into(),
        item_id: a.clone(),
        counted_qty: "10".into(),
        cost_rate_paise: None,
        reason: "DAMAGED".into(),
        note: "".into(),
    })
    .unwrap();
    bin(&s, &p3, "p3-bin").unwrap();
    amend(
        &s,
        &p1,
        "p1-edit-2",
        "2026-11-05",
        &[(&a, "", "1", "UNIT", "1"), (&b, "", "2", "UNIT", "70")],
    )
    .unwrap();
    let c = Connection::open(&s.path).unwrap();
    for id in [&a, &b] {
        let (q, v): (i64, i64) = c
            .query_row(
                "SELECT sum(qty_milli),sum(value_paise) FROM stock_movements WHERE item_id=?1",
                [id],
                |r| Ok((r.get(0)?, r.get(1)?)),
            )
            .unwrap();
        let (cq, cv): (i64, i64) = c
            .query_row(
                "SELECT qty_milli,value_paise FROM item_stock WHERE item_id=?1",
                [id],
                |r| Ok((r.get(0)?, r.get(1)?)),
            )
            .unwrap();
        assert_eq!((q, v), (cq, cv));
    }
    // Each active PURCHASE row belongs to an active bill line; cancelled bills have none left.
    let orphans: i64 = c
        .query_row(
            "SELECT count(*) FROM stock_movements m JOIN purchase_bills b ON b.id=m.source_id WHERE m.kind='PURCHASE' AND b.status='CANCELLED' AND NOT EXISTS(SELECT 1 FROM stock_movements r WHERE r.reverses_id=m.id)",
            [],
            |r| r.get(0),
        )
        .unwrap();
    assert_eq!(orphans, 0);
    ledger_ok(&s);
}

#[test]
fn party_with_purchases_cannot_become_customer_only() {
    let s = shop();
    let i = item(&s.db, "Synthetic Tray");
    let update = |id: &str, name: &str, t: PartyType| {
        s.db.update_party(PartyUpdateInput {
            party_id: id.into(),
            name: name.into(),
            phone: "".into(),
            address: "".into(),
            city: "".into(),
            party_type: Some(t),
        })
    };
    // No purchases yet: a supplier may still become a customer.
    let spare = party(&s.db, "Synthetic Spare Supplier", PartyType::Supplier);
    update(&spare, "Synthetic Spare Supplier", PartyType::Customer).unwrap();
    buy(&s, "p", "2026-12-01", &[(&i, "", "1", "UNIT", "10")]);
    let err = update(&s.supplier, "Synthetic Supplier One", PartyType::Customer).unwrap_err();
    assert!(err.contains("purchase bills"), "{err}");
    update(&s.supplier, "Synthetic Supplier One", PartyType::Both).unwrap();
    assert!(update(&s.supplier, "Synthetic Supplier One", PartyType::Customer).is_err());
}

#[test]
fn list_search_and_drafts() {
    let s = shop();
    let i = item(&s.db, "Synthetic Napkin");
    let second = party(&s.db, "Synthetic Supplier Four", PartyType::Supplier);
    let mut input = bill(
        &s.supplier,
        "l1",
        "2026-12-01",
        &[(&i, "", "1", "UNIT", "100")],
    );
    input.supplier_bill_no = "AB 77".into();
    s.db.create_purchase(input).unwrap();
    s.db.create_purchase(bill(
        &second,
        "l2",
        "2026-12-03",
        &[(&i, "", "2", "UNIT", "100")],
    ))
    .unwrap();
    let filter =
        |search: Option<&str>, supplier: Option<&str>, from: Option<&str>| PurchaseFilter {
            supplier_id: supplier.map(Into::into),
            from_date: from.map(Into::into),
            to_date: None,
            status: None,
            search: search.map(Into::into),
            offset: 0,
            limit: 50,
        };
    let all = s.db.list_purchases(filter(None, None, None)).unwrap();
    assert_eq!(all.total_rows, 2);
    assert_eq!(all.active_total_paise, "300");
    assert_eq!(all.rows[0].bill_date, "2026-12-03");
    assert_eq!(all.rows[1].supplier_bill_no.as_deref(), Some("AB 77"));
    assert_eq!(all.rows[1].line_count, 1);
    let by_bill =
        s.db.list_purchases(filter(Some("ab77"), None, None))
            .unwrap();
    assert_eq!(by_bill.rows.len(), 1);
    let by_number =
        s.db.list_purchases(filter(Some("pur/2026-27/000002"), None, None))
            .unwrap();
    assert_eq!(by_number.rows[0].supplier_id, second);
    assert_eq!(
        s.db.list_purchases(filter(None, Some(&second), None))
            .unwrap()
            .total_rows,
        1
    );
    assert_eq!(
        s.db.list_purchases(filter(None, None, Some("2026-12-02")))
            .unwrap()
            .total_rows,
        1
    );
    assert!(s
        .db
        .list_purchases(PurchaseFilter {
            limit: 0,
            ..filter(None, None, None)
        })
        .is_err());
    assert!(s
        .db
        .list_purchases(PurchaseFilter {
            status: Some("PAID".into()),
            ..filter(None, None, None)
        })
        .is_err());

    // Drafts: own singleton, separate from the sale draft; a saved bill never returns as a draft.
    let mut draft = bill(
        &s.supplier,
        "draft-key",
        "2026-12-04",
        &[(&i, "", "abc", "UNIT", "")],
    );
    draft.editor_state = Some(serde_json::json!({"rate": "1.5"}));
    s.db.save_purchase_draft(draft.clone()).unwrap();
    assert_eq!(s.db.purchase_draft().unwrap(), Some(draft));
    assert!(s.db.bootstrap().unwrap().draft.is_none());
    let mut ready = bill(
        &s.supplier,
        "draft-key",
        "2026-12-04",
        &[(&i, "", "1", "UNIT", "10")],
    );
    s.db.save_purchase_draft(ready.clone()).unwrap();
    ready.editor_state = Some(serde_json::json!({"anything": true}));
    s.db.create_purchase(ready.clone()).unwrap();
    assert_eq!(s.db.purchase_draft().unwrap(), None);
    s.db.save_purchase_draft(ready).unwrap();
    assert_eq!(s.db.purchase_draft().unwrap(), None);
    s.db.save_purchase_draft(bill(&s.supplier, "next", "2026-12-04", &[]))
        .unwrap();
    assert!(s.db.purchase_draft().unwrap().is_some());
    s.db.clear_purchase_draft().unwrap();
    assert_eq!(s.db.purchase_draft().unwrap(), None);
}

const SCHEMA_THIRTEEN: &[&str] = &[
    include_str!("../migrations/0001_core.sql"),
    include_str!("../migrations/0002_finance.sql"),
    include_str!("../migrations/0003_party_city.sql"),
    include_str!("../migrations/0004_legacy_openings.sql"),
    include_str!("../migrations/0005_unified_legacy.sql"),
    include_str!("../migrations/0006_manual_openings.sql"),
    include_str!("../migrations/0007_numbering.sql"),
    include_str!("../migrations/0008_sales_column_widths.sql"),
    include_str!("../migrations/0009_invoice_print_options.sql"),
    include_str!("../migrations/0010_recycle_bin.sql"),
    include_str!("../migrations/0011_invoice_recycle_bin.sql"),
    include_str!("../migrations/0012_party_type.sql"),
    include_str!("../migrations/0013_stock.sql"),
];

fn table_rows(c: &Connection, table: &str) -> Vec<String> {
    let mut s = c
        .prepare(&format!("SELECT * FROM {table} ORDER BY rowid"))
        .unwrap();
    let columns = s.column_count();
    s.query_map([], |r| {
        Ok((0..columns)
            .map(|i| format!("{:?}", r.get_ref(i).unwrap()))
            .collect::<Vec<_>>()
            .join("|"))
    })
    .unwrap()
    .map(Result::unwrap)
    .collect()
}

#[test]
fn schema_thirteen_upgrade_keeps_existing_data() {
    let dir = tempfile::tempdir().unwrap();
    let path = dir.path().join("schema-thirteen.sqlite3");
    let mut c = Connection::open(&path).unwrap();
    c.execute_batch("CREATE TABLE schema_migrations (version INTEGER PRIMARY KEY, checksum TEXT NOT NULL, applied_at TEXT NOT NULL);").unwrap();
    let tx = c.transaction().unwrap();
    for (index, sql) in SCHEMA_THIRTEEN.iter().enumerate() {
        tx.execute_batch(sql).unwrap();
        tx.execute(
            "INSERT INTO schema_migrations VALUES(?1,?2,'2026-12-01T00:00:00.000Z')",
            params![index as i64 + 1, sqlite::checksum(sql.as_bytes())],
        )
        .unwrap();
    }
    tx.execute_batch("
        INSERT INTO businesses(id,name,created_at,updated_at) VALUES('b','Synthetic Thirteen','2026-12-01','2026-12-01');
        INSERT INTO parties(id,business_id,name,party_type,created_at,updated_at) VALUES('p','b','Synthetic Old Supplier','SUPPLIER','2026-12-01','2026-12-01');
        INSERT INTO items(id,business_id,name,unit,sale_rate_paise,qty_precision,created_at,updated_at,purchase_rate_paise) VALUES('i','b','Synthetic Old Item','pcs',500,0,'2026-12-01','2026-12-01',321);
        INSERT INTO stock_settings VALUES('b','2026-11-01','2026-11-01T00:00:00.000Z','2026-11-01T00:00:00.000Z');
        INSERT INTO stock_corrections VALUES('o','b','OPENING',NULL,'2026-11-01','Opening stock','2026-11-01T00:00:00.000Z');
        INSERT INTO stock_correction_lines VALUES('o',0,'i',5000,100000);
        INSERT INTO stock_movements(id,business_id,item_id,seq,business_date,kind,source_type,source_id,source_revision,source_position,qty_milli,value_paise,cost_status,balance_qty_milli,balance_value_paise,balance_unit_cost_millipaise,balance_cost_missing,created_at)
          VALUES('m','b','i',1,'2026-11-01','OPENING','STOCK_CORRECTION','o',1,0,5000,500,'EXACT',5000,500,100000,0,'2026-11-01T00:00:00.000Z');
        INSERT INTO item_stock VALUES('i','b',5000,500,100000,0,1,'2026-11-01T00:00:00.000Z');
    ").unwrap();
    tx.commit().unwrap();
    sqlite::validate_database_version(&c, 13).unwrap();
    let tables = [
        "businesses",
        "parties",
        "items",
        "stock_settings",
        "stock_movements",
        "item_stock",
        "stock_corrections",
    ];
    let before: Vec<_> = tables.iter().map(|t| table_rows(&c, t)).collect();
    drop(c);

    let db = Backend::open(&path).unwrap();
    assert_eq!(db.health().unwrap().schema_version, sqlite::SCHEMA_VERSION);
    let c = Connection::open(&path).unwrap();
    for (table, rows) in tables.iter().zip(&before) {
        // Migration 0017 adds two empty columns to items.
        let added = if *table == "items" { "|Null|Null" } else { "" };
        let rows: Vec<_> = rows.iter().map(|row| format!("{row}{added}")).collect();
        assert_eq!(table_rows(&c, table), rows, "{table}");
    }
    for table in [
        "purchase_series",
        "purchase_bills",
        "purchase_lines",
        "purchase_revisions",
        "purchase_operations",
        "purchase_edit_context",
        "purchase_drafts",
        "purchase_bin_entries",
    ] {
        let n: i64 = c
            .query_row(&format!("SELECT count(*) FROM {table}"), [], |r| r.get(0))
            .unwrap();
        assert_eq!(n, 0, "{table}");
    }
    assert!(dir.path().join("verified-backups").exists());
    sqlite::validate_database_version(&c, sqlite::SCHEMA_VERSION).unwrap();
    // The upgraded file works for purchases at once.
    let p = db
        .create_purchase(bill(
            "p",
            "after-upgrade",
            "2026-12-02",
            &[("i", "", "5", "UNIT", "100")],
        ))
        .unwrap();
    assert_eq!(p.purchase_number, "PUR/2026-27/000001");
    assert_eq!(db.item_stock().unwrap().rows[0].qty, "10");
    // An older app refuses the upgraded file.
    c.execute(
        "INSERT INTO schema_migrations VALUES(?1,'future','2026-12-01T00:00:00.000Z')",
        [sqlite::SCHEMA_VERSION + 1],
    )
    .unwrap();
    drop(db);
    assert!(Backend::open(&path).is_err());
}

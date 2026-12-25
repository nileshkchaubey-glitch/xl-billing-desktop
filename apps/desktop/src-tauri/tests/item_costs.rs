//! Item cost rules (#242, FIN-11, FIN-14): freight and discount inside item cost, and the
//! upgrade of schema 16. Amounts in paise. Synthetic data only, in temporary folders.
#[path = "support/schema_sixteen.rs"]
mod schema_sixteen;
use rusqlite::Connection;
use std::path::{Path, PathBuf};
use xl_billing_core::{infrastructure::sqlite, *};

const DB: &str = "xl-billing-test-profile.sqlite3";
const CONFIRM: &str = "RESTORE TO NEW TEST PROFILE";

struct Shop {
    db: Backend,
    path: PathBuf,
    supplier: String,
    customer: String,
    _dir: tempfile::TempDir,
}

fn shop() -> Shop {
    let dir = tempfile::tempdir().unwrap();
    let path = dir.path().join(DB);
    let db = Backend::open(&path).unwrap();
    db.save_business(BusinessInput {
        name: "Synthetic Cost Wholesale".into(),
        address: "".into(),
        phone: "".into(),
    })
    .unwrap();
    let party = |name: &str, party_type| {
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
    };
    let supplier = party("Synthetic Supplier", PartyType::Supplier);
    let customer = party("Synthetic Customer", PartyType::Customer);
    Shop {
        db,
        path,
        supplier,
        customer,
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

fn opening(s: &Shop, item: &str, qty: &str, rate: &str) {
    s.db.save_opening_stock(OpeningStockInput {
        idempotency_key: format!("open-{item}"),
        start_date: "2026-11-01".into(),
        lines: vec![OpeningStockLine {
            item_id: item.into(),
            qty: qty.into(),
            cost_rate_paise: Some(rate.into()),
        }],
    })
    .unwrap();
}

/// (item, qty, rate per unit)
type L<'a> = (&'a str, &'a str, &'a str);

fn purchase(
    supplier: &str,
    key: &str,
    lines: &[L<'_>],
    discount: &str,
    charges: &str,
) -> PurchaseInput {
    PurchaseInput {
        idempotency_key: key.into(),
        supplier_id: supplier.into(),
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
        discount: DiscountInput {
            kind: "AMOUNT".into(),
            value: discount.into(),
        },
        other_charges_label: "Freight".into(),
        other_charges_paise: charges.into(),
        round_off_paise: None,
        editor_state: None,
        paid_now: None,
    }
}

fn buy(s: &Shop, key: &str, lines: &[L<'_>], discount: &str, charges: &str) -> PurchaseBill {
    s.db.create_purchase(purchase(&s.supplier, key, lines, discount, charges))
        .unwrap()
}

fn edit(db: &Backend, bill: &PurchaseBill, input: PurchaseInput) -> PurchaseBill {
    db.amend_purchase(AmendPurchaseInput {
        purchase_id: bill.id.clone(),
        expected_revision: bill.revision,
        input,
        reason: "Synthetic edit".into(),
    })
    .unwrap()
}

fn cancel(db: &Backend, bill: &PurchaseBill) -> PurchaseBill {
    db.cancel_purchase(CancelPurchaseInput {
        purchase_id: bill.id.clone(),
        expected_revision: bill.revision,
        idempotency_key: format!("cancel-{}", bill.id),
        reason: "Synthetic cancel".into(),
    })
    .unwrap()
}

fn sell(s: &Shop, key: &str, item: &str, qty: &str) -> Invoice {
    s.db.create_invoice(InvoiceInput {
        idempotency_key: key.into(),
        party_id: s.customer.clone(),
        invoice_date: "2026-12-11".into(),
        due_date: None,
        notes: "".into(),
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

fn costs(bill: &PurchaseBill) -> Vec<Option<&str>> {
    bill.lines.iter().map(|l| l.cost_paise.as_deref()).collect()
}

/// (kind, value) of every stock row of one document, in posting order.
fn values(path: &Path, source: &str) -> Vec<(String, i64)> {
    Connection::open(path)
        .unwrap()
        .prepare("SELECT kind,value_paise FROM stock_movements WHERE source_id=?1 ORDER BY seq")
        .unwrap()
        .query_map([source], |r| Ok((r.get(0)?, r.get(1)?)))
        .unwrap()
        .map(Result::unwrap)
        .collect()
}

fn row(kind: &str, value: i64) -> (String, i64) {
    (kind.into(), value)
}

fn stock(db: &Backend, item: &str) -> (String, String, Option<String>) {
    let row = db
        .item_stock()
        .unwrap()
        .rows
        .into_iter()
        .find(|r| r.item_id == item)
        .unwrap();
    (row.qty, row.value_paise, row.purchase_rate_paise)
}

fn stocked(db: &Backend, item: &str, qty: &str, value: &str) {
    let (q, v, _) = stock(db, item);
    assert_eq!((q.as_str(), v.as_str()), (qty, value));
}

/// Every table with its rows, except the list of migrations and the new table.
fn all_rows(path: &Path) -> Vec<(String, Vec<String>)> {
    let c = Connection::open(path).unwrap();
    let names: Vec<String> = c
        .prepare("SELECT name FROM sqlite_master WHERE type='table' AND name NOT IN ('schema_migrations','sale_line_costs') ORDER BY name")
        .unwrap()
        .query_map([], |r| r.get(0))
        .unwrap()
        .map(Result::unwrap)
        .collect();
    let read = |name: &String| {
        let mut s = c
            .prepare(&format!("SELECT * FROM {name} ORDER BY 1,2"))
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
    };
    names.iter().map(|n| (n.clone(), read(n))).collect()
}

fn string(path: &Path) -> String {
    path.to_str().unwrap().into()
}

#[test]
fn freight_and_discount_are_in_the_cost_and_a_saved_sale_keeps_it() {
    let s = shop();
    let cup = item(&s, "Synthetic Cup");
    opening(&s, &cup, "0", "100");
    let bill = buy(&s, "one", &[(&cup, "1000", "100")], "2000", "10000");
    assert_eq!(costs(&bill), [Some("108000")]);
    assert_eq!(bill.total_paise, "108000");
    assert_eq!(bill.to_pay_paise, "108000");
    stocked(&s.db, &cup, "1000", "108000");
    let first = sell(&s, "first", &cup, "500");
    assert_eq!(values(&s.path, &first.id), [row("SALE", -54_000)]);
    buy(&s, "two", &[(&cup, "500", "120")], "0", "");
    stocked(&s.db, &cup, "1000", "114000");
    let second = sell(&s, "second", &cup, "200");
    assert_eq!(values(&s.path, &second.id), [row("SALE", -22_800)]);
    assert_eq!(values(&s.path, &first.id), [row("SALE", -54_000)]);
    // The last buy rate is still the supplier's rate, without freight.
    assert_eq!(stock(&s.db, &cup).2.as_deref(), Some("120"));
    s.db.health().unwrap();
}

#[test]
fn two_lines_share_by_amount_and_cancel_takes_the_same_value_back() {
    let s = shop();
    let container = item(&s, "Synthetic Container");
    let foil = item(&s, "Synthetic Foil");
    opening(&s, &container, "200", "130");
    let lines: [L<'_>; 2] = [(&container, "500", "137"), (&foil, "12", "4875")];
    let preview =
        s.db.preview_purchase(purchase(&s.supplier, "p", &lines, "2540", "15000"))
            .unwrap();
    let bill = buy(&s, "p", &lines, "2540", "15000");
    assert_eq!(costs(&bill), [Some("75221"), Some("64239")]);
    assert_eq!(preview.lines, bill.lines);
    assert_eq!(bill.total_paise, "139500");
    assert_eq!(
        s.db.supplier_open_bills(&s.supplier).unwrap()[0].due_paise,
        "139500"
    );
    stocked(&s.db, &container, "700", "101221");
    let sale = sell(&s, "sale", &container, "200");
    assert_eq!(values(&s.path, &sale.id), [row("SALE", -28_920)]);
    s.db.cancel_invoice(CancelInvoiceInput {
        invoice_id: sale.id,
        expected_revision: 1,
        idempotency_key: "cancel-sale".into(),
        reason: "Synthetic".into(),
    })
    .unwrap();

    // Only the freight changes: the old rows go back exactly, the new shares post.
    let edited = edit(
        &s.db,
        &bill,
        purchase(&s.supplier, "charges", &lines, "2540", "2540"),
    );
    assert_eq!(costs(&edited), [Some("68500"), Some("58500")]);
    assert_eq!(
        values(&s.path, &bill.id),
        [
            row("PURCHASE", 75_221),
            row("PURCHASE", 64_239),
            row("PURCHASE_REVERSAL", -75_221),
            row("PURCHASE_REVERSAL", -64_239),
            row("PURCHASE", 68_500),
            row("PURCHASE", 58_500),
        ]
    );
    cancel(&s.db, &edited);
    stocked(&s.db, &container, "200", "26000");
    stocked(&s.db, &foil, "0", "0");
    let saved = s.db.get_purchase(&bill.id).unwrap();
    assert_eq!(costs(&saved.purchase), costs(&edited));
    assert_eq!(costs(&saved.revisions[0].purchase), costs(&bill));
    s.db.health().unwrap();
}

#[test]
fn free_goods_bring_the_average_down_but_not_the_last_buy_rate() {
    let s = shop();
    let jar = item(&s, "Synthetic Jar");
    opening(&s, &jar, "0", "1");
    let bill = buy(
        &s,
        "free",
        &[(&jar, "10", "10000"), (&jar, "1", "0")],
        "0",
        "",
    );
    assert_eq!(costs(&bill), [Some("100000"), Some("0")]);
    assert_eq!(
        stock(&s.db, &jar),
        ("11".into(), "100000".into(), Some("10000".into()))
    );
    // Only free goods: the freight is their cost, and the last buy rate stays.
    let gift = buy(
        &s,
        "gift",
        &[(&jar, "1", "0"), (&jar, "3", "0")],
        "0",
        "101",
    );
    assert_eq!(costs(&gift), [Some("51"), Some("50")]);
    assert_eq!(stock(&s.db, &jar).2.as_deref(), Some("10000"));
}

#[test]
fn schema_sixteen_upgrade_changes_no_old_number() {
    let dir = tempfile::tempdir().unwrap();
    let path = dir.path().join(DB);
    schema_sixteen::fixture(&path);
    let before = all_rows(&path);
    let db = Backend::open(&path).unwrap();
    assert_eq!(db.health().unwrap().schema_version, sqlite::SCHEMA_VERSION);
    for ((table, old), (_, new)) in before.iter().zip(all_rows(&path)) {
        // Only the new empty columns are added.
        let added = match table.as_str() {
            "items" => "|Null|Null",
            "purchase_lines" => "|Null",
            _ => "",
        };
        let old: Vec<_> = old.iter().map(|row| format!("{row}{added}")).collect();
        assert_eq!(new, old, "{table}");
    }
    let old = db.get_purchase("pb").unwrap();
    assert_eq!(costs(&old.purchase), [None, None]);
    assert_eq!(old.revisions[0].purchase, old.purchase);
    assert_eq!(old.purchase.to_pay_paise, "139500");
    stocked(&db, "container", "500", "67500");
    stocked(&db, "foil", "12", "58500");

    // The safety copy is a real backup of schema 16, and restores into an upgraded copy.
    let safety = std::fs::read_dir(dir.path().join("verified-backups"))
        .unwrap()
        .next()
        .unwrap()
        .unwrap()
        .path();
    let copy = dir.path().join("copy");
    let restored = db
        .restore_backup(string(&safety), string(&copy), CONFIRM.into())
        .unwrap();
    assert_eq!(restored.manifest.schema_version, sqlite::SCHEMA_VERSION);
    assert_eq!(restored.source_manifest.unwrap().schema_version, 16);
    let copy = Backend::open(copy.join(DB)).unwrap();

    // Cancel gives back the old value, not a new share.
    let cancelled = cancel(&db, &old.purchase);
    assert_eq!(costs(&cancelled), [None, None]);
    assert_eq!(
        values(&path, "pb"),
        [
            row("PURCHASE", 68_500),
            row("PURCHASE", 58_500),
            row("PURCHASE_REVERSAL", -68_500),
            // 200 pcs were sold, so taking 500 back leaves 0 pcs at 0, as in 0.3.1.
            row("COST_ADJUSTMENT", 1_000),
            row("PURCHASE_REVERSAL", -58_500),
        ]
    );
    assert_eq!(values(&path, "i"), [row("SALE", -27_000)]);
    stocked(&db, "foil", "0", "0");
    db.health().unwrap();

    // An edit moves the old bill to the new rule; the old sale keeps its cost.
    let mut input = purchase(
        "s",
        "edit-old",
        &[("container", "500", "137"), ("foil", "12", "4875")],
        "2540",
        "15000",
    );
    input.notes = "Only the notes changed".into();
    let edited = edit(&copy, &old.purchase, input);
    assert_eq!(costs(&edited), [Some("75221"), Some("64239")]);
    assert_eq!(edited.total_paise, "139500");
    // 200 pcs were sold: the old row goes back to 0 pcs at 0, then the new cost comes in.
    stocked(&copy, "container", "500", "75221");
    stocked(&copy, "foil", "12", "64239");
    copy.health().unwrap();
}

#[test]
fn a_backup_with_a_wrong_purchase_cost_is_refused() {
    let s = shop();
    let cup = item(&s, "Synthetic Cup");
    buy(&s, "one", &[(&cup, "10", "100")], "0", "100");
    let good = s.path.with_file_name("good");
    s.db.create_backup(string(&good)).unwrap();
    let copy = s.path.with_file_name("copy");
    s.db.restore_backup(string(&good), string(&copy), CONFIRM.into())
        .unwrap();
    assert_eq!(all_rows(&copy.join(DB)), all_rows(&s.path));

    Connection::open(&s.path)
        .unwrap()
        .execute_batch(
            "DROP TRIGGER purchase_line_no_update; UPDATE purchase_lines SET cost_paise=1099;",
        )
        .unwrap();
    let error =
        s.db.create_backup(string(&s.path.with_file_name("bad")))
            .unwrap_err();
    assert!(error.contains("Item cost check failed"), "{error}");
    assert!(s.db.health().is_err());
    assert!(s.db.list_purchases(all_purchases()).is_ok());
}

fn all_purchases() -> PurchaseFilter {
    serde_json::from_value(serde_json::json!({"offset":0,"limit":10})).unwrap()
}

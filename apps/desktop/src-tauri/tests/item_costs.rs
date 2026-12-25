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

fn sale_input(s: &Shop, key: &str, item: &str, qty: &str) -> InvoiceInput {
    InvoiceInput {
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
    }
}

fn sell(s: &Shop, key: &str, item: &str, qty: &str) -> Invoice {
    s.db.create_invoice(sale_input(s, key, item, qty)).unwrap()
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

/// (revision, position, version, cost, source) of every saved line cost of a bill.
fn saved_costs(s: &Shop, invoice: &str) -> Vec<(i64, i64, i64, i64, String)> {
    Connection::open(&s.path)
        .unwrap()
        .prepare("SELECT invoice_revision,position,version,cost_paise,source FROM sale_line_costs WHERE invoice_id=?1 ORDER BY 1,2,3")
        .unwrap()
        .query_map([invoice], |r| {
            Ok((r.get(0)?, r.get(1)?, r.get(2)?, r.get(3)?, r.get(4)?))
        })
        .unwrap()
        .map(Result::unwrap)
        .collect()
}

fn cost_row(revision: i64, version: i64, cost: i64, source: &str) -> (i64, i64, i64, i64, String) {
    (revision, 0, version, cost, source.into())
}

fn type_cost(s: &Shop, key: &str, item: &str, cost: &str) -> Result<Vec<TypedCost>, String> {
    s.db.save_item_costs(ItemCostsInput {
        idempotency_key: key.into(),
        lines: vec![item_cost(item, cost)],
        old_bills: None,
    })
    .map(|saved| saved.typed)
}

fn item_cost(item: &str, cost: &str) -> ItemCostInput {
    ItemCostInput {
        item_id: item.into(),
        cost_paise: cost.into(),
    }
}

fn fill_input(from: &str, item: &str, cost: &str, replace: bool) -> CostFillInput {
    CostFillInput {
        from_date: from.into(),
        lines: vec![item_cost(item, cost)],
        replace_estimates: replace,
        known_costs: false,
    }
}

/// Preview, save and compare: the count on screen is the count saved.
fn fill(s: &Shop, key: &str, input: CostFillInput) -> (i64, i64) {
    let preview = s.db.preview_cost_fill(input.clone()).unwrap();
    let saved =
        s.db.fill_costs(SaveCostFillInput {
            idempotency_key: key.into(),
            fill: input,
        })
        .unwrap();
    assert_eq!(saved, preview);
    (saved.bills, saved.lines)
}

fn edit_sale(s: &Shop, invoice: &Invoice, item: &str, qty: &str) -> Invoice {
    s.db.amend_invoice(AmendInvoiceInput {
        invoice_id: invoice.id.clone(),
        expected_revision: invoice.revision,
        input: sale_input(s, &format!("edit-{}", invoice.id), item, qty),
        reason: "Synthetic edit".into(),
    })
    .unwrap()
}

#[test]
fn without_opening_stock_a_sale_uses_the_last_real_buy_cost_and_keeps_it() {
    let s = shop();
    let cup = item(&s, "Synthetic Cup");
    // Freight is in: 1.08 a pc. Free goods later in the same bill bring it down.
    buy(&s, "one", &[(&cup, "1000", "100")], "2000", "10000");
    let first = sell(&s, "first", &cup, "500");
    assert_eq!(
        saved_costs(&s, &first.id),
        [cost_row(1, 1, 54_000, "LAST_BUY")]
    );
    let jar = item(&s, "Synthetic Jar");
    buy(
        &s,
        "jar",
        &[(&jar, "10", "10000"), (&jar, "1", "0")],
        "0",
        "",
    );
    // A newer bill of only free goods is passed over.
    buy(&s, "gift", &[(&jar, "5", "0")], "0", "");
    let jars = sell(&s, "jars", &jar, "5");
    assert_eq!(
        saved_costs(&s, &jars.id),
        [cost_row(1, 1, 45_455, "LAST_BUY")]
    );

    // A later purchase changes the next bill, not the saved one.
    buy(&s, "two", &[(&cup, "500", "120")], "0", "");
    let second = sell(&s, "second", &cup, "500");
    assert_eq!(
        saved_costs(&s, &second.id),
        [cost_row(1, 1, 60_000, "LAST_BUY")]
    );
    assert_eq!(saved_costs(&s, &first.id).len(), 1);
    // Saving the same bill again adds nothing.
    assert_eq!(sell(&s, "first", &cup, "500"), first);
    // An edit keeps the old revision and writes the new one.
    let edited = edit_sale(&s, &first, &cup, "100");
    assert_eq!(
        saved_costs(&s, &edited.id),
        [
            cost_row(1, 1, 54_000, "LAST_BUY"),
            cost_row(2, 1, 12_000, "LAST_BUY")
        ]
    );
    assert!(values(&s.path, &first.id).is_empty());
    s.db.health().unwrap();
}

#[test]
fn a_typed_cost_is_used_when_it_is_newer_and_nothing_known_stays_missing() {
    let s = shop();
    let cup = item(&s, "Synthetic Cup");
    let unknown = sell(&s, "unknown", &cup, "10");
    assert!(saved_costs(&s, &unknown.id).is_empty());

    let saved = type_cost(&s, "type", &cup, "90").unwrap();
    assert_eq!(saved[0].cost_paise, "90");
    // The same request again gives the same answer; other data with its key is refused.
    assert_eq!(type_cost(&s, "type", &cup, "90").unwrap(), saved);
    assert!(type_cost(&s, "type", &cup, "91").is_err());
    let typed = sell(&s, "typed", &cup, "10");
    assert_eq!(saved_costs(&s, &typed.id), [cost_row(1, 1, 900, "TYPED")]);

    // A purchase saved later is newer; then a cost typed again is newer than the purchase.
    std::thread::sleep(std::time::Duration::from_millis(5));
    let bill = buy(&s, "buy", &[(&cup, "10", "100")], "0", "50");
    let bought = sell(&s, "bought", &cup, "10");
    assert_eq!(
        saved_costs(&s, &bought.id),
        [cost_row(1, 1, 1_050, "LAST_BUY")]
    );
    std::thread::sleep(std::time::Duration::from_millis(5));
    type_cost(&s, "again", &cup, "95").unwrap();
    let again = sell(&s, "again", &cup, "10");
    assert_eq!(saved_costs(&s, &again.id), [cost_row(1, 1, 950, "TYPED")]);
    // Editing the older purchase does not make it newer than the typed cost.
    std::thread::sleep(std::time::Duration::from_millis(5));
    let mut notes = purchase(&s.supplier, "notes", &[(&cup, "10", "100")], "0", "50");
    notes.notes = "Only the notes changed".into();
    edit(&s.db, &bill, notes);
    let after = sell(&s, "after", &cup, "10");
    assert_eq!(saved_costs(&s, &after.id), [cost_row(1, 1, 950, "TYPED")]);

    // Every typed cost is in the item's history, once.
    let c = Connection::open(&s.path).unwrap();
    let history: Vec<(Option<String>, String)> = c
        .prepare("SELECT json_extract(before_json,'$.costPaise'),json_extract(after_json,'$.costPaise') FROM audit_events WHERE entity_type='item' AND entity_id=?1 AND action='TYPED_COST_SAVED' ORDER BY rowid")
        .unwrap()
        .query_map([&cup], |r| Ok((r.get(0)?, r.get(1)?)))
        .unwrap()
        .map(Result::unwrap)
        .collect();
    assert_eq!(
        history,
        [(None, "90".into()), (Some("90".into()), "95".into())]
    );
    for bad in ["0", "", "-5", "1.5"] {
        assert!(type_cost(&s, "bad", &cup, bad).is_err(), "{bad}");
    }
    assert!(type_cost(&s, "bad", "no-such-item", "5").is_err());
}

#[test]
fn a_known_stock_cost_comes_first_and_a_missing_one_gets_the_estimate() {
    let s = shop();
    let cup = item(&s, "Synthetic Cup");
    let jar = item(&s, "Synthetic Jar");
    type_cost(&s, "cup", &cup, "70").unwrap();
    type_cost(&s, "jar", &jar, "500").unwrap();
    opening(&s, &cup, "10", "100");
    s.db.save_opening_stock(OpeningStockInput {
        idempotency_key: "jar-open".into(),
        start_date: "2026-11-01".into(),
        lines: vec![OpeningStockLine {
            item_id: jar.clone(),
            qty: "10".into(),
            cost_rate_paise: None,
        }],
    })
    .unwrap();
    // EXACT, then short stock (ESTIMATED): the ledger has the cost, no other row.
    let exact = sell(&s, "exact", &cup, "10");
    let short = sell(&s, "short", &cup, "1");
    assert!(saved_costs(&s, &exact.id).is_empty() && saved_costs(&s, &short.id).is_empty());
    // MISSING in stock: the ledger row is unchanged and the estimate stands beside it.
    let missing = sell(&s, "missing", &jar, "2");
    assert_eq!(values(&s.path, &missing.id), [row("SALE", 0)]);
    assert_eq!(
        saved_costs(&s, &missing.id),
        [cost_row(1, 1, 1_000, "TYPED")]
    );
    // A bill dated before the stock start is outside stock, but gets the estimate too.
    let mut early = sale_input(&s, "early", &jar, "1");
    early.invoice_date = "2026-10-20".into();
    let early = s.db.create_invoice(early).unwrap();
    assert!(values(&s.path, &early.id).is_empty());
    assert_eq!(saved_costs(&s, &early.id), [cost_row(1, 1, 500, "TYPED")]);

    // A fill never touches the ledger costs.
    let all = fill_input("2026-04-01", &cup, "1", true);
    assert_eq!(fill(&s, "cup-fill", all), (0, 0));
    let c = Connection::open(&s.path).unwrap();
    let error = c
        .execute("INSERT INTO sale_line_costs SELECT business_id,id,revision,0,1,?2,1,1,'FILLED','x' FROM invoices WHERE id=?1", [&exact.id, &cup])
        .unwrap_err()
        .to_string();
    assert!(error.contains("already has its stock cost"), "{error}");
}

#[test]
fn filling_old_bills_is_counted_safe_to_retry_and_can_be_corrected() {
    let s = shop();
    let cup = item(&s, "Synthetic Cup");
    let first = sell(&s, "first", &cup, "10");
    let edited = edit_sale(&s, &sell(&s, "edited", &cup, "5"), &cup, "4");
    let cancelled = sell(&s, "cancelled", &cup, "3");
    s.db.cancel_invoice(CancelInvoiceInput {
        invoice_id: cancelled.id.clone(),
        expected_revision: 1,
        idempotency_key: "cancel".into(),
        reason: "Synthetic".into(),
    })
    .unwrap();
    let mut early = sale_input(&s, "early", &cup, "7");
    early.invoice_date = "2026-05-01".into();
    let early = s.db.create_invoice(early).unwrap();

    // Bills from June: two bills, not the early or the cancelled one.
    let june = |cost: &str, replace| fill_input("2026-06-01", &cup, cost, replace);
    assert_eq!(fill(&s, "fill", june("90", false)), (2, 2));
    assert_eq!(saved_costs(&s, &first.id), [cost_row(1, 1, 900, "FILLED")]);
    assert_eq!(saved_costs(&s, &edited.id), [cost_row(2, 1, 360, "FILLED")]);
    assert!(saved_costs(&s, &cancelled.id).is_empty() && saved_costs(&s, &early.id).is_empty());
    // The same request again: the first answer, nothing added. Its key with other data: refused.
    let again = |cost| {
        s.db.fill_costs(SaveCostFillInput {
            idempotency_key: "fill".into(),
            fill: june(cost, false),
        })
    };
    assert_eq!(
        again("90").unwrap(),
        CostFillResult {
            bills: 2,
            lines: 2,
            old_cost_bills: 0
        }
    );
    assert!(again("91").is_err());
    assert_eq!(saved_costs(&s, &first.id).len(), 1);

    // A typing mistake: only on request, as a new version, and not when the cost is the same.
    assert_eq!(fill(&s, "again", june("80", false)), (0, 0));
    assert_eq!(fill(&s, "same", june("90", true)), (0, 0));
    assert_eq!(fill(&s, "fix", june("80", true)), (2, 2));
    assert_eq!(
        saved_costs(&s, &first.id),
        [cost_row(1, 1, 900, "FILLED"), cost_row(1, 2, 800, "FILLED")]
    );
    // A last buy cost stays, also with a correction.
    buy(&s, "buy", &[(&cup, "10", "100")], "0", "");
    let bought = sell(&s, "bought", &cup, "1");
    assert_eq!(fill(&s, "all", june("70", true)), (2, 2));
    assert_eq!(
        saved_costs(&s, &bought.id),
        [cost_row(1, 1, 100, "LAST_BUY")]
    );

    // Bad input changes nothing.
    for bad in [
        fill_input("2026-13-01", &cup, "5", false),
        fill_input("2026-06-01", &cup, "0", false),
        fill_input("2026-06-01", "no-such-item", "5", false),
        CostFillInput {
            lines: vec![item_cost(&cup, "5"), item_cost(&cup, "6")],
            ..june("5", false)
        },
        CostFillInput {
            lines: vec![],
            ..june("5", false)
        },
    ] {
        assert!(s.db.preview_cost_fill(bad).is_err());
    }
    // Saved costs cannot be changed or deleted.
    let c = Connection::open(&s.path).unwrap();
    for sql in [
        "UPDATE sale_line_costs SET cost_paise=1",
        "DELETE FROM sale_line_costs",
    ] {
        assert!(c.execute(sql, []).is_err(), "{sql}");
    }
    s.db.health().unwrap();

    // A backup keeps every cost; one whose bill line is not there is refused.
    let good = s.path.with_file_name("good");
    let copy = s.path.with_file_name("copy");
    s.db.create_backup(string(&good)).unwrap();
    s.db.restore_backup(string(&good), string(&copy), CONFIRM.into())
        .unwrap();
    let count = |path: &Path| -> i64 {
        Connection::open(path)
            .unwrap()
            .query_row("SELECT count(*) FROM sale_line_costs", [], |r| r.get(0))
            .unwrap()
    };
    assert_eq!(count(&copy.join(DB)), count(&s.path));
    let other = item(&s, "Synthetic Other");
    c.execute_batch("DROP TRIGGER sale_line_cost_no_update;")
        .unwrap();
    c.execute(
        "UPDATE sale_line_costs SET item_id=?1 WHERE source='LAST_BUY'",
        [&other],
    )
    .unwrap();
    let error =
        s.db.create_backup(string(&s.path.with_file_name("bad")))
            .unwrap_err();
    assert!(error.contains("Item cost check failed"), "{error}");
}

#[test]
fn an_old_purchase_gives_an_estimate_without_its_freight_and_discount() {
    let dir = tempfile::tempdir().unwrap();
    let path = dir.path().join(DB);
    schema_sixteen::fixture(&path);
    let db = Backend::open(&path).unwrap();
    let s = Shop {
        db,
        path,
        supplier: "s".into(),
        customer: "c".into(),
        _dir: dir,
    };
    // Before the stock start, so stock has no cost: 58,500 for 12. Freight and
    // discount are period lines of the profit report, so they are not here (FIN-20).
    let mut input = sale_input(&s, "early", "foil", "2");
    input.invoice_date = "2026-10-20".into();
    let sale = s.db.create_invoice(input).unwrap();
    assert_eq!(
        saved_costs(&s, &sale.id),
        [cost_row(1, 1, 9_750, "LAST_BUY")]
    );
    // The bill saved by 0.3.1 keeps its ledger cost and gets no row, also from a fill.
    assert_eq!(
        fill(&s, "f", fill_input("2026-04-01", "container", "5", true)),
        (0, 0)
    );
    assert!(saved_costs(&s, "i").is_empty());
}

// The Item costs page (#243).

fn day(days_ago: i64) -> String {
    let india = chrono::FixedOffset::east_opt(19_800).unwrap();
    let day = chrono::Utc::now().with_timezone(&india) - chrono::Duration::days(days_ago);
    day.format("%Y-%m-%d").to_string()
}

fn sell_on(s: &Shop, date: &str, item: &str, qty: &str) -> Invoice {
    let mut input = sale_input(s, &format!("{date}-{item}-{qty}"), item, qty);
    input.invoice_date = date.into();
    s.db.create_invoice(input).unwrap()
}

fn save_costs(
    s: &Shop,
    key: &str,
    lines: &[(&str, &str)],
    from: Option<&str>,
    replace: bool,
) -> Result<ItemCostsSaved, String> {
    s.db.save_item_costs(ItemCostsInput {
        idempotency_key: key.into(),
        lines: lines.iter().map(|(i, c)| item_cost(i, c)).collect(),
        old_bills: from.map(|from| OldBills {
            from_date: from.into(),
            replace_estimates: replace,
        }),
    })
}

/// (status, cost per unit, stock has no cost) of an item on the page.
fn page_row(s: &Shop, item: &str) -> (ItemCostStatus, Option<String>, bool) {
    let list = s.db.item_costs().unwrap();
    let row = list.rows.into_iter().find(|r| r.item_id == item).unwrap();
    (row.status, row.cost_millipaise, row.stock_cost_missing)
}

fn filled(bills: i64, lines: i64, old_cost_bills: i64) -> CostFillResult {
    CostFillResult {
        bills,
        lines,
        old_cost_bills,
    }
}

#[test]
fn the_page_says_for_how_much_of_the_sale_a_cost_is_known() {
    let s = shop();
    let none = s.db.item_costs().unwrap();
    assert_eq!((none.sale_paise.as_str(), none.known_percent), ("0", None));

    // The proof of #243: sale in rupees, 2.00 a piece. Cup, Bag and Foil have a cost.
    let names = ["Cup", "Bag", "Foil", "Spoon", "Tissue", "Straw"];
    let ids = names.map(|name| item(&s, name));
    let [cup, bag, foil, spoon, tissue, straw] = ids.each_ref().map(String::as_str);
    let rupees = ["38000", "27000", "21000", "8000", "3000", "3000"];
    opening(&s, cup, "20000", "108");
    opening(&s, bag, "20000", "118");
    buy(&s, "foil", &[(foil, "100", "224")], "0", "");
    for (id, sale) in ids.iter().zip(rupees) {
        let half = (sale.parse::<i64>().unwrap() / 2).to_string();
        // The last 30 days: today and 29 days ago are in, 30 days ago is out.
        if id != tissue {
            sell_on(&s, &day(0), id, &half);
        } else {
            let mut sale = sale_input(&s, "discount", id, "1600");
            sale.invoice_date = day(29);
            sale.discount.value = "20000".into();
            s.db.create_invoice(sale).unwrap();
        }
    }
    sell_on(&s, &day(30), straw, "900000");
    let cancelled = sell_on(&s, &day(1), straw, "900000");
    s.db.cancel_invoice(CancelInvoiceInput {
        invoice_id: cancelled.id,
        expected_revision: 1,
        idempotency_key: "cancel".into(),
        reason: "Synthetic".into(),
    })
    .unwrap();

    let list = s.db.item_costs().unwrap();
    assert_eq!((list.from_date, list.to_date), (day(29), day(0)));
    // 1,00,000.00 in all; the Tissue bill is 3,200.00 less 200.00 discount.
    assert_eq!(list.sale_paise, "10000000");
    assert_eq!(list.known_percent, Some(86));
    let order: Vec<&str> = list.rows.iter().map(|r| r.item_name.as_str()).collect();
    assert_eq!(order, ["Cup", "Bag", "Foil", "Spoon", "Straw", "Tissue"]);
    assert_eq!(list.rows[0].sale_paise, "3800000");
    assert_eq!(list.rows[2].last_buy_rate_paise.as_deref(), Some("224"));

    let status = |item| page_row(&s, item);
    let cost = |millipaise: &str| Some(millipaise.to_string());
    let average = ItemCostStatus::Average;
    assert_eq!(status(cup), (average, cost("108000"), false));
    assert_eq!(status(spoon).0, ItemCostStatus::Missing);

    let lines = [(spoon, "60"), (tissue, "70")];
    save_costs(&s, "fill", &lines, Some(&day(60)), false).unwrap();
    assert_eq!(s.db.item_costs().unwrap().known_percent, Some(97));
}

#[test]
fn a_cost_from_the_page_is_typed_or_fixes_stock_and_never_changes_an_average() {
    let s = shop();
    let new = item(&s, "Synthetic New");
    let jar = item(&s, "Synthetic Jar");
    let cup = item(&s, "Synthetic Cup");
    // Before stock: nothing is needed but the cost itself.
    let saved = save_costs(&s, "typed", &[(&new, "90")], None, false).unwrap();
    assert_eq!(
        (saved.typed.len(), saved.fixed, saved.old_bills),
        (1, 0, None)
    );
    let estimated = ItemCostStatus::Estimated;
    assert_eq!(page_row(&s, &new), (estimated, Some("90000".into()), false));
    let bill = sell(&s, "new", &new, "10");
    assert_eq!(saved_costs(&s, &bill.id), [cost_row(1, 1, 900, "TYPED")]);

    opening(&s, &cup, "10", "100");
    s.db.save_opening_stock(OpeningStockInput {
        idempotency_key: "jar-open".into(),
        start_date: "2026-11-01".into(),
        lines: vec![OpeningStockLine {
            item_id: jar.clone(),
            qty: "10".into(),
            cost_rate_paise: None,
        }],
    })
    .unwrap();
    assert_eq!(page_row(&s, &jar), (ItemCostStatus::Missing, None, true));
    let missing = sell(&s, "jar", &jar, "2");
    // Sold without opening stock: below zero, the typed cost is still the one in use.
    sell(&s, "below", &new, "1");
    assert_eq!(page_row(&s, &new), (estimated, Some("90000".into()), false));
    // One item has an average: nothing of the list is saved.
    let both = [(jar.as_str(), "500"), (cup.as_str(), "5")];
    let error = save_costs(&s, "both", &both, Some("2026-04-01"), true).unwrap_err();
    assert!(
        error.contains("Synthetic Cup has an average cost"),
        "{error}"
    );
    assert_eq!(page_row(&s, &jar), (ItemCostStatus::Missing, None, true));

    let fix = || save_costs(&s, "jar", &[(&jar, "500")], Some("2026-04-01"), false).unwrap();
    let saved = fix();
    assert_eq!((saved.typed.len(), saved.fixed), (0, 1));
    assert_eq!(saved.old_bills, Some(filled(1, 1, 0)));
    assert_eq!(fix(), saved);
    let average = ItemCostStatus::Average;
    assert_eq!(page_row(&s, &jar), (average, Some("500000".into()), false));
    stocked(&s.db, &jar, "8", "4000");
    // The ledger row of the old sale stays; its cost is the filled one.
    assert_eq!(values(&s.path, &missing.id), [row("SALE", 0)]);
    assert_eq!(
        saved_costs(&s, &missing.id),
        [cost_row(1, 1, 1_000, "FILLED")]
    );
    let page = s.db.list_stock_corrections(StockCorrectionFilter {
        kind: Some("FIX_COST".into()),
        from_date: None,
        to_date: None,
        offset: 0,
        limit: 10,
    });
    let page = page.unwrap();
    assert_eq!(page.total_rows, 1);
    assert_eq!(page.rows[0].reason, "Other: Cost entered on Item costs");
    // With stock rows a new cost is a Fix Cost, also below zero.
    let below = save_costs(&s, "below", &[(&new, "95")], None, false).unwrap();
    assert_eq!((below.typed.len(), below.fixed), (0, 1));
    assert_eq!(page_row(&s, &new), (average, Some("95000".into()), false));
    s.db.health().unwrap();
}

#[test]
fn an_edit_keeps_the_cost_that_was_filled_for_the_bill() {
    let s = shop();
    // Stock without a cost gets a Fix Cost, so the item has no typed cost afterwards.
    let jar = item(&s, "Synthetic Jar");
    let cup = item(&s, "Synthetic Cup");
    let early = sell_on(&s, "2026-10-20", &jar, "2");
    let unknown = sell(&s, "unknown", &cup, "3");
    s.db.save_opening_stock(OpeningStockInput {
        idempotency_key: "jar-open".into(),
        start_date: "2026-11-01".into(),
        lines: vec![OpeningStockLine {
            item_id: jar.clone(),
            qty: "10".into(),
            cost_rate_paise: None,
        }],
    })
    .unwrap();
    let from = Some("2026-04-01");
    save_costs(&s, "jar", &[(&jar, "500")], from, false).unwrap();
    // A fill alone, without saving the cost on the item.
    fill(&s, "cup", fill_input("2026-04-01", &cup, "90", false));

    let edited = |invoice: &Invoice, item: &str, qty: &str| {
        let mut input = sale_input(&s, &format!("edit-{}", invoice.revision), item, qty);
        input.idempotency_key += &invoice.id;
        input.invoice_date = invoice.invoice_date.clone();
        s.db.amend_invoice(AmendInvoiceInput {
            invoice_id: invoice.id.clone(),
            expected_revision: invoice.revision,
            input,
            reason: "Synthetic edit".into(),
        })
        .unwrap()
    };
    let second = edited(&early, &jar, "4");
    edited(&second, &jar, "5");
    assert_eq!(
        saved_costs(&s, &early.id),
        [
            cost_row(1, 1, 1_000, "FILLED"),
            cost_row(2, 1, 2_000, "FILLED"),
            cost_row(3, 1, 2_500, "FILLED")
        ]
    );
    edited(&unknown, &cup, "10");
    assert_eq!(
        saved_costs(&s, &unknown.id),
        [cost_row(1, 1, 270, "FILLED"), cost_row(2, 1, 900, "FILLED")]
    );
    // Another item on the bill does not take that cost.
    let lid = item(&s, "Synthetic Lid");
    let other = sell(&s, "other", &cup, "1");
    assert!(saved_costs(&s, &other.id).is_empty());
    fill(&s, "again", fill_input("2026-04-01", &cup, "90", false));
    edited(&other, &lid, "1");
    assert_eq!(saved_costs(&s, &other.id), [cost_row(1, 1, 90, "FILLED")]);
    s.db.health().unwrap();
}

#[test]
fn items_with_a_cost_can_give_it_to_their_old_bills() {
    let s = shop();
    let [cup, jar, free, lid] = ["Cup", "Jar", "Free", "Lid"].map(|name| item(&s, name));
    // Saved before anything was known, as every bill of an older app version.
    let cup_bill = sell_on(&s, "2026-06-10", &cup, "3");
    let jar_bill = sell_on(&s, "2026-06-11", &jar, "2");
    sell_on(&s, "2026-03-31", &jar, "2");
    sell_on(&s, "2026-06-12", &free, "2");
    let lid_bill = sell_on(&s, "2026-06-13", &lid, "2");
    let known = |from: &str| CostFillInput {
        from_date: from.into(),
        lines: vec![],
        replace_estimates: false,
        known_costs: true,
    };
    assert_eq!(
        s.db.preview_cost_fill(known("2026-04-01")).unwrap(),
        filled(0, 0, 0)
    );

    // Cup: an average of 33.333 paise from stock. Jar: 1.08 from the last buy, freight in.
    s.db.save_opening_stock(OpeningStockInput {
        idempotency_key: "open".into(),
        start_date: "2026-11-01".into(),
        lines: vec![OpeningStockLine {
            item_id: cup.clone(),
            qty: "2".into(),
            cost_rate_paise: Some("20".into()),
        }],
    })
    .unwrap();
    buy(&s, "cup", &[(&cup, "1", "60")], "0", "");
    assert_eq!(
        page_row(&s, &cup),
        (ItemCostStatus::Average, Some("33333".into()), false)
    );
    buy(&s, "free", &[(&free, "5", "0")], "0", "");
    let jar_cost = buy(&s, "jar", &[(&jar, "100", "100")], "200", "1000");
    assert_eq!(costs(&jar_cost), [Some("10800")]);

    assert_eq!(fill(&s, "known", known("2026-04-01")), (2, 2));
    assert_eq!(
        saved_costs(&s, &cup_bill.id),
        [cost_row(1, 1, 100, "FILLED")]
    );
    assert_eq!(
        saved_costs(&s, &jar_bill.id),
        [cost_row(1, 1, 216, "FILLED")]
    );
    assert!(saved_costs(&s, &lid_bill.id).is_empty());
    assert_eq!(fill(&s, "twice", known("2026-04-01")), (0, 0));
    let mut both = known("2026-04-01");
    both.lines = vec![item_cost(&lid, "5")];
    assert!(s.db.preview_cost_fill(both).is_err());

    // A new cost says how many bills have the old one, and changes them only on request.
    let preview = |cost: &str, replace| {
        let input = fill_input("2026-04-01", &lid, cost, replace);
        s.db.preview_cost_fill(input).unwrap()
    };
    save_costs(&s, "lid", &[(&lid, "50")], Some("2026-04-01"), false).unwrap();
    assert_eq!(preview("50", true), filled(0, 0, 0));
    assert_eq!(preview("60", false), filled(0, 0, 1));
    assert_eq!(preview("60", true), filled(1, 1, 1));
    let change = |key, replace| save_costs(&s, key, &[(&lid, "60")], Some("2026-04-01"), replace);
    assert_eq!(
        change("keep", false).unwrap().old_bills,
        Some(filled(0, 0, 1))
    );
    assert_eq!(
        change("change", true).unwrap().old_bills,
        Some(filled(1, 1, 1))
    );
    assert_eq!(
        saved_costs(&s, &lid_bill.id),
        [cost_row(1, 1, 100, "FILLED"), cost_row(1, 2, 120, "FILLED")]
    );
    s.db.health().unwrap();
}

#[test]
fn opening_stock_starts_with_the_typed_cost_only_when_it_is_the_newer_one() {
    let s = shop();
    let cup = item(&s, "Synthetic Cup");
    let typed = |s: &Shop| {
        let rows = s.db.item_stock().unwrap().rows;
        rows[0].typed_cost_paise.clone()
    };
    assert_eq!(typed(&s), None);
    type_cost(&s, "one", &cup, "90").unwrap();
    assert_eq!(typed(&s).as_deref(), Some("90"));
    std::thread::sleep(std::time::Duration::from_millis(5));
    buy(&s, "buy", &[(&cup, "10", "100")], "0", "50");
    assert_eq!(typed(&s), None);
    // The page shows the last buy cost, freight in, beside the supplier's rate.
    let last_buy = (ItemCostStatus::Estimated, Some("105000".into()), false);
    assert_eq!(page_row(&s, &cup), last_buy);
    std::thread::sleep(std::time::Duration::from_millis(5));
    type_cost(&s, "two", &cup, "95").unwrap();
    assert_eq!(typed(&s).as_deref(), Some("95"));
    opening(&s, &cup, "5", "95");
    assert_eq!(typed(&s), None);
}

fn kg_item(s: &Shop, name: &str) -> String {
    s.db.create_item(ItemInput {
        name: name.into(),
        unit: "kg".into(),
        sale_rate_paise: "2000".into(),
        qty_precision: 3,
        brand: "".into(),
        packing: "".into(),
    })
    .unwrap()
    .id
}

#[test]
fn a_filled_cost_wins_over_an_older_typed_one_and_is_not_rounded_twice() {
    let s = shop();
    let jar = item(&s, "Synthetic Jar");
    let other = item(&s, "Synthetic Other");
    type_cost(&s, "old", &jar, "9000").unwrap();
    let early = sell_on(&s, "2026-10-20", &jar, "2");
    // Stock starts and the item goes below zero, so the next cost is a Fix Cost.
    opening(&s, &other, "1", "100");
    sell(&s, "below", &jar, "1");
    let from = Some("2026-04-01");
    let saved = save_costs(&s, "new", &[(&jar, "9500")], from, true).unwrap();
    assert_eq!((saved.fixed, saved.old_bills), (1, Some(filled(2, 2, 2))));
    let mut input = sale_input(&s, "edit", &jar, "3");
    input.invoice_date = "2026-10-20".into();
    s.db.amend_invoice(AmendInvoiceInput {
        invoice_id: early.id.clone(),
        expected_revision: 1,
        input,
        reason: "Synthetic edit".into(),
    })
    .unwrap();
    assert_eq!(
        saved_costs(&s, &early.id),
        [
            cost_row(1, 1, 18_000, "TYPED"),
            cost_row(1, 2, 19_000, "FILLED"),
            cost_row(2, 1, 28_500, "FILLED")
        ]
    );

    // 10 g at 12.55 a kg is 13 paise; 100 kg is 1,255.00 and not 1,300.00.
    let rice = kg_item(&s, "Synthetic Rice");
    let bill = sell_on(&s, "2026-10-21", &rice, "0.010");
    save_costs(&s, "rice", &[(&rice, "1255")], from, false).unwrap();
    let edited = edit_sale(&s, &bill, &rice, "100");
    assert_eq!(
        saved_costs(&s, &edited.id),
        [
            cost_row(1, 1, 13, "FILLED"),
            cost_row(2, 1, 125_500, "FILLED")
        ]
    );
    // 1 g at 4.00 is 0 paise: that never becomes the cost of 10 kg.
    let salt = kg_item(&s, "Synthetic Salt");
    let bill = sell_on(&s, "2026-10-22", &salt, "0.001");
    let only_fill = fill_input("2026-04-01", &salt, "400", false);
    assert_eq!(fill(&s, "salt", only_fill), (1, 1));
    let edited = edit_sale(&s, &bill, &salt, "10");
    assert_eq!(saved_costs(&s, &edited.id), [cost_row(1, 1, 0, "FILLED")]);
}

#[test]
fn stock_without_a_cost_that_is_sold_out_still_needs_one() {
    let s = shop();
    let jar = item(&s, "Synthetic Jar");
    let open = |item: &str, rate: Option<&str>| {
        s.db.save_opening_stock(OpeningStockInput {
            idempotency_key: format!("open-{item}"),
            start_date: "2026-11-01".into(),
            lines: vec![OpeningStockLine {
                item_id: item.into(),
                qty: "10".into(),
                cost_rate_paise: rate.map(Into::into),
            }],
        })
        .unwrap()
    };
    open(&jar, None);
    let missing = (ItemCostStatus::Missing, None, true);
    for qty in ["2", "8", "1"] {
        sell(&s, qty, &jar, qty);
        assert_eq!(page_row(&s, &jar), missing, "after {qty}");
    }
    let saved = save_costs(&s, "jar", &[(&jar, "500")], None, false).unwrap();
    assert_eq!(saved.fixed, 1);
    let average = ItemCostStatus::Average;
    assert_eq!(page_row(&s, &jar), (average, Some("500000".into()), false));
    // Free goods in stock do cost 0.
    let gift = item(&s, "Synthetic Gift");
    open(&gift, Some("0"));
    assert_eq!(page_row(&s, &gift), (average, Some("0".into()), false));
}

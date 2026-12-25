//! Stock ledger, sale posting and opening stock (#92, spec #48 sections 3, 4, 7, 12).
//! Synthetic data only; every database lives in a temporary folder.
use rusqlite::{params, Connection};
use std::{
    path::PathBuf,
    time::{Duration, Instant},
};
use xl_billing_core::{infrastructure::sqlite, *};

const START: &str = "2026-11-01";

struct Shop {
    db: Backend,
    path: PathBuf,
    party: String,
    _dir: tempfile::TempDir,
}

fn shop() -> Shop {
    let dir = tempfile::tempdir().unwrap();
    let path = dir.path().join("stock.sqlite3");
    let db = Backend::open(&path).unwrap();
    db.save_business(BusinessInput {
        name: "Synthetic Stock Wholesale".into(),
        address: "".into(),
        phone: "".into(),
    })
    .unwrap();
    let party = db
        .create_party(PartyInput {
            party_type: Default::default(),
            creation: None,
            city: "".into(),
            name: "Synthetic Stock Customer".into(),
            phone: "".into(),
            address: "".into(),
        })
        .unwrap()
        .id;
    Shop {
        db,
        path,
        party,
        _dir: dir,
    }
}

fn item(db: &Backend, name: &str, precision: u8) -> Item {
    db.create_item(ItemInput {
        name: name.into(),
        unit: if precision == 0 { "pcs" } else { "kg" }.into(),
        sale_rate_paise: "100".into(),
        qty_precision: precision,
        brand: "".into(),
        packing: "".into(),
    })
    .unwrap()
}

fn sale_input(party: &str, key: &str, date: &str, lines: &[(&str, &str, &str)]) -> InvoiceInput {
    InvoiceInput {
        idempotency_key: key.into(),
        party_id: party.into(),
        invoice_date: date.into(),
        due_date: None,
        notes: "Synthetic stock test".into(),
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
    }
}

fn sale(s: &Shop, key: &str, date: &str, lines: &[(&str, &str, &str)]) -> Invoice {
    s.db.create_invoice(sale_input(&s.party, key, date, lines))
        .unwrap()
}

fn opening(
    db: &Backend,
    key: &str,
    date: &str,
    lines: &[(&str, &str, Option<&str>)],
) -> Result<StockCorrection, String> {
    db.save_opening_stock(OpeningStockInput {
        idempotency_key: key.into(),
        start_date: date.into(),
        lines: lines
            .iter()
            .map(|(item, qty, rate)| OpeningStockLine {
                item_id: (*item).into(),
                qty: (*qty).into(),
                cost_rate_paise: rate.map(Into::into),
            })
            .collect(),
    })
}

fn cancel(db: &Backend, invoice: &Invoice, key: &str) -> Result<Invoice, String> {
    db.cancel_invoice(CancelInvoiceInput {
        invoice_id: invoice.id.clone(),
        expected_revision: invoice.revision,
        idempotency_key: key.into(),
        reason: "Synthetic cancel".into(),
    })
}

fn amend(
    s: &Shop,
    invoice: &Invoice,
    key: &str,
    date: &str,
    lines: &[(&str, &str, &str)],
) -> Result<Invoice, String> {
    s.db.amend_invoice(AmendInvoiceInput {
        invoice_id: invoice.id.clone(),
        expected_revision: invoice.revision,
        input: sale_input(&s.party, key, date, lines),
        reason: "Synthetic edit".into(),
    })
}

#[derive(Debug, PartialEq, Eq)]
struct Row {
    kind: String,
    qty: i64,
    value: i64,
    status: String,
    balance_qty: i64,
    balance_value: i64,
    reverses: Option<String>,
    id: String,
}

fn rows_where(c: &Connection, filter: &str, value: &str) -> Vec<Row> {
    c.prepare(&format!("SELECT kind,qty_milli,value_paise,cost_status,balance_qty_milli,balance_value_paise,reverses_id,id FROM stock_movements WHERE {filter}=?1 ORDER BY seq"))
        .unwrap()
        .query_map([value], |r| {
            Ok(Row {
                kind: r.get(0)?,
                qty: r.get(1)?,
                value: r.get(2)?,
                status: r.get(3)?,
                balance_qty: r.get(4)?,
                balance_value: r.get(5)?,
                reverses: r.get(6)?,
                id: r.get(7)?,
            })
        })
        .unwrap()
        .map(Result::unwrap)
        .collect()
}

fn item_rows(s: &Shop, item: &str) -> Vec<Row> {
    rows_where(&Connection::open(&s.path).unwrap(), "item_id", item)
}

fn invoice_rows(s: &Shop, invoice: &str) -> Vec<Row> {
    rows_where(&Connection::open(&s.path).unwrap(), "source_id", invoice)
}

fn count(s: &Shop, table: &str) -> i64 {
    Connection::open(&s.path)
        .unwrap()
        .query_row(&format!("SELECT count(*) FROM {table}"), [], |r| r.get(0))
        .unwrap()
}

fn stock_of(s: &Shop, item: &str) -> ItemStockRow {
    s.db.item_stock()
        .unwrap()
        .rows
        .into_iter()
        .find(|row| row.item_id == item)
        .unwrap()
}

fn ledger_ok(s: &Shop) {
    s.db.health().unwrap();
    let c = Connection::open(&s.path).unwrap();
    sqlite::validate_database_version(&c, sqlite::SCHEMA_VERSION).unwrap();
}

const U: i64 = 1000;

#[test]
fn example_2_opening_then_sale_freezes_cost() {
    let s = shop();
    let container = item(&s.db, "Synthetic Container 250ml", 0);
    let cup = item(&s.db, "Synthetic Paper Cup", 0);
    // Spec Ex 2: opening 200 pcs @ ₹1.30. Purchases come in #9, so the "after Ex 1"
    // stock (700 pcs worth ₹945.00, avg ₹1.35) is entered as an opening for the second item.
    let saved = opening(
        &s.db,
        "open-1",
        START,
        &[
            (&cup.id, "200", Some("130")),
            (&container.id, "700", Some("135")),
        ],
    )
    .unwrap();
    assert_eq!(saved.kind, "OPENING");
    assert_eq!(saved.business_date, START);
    assert_eq!(saved.lines[0].value_paise, "26000");
    assert_eq!(saved.lines[1].value_paise, "94500");
    assert_eq!(
        s.db.item_stock().unwrap().start_date.as_deref(),
        Some(START)
    );

    let mut input = sale_input(
        &s.party,
        "ex2",
        "2026-11-05",
        &[(&container.id, "200", "180")],
    );
    input.discount.value = "1000".into();
    let bill = s.db.create_invoice(input).unwrap();
    assert_eq!(bill.total_paise, "35000");
    let posted = invoice_rows(&s, &bill.id);
    assert_eq!(posted.len(), 1);
    assert_eq!(
        (
            posted[0].kind.as_str(),
            posted[0].qty,
            posted[0].value,
            posted[0].status.as_str()
        ),
        ("SALE", -200 * U, -27_000, "EXACT")
    );
    assert_eq!(35_000 - 27_000, 8_000); // profit 8,000 (22.9%), spec Ex 2
    let left = stock_of(&s, &container.id);
    assert_eq!(
        (left.qty.as_str(), left.value_paise.as_str()),
        ("500", "67500")
    );
    assert_eq!(left.unit_cost_millipaise.as_deref(), Some("135000"));

    // Later sales never move the frozen cost of the first bill.
    sale(&s, "later", "2026-11-06", &[(&container.id, "500", "180")]);
    assert_eq!(invoice_rows(&s, &bill.id)[0].value, -27_000);
    let sold_out = stock_of(&s, &container.id);
    assert_eq!(
        (sold_out.qty.as_str(), sold_out.value_paise.as_str()),
        ("0", "0")
    );
    // The cup's own opening stays untouched.
    assert_eq!(stock_of(&s, &cup.id).value_paise, "26000");
    let ledger =
        s.db.item_stock_movements(StockMovementFilter {
            item_id: container.id.clone(),
            offset: 0,
            limit: 10,
        })
        .unwrap();
    assert_eq!(ledger.total_rows, 3);
    assert_eq!(ledger.rows[0].kind, "SALE"); // newest first
    assert_eq!(ledger.rows[1].source_reference, bill.invoice_number);
    assert_eq!(ledger.rows[2].source_reference, "OPENING");
    assert_eq!(ledger.rows[1].qty, "-200");
    assert_eq!(ledger.rows[1].value_paise, "-27000");
    ledger_ok(&s);
}

#[test]
fn sales_before_stock_start_or_before_the_start_date_post_nothing() {
    let s = shop();
    let foil = item(&s.db, "Synthetic Foil Roll", 0);
    // No opening saved yet: no rows at all, even for bills dated later.
    let early = sale(&s, "before-start", "2026-11-10", &[(&foil.id, "3", "500")]);
    // Keep the saved times apart: "saved before stock started" compares timestamps.
    std::thread::sleep(Duration::from_millis(5));
    assert_eq!(count(&s, "stock_movements"), 0);
    assert_eq!(count(&s, "stock_settings"), 0);
    assert!(s.db.item_stock().unwrap().start_date.is_none());

    opening(&s.db, "open", START, &[(&foil.id, "10", Some("4875"))]).unwrap();
    let dated_before = sale(&s, "dated-before", "2026-10-31", &[(&foil.id, "2", "500")]);
    assert!(invoice_rows(&s, &dated_before.id).is_empty());
    let on_start = sale(&s, "on-start", START, &[(&foil.id, "2", "500")]);
    assert_eq!(invoice_rows(&s, &on_start.id).len(), 1);

    // A bill saved before stock started stays outside stock when edited later:
    // the opening count already reflects it.
    amend(
        &s,
        &early,
        "edit-early",
        "2026-11-10",
        &[(&foil.id, "4", "500")],
    )
    .unwrap();
    assert!(invoice_rows(&s, &early.id).is_empty());
    let early = s.db.get_invoice(&early.id).unwrap();
    cancel(&s.db, &early, "cancel-early").unwrap();
    assert!(invoice_rows(&s, &early.id).is_empty());
    // A pre-start-dated bill moved onto the start date by an edit starts posting.
    let moved = amend(
        &s,
        &dated_before,
        "move-date",
        START,
        &[(&foil.id, "1", "500")],
    )
    .unwrap();
    assert_eq!(invoice_rows(&s, &moved.id).len(), 1);
    assert_eq!(stock_of(&s, &foil.id).qty, "7");
    ledger_ok(&s);
}

#[test]
fn imported_invoices_post_nothing_and_stay_blocked() {
    let s = shop();
    let foil = item(&s.db, "Synthetic Imported Foil", 0);
    let imported = sale(&s, "imported", "2026-11-02", &[(&foil.id, "5", "500")]);
    let c = Connection::open(&s.path).unwrap();
    // Same synthetic provenance shape as the recycle-bin tests use.
    let mut snapshot = imported.clone();
    snapshot.imported = Some(ImportedInvoiceInfo {
        source_id: "source".into(),
        batch_id: "batch".into(),
        source_version: "1".into(),
        source_state: "active".into(),
        source_balance_paise: imported.total_paise.clone(),
        source_paid_paise: "0".into(),
        tax_paise: "0".into(),
        settlement_discount_paise: "0".into(),
        payment_terms: "".into(),
        dispatch_status: "".into(),
        unresolved_item_lines: vec![],
    });
    let json = serde_json::to_string(&snapshot).unwrap();
    let business = s.db.bootstrap().unwrap().business.unwrap().id;
    c.execute("INSERT INTO import_batches(id,business_id,source_sha256,source_created_at,cutoff_date,synthetic_only,summary_json,created_at) VALUES('batch',?1,?2,'2000-01-01','2000-01-01',1,'{}','2000-01-01')", params![business, "a".repeat(64)]).unwrap();
    c.execute("INSERT INTO imported_invoice_snapshots(invoice_id,batch_id,source_collection,source_id,source_version,source_state,snapshot_json,snapshot_sha256) VALUES(?1,'batch','invoices','source','1','active',?2,?3)", params![imported.id, json, sqlite::checksum(json.as_bytes())]).unwrap();
    let imported = s.db.get_invoice(&imported.id).unwrap();
    assert!(imported.imported.is_some());

    opening(&s.db, "open", START, &[(&foil.id, "20", Some("100"))]).unwrap();
    assert!(amend(
        &s,
        &imported,
        "edit-imported",
        "2026-11-02",
        &[(&foil.id, "1", "500")]
    )
    .is_err());
    assert!(cancel(&s.db, &imported, "cancel-imported").is_err());
    assert!(s
        .db
        .move_invoice_to_bin(MoveInvoiceToBinInput {
            invoice_id: imported.id.clone(),
            expected_revision: imported.revision,
            idempotency_key: "bin-imported".into(),
            reason: "Synthetic".into(),
        })
        .is_err());
    assert!(invoice_rows(&s, &imported.id).is_empty());
    assert_eq!(stock_of(&s, &foil.id).qty, "20");
    // A cost fill leaves imported bills out (#242).
    let fill = CostFillInput {
        from_date: "2026-04-01".into(),
        lines: vec![ItemCostInput {
            item_id: foil.id.clone(),
            cost_paise: "100".into(),
        }],
        replace_estimates: true,
        known_costs: false,
    };
    let left_out = s.db.preview_cost_fill(fill).unwrap();
    assert_eq!(
        left_out,
        CostFillResult {
            bills: 0,
            lines: 0,
            old_cost_bills: 0
        }
    );
    ledger_ok(&s);
}

#[test]
fn unpaid_edit_reverses_at_frozen_cost_then_reposts() {
    let s = shop();
    let bag = item(&s.db, "Synthetic Carry Bag", 0);
    let tape = item(&s.db, "Synthetic Tape kg", 3);
    opening(
        &s.db,
        "open",
        START,
        &[
            (&bag.id, "100", Some("200")),
            (&tape.id, "2.5", Some("40000")),
        ],
    )
    .unwrap();
    let bill = sale(&s, "bill", "2026-11-03", &[(&bag.id, "10", "300")]);
    assert_eq!(invoice_rows(&s, &bill.id)[0].value, -2_000);

    let edited = amend(
        &s,
        &bill,
        "edit-1",
        "2026-11-04",
        &[(&bag.id, "15", "300"), (&tape.id, "0.75", "50000")],
    )
    .unwrap();
    assert_eq!(edited.revision, 2);
    let rows = invoice_rows(&s, &bill.id);
    let summary: Vec<_> = rows
        .iter()
        .map(|r| (r.kind.as_str(), r.qty, r.value))
        .collect();
    assert_eq!(
        summary,
        [
            ("SALE", -10 * U, -2_000),
            ("SALE_REVERSAL", 10 * U, 2_000),
            ("SALE", -15 * U, -3_000),
            ("SALE", -750, -30_000),
        ]
    );
    assert_eq!(rows[1].reverses.as_deref(), Some(rows[0].id.as_str()));
    assert_eq!(stock_of(&s, &bag.id).qty, "85");
    assert_eq!(stock_of(&s, &bag.id).value_paise, "17000");
    assert_eq!(stock_of(&s, &tape.id).qty, "1.75");

    // A paid bill cannot be edited, so its stock rows stay as they are.
    let mut paid = sale_input(&s.party, "paid", "2026-11-05", &[(&bag.id, "1", "300")]);
    paid.received_paise = "300".into();
    let paid = s.db.create_invoice(paid).unwrap();
    let before = invoice_rows(&s, &paid.id);
    assert!(amend(
        &s,
        &paid,
        "edit-paid",
        "2026-11-05",
        &[(&bag.id, "2", "300")]
    )
    .is_err());
    assert_eq!(invoice_rows(&s, &paid.id), before);

    // Replaying the same edit key returns the saved edit and posts nothing more.
    let again = amend(
        &s,
        &bill,
        "edit-1",
        "2026-11-04",
        &[(&bag.id, "15", "300"), (&tape.id, "0.75", "50000")],
    )
    .unwrap();
    assert_eq!(again.revision, 2);
    assert_eq!(invoice_rows(&s, &bill.id).len(), 4);
    ledger_ok(&s);
}

#[test]
fn cancel_and_bin_reverse_exactly_once_and_retry_is_safe() {
    let s = shop();
    let cup = item(&s.db, "Synthetic Cup", 0);
    opening(&s.db, "open", START, &[(&cup.id, "50", Some("100"))]).unwrap();
    let one = sale(
        &s,
        "one",
        "2026-11-02",
        &[(&cup.id, "5", "150"), (&cup.id, "2", "150")],
    );
    let two = sale(&s, "two", "2026-11-02", &[(&cup.id, "3", "150")]);
    assert_eq!(stock_of(&s, &cup.id).qty, "40");

    cancel(&s.db, &one, "cancel-one").unwrap();
    assert_eq!(
        cancel(&s.db, &one, "cancel-one").unwrap().status,
        "CANCELLED"
    );
    assert!(cancel(&s.db, &one, "cancel-one-again").is_err());
    let rows = invoice_rows(&s, &one.id);
    assert_eq!(rows.iter().filter(|r| r.kind == "SALE_REVERSAL").count(), 2);
    assert_eq!(rows.len(), 4);

    let bin = MoveInvoiceToBinInput {
        invoice_id: two.id.clone(),
        expected_revision: two.revision,
        idempotency_key: "bin-two".into(),
        reason: "Synthetic bin".into(),
    };
    let entry = s.db.move_invoice_to_bin(bin.clone()).unwrap();
    assert_eq!(s.db.move_invoice_to_bin(bin).unwrap(), entry);
    let rows = invoice_rows(&s, &two.id);
    assert_eq!(
        rows.iter().map(|r| r.kind.as_str()).collect::<Vec<_>>(),
        ["SALE", "SALE_REVERSAL"]
    );
    // Reversals carry the original business date, so "stock as on date" shows the bills as cancelled.
    let c = Connection::open(&s.path).unwrap();
    let dates: Vec<String> = c
        .prepare("SELECT DISTINCT business_date FROM stock_movements WHERE source_type='INVOICE'")
        .unwrap()
        .query_map([], |r| r.get(0))
        .unwrap()
        .map(Result::unwrap)
        .collect();
    assert_eq!(dates, ["2026-11-02"]);
    // The database itself refuses a second reversal of the same row and any rewrite.
    let first_sale = &invoice_rows(&s, &two.id)[0];
    assert!(c
        .execute("INSERT INTO stock_movements(id,business_id,item_id,seq,business_date,kind,source_type,source_id,source_revision,source_position,qty_milli,value_paise,cost_status,balance_qty_milli,balance_value_paise,balance_cost_missing,reverses_id,created_at) SELECT 'dup',business_id,item_id,(SELECT max(seq)+1 FROM stock_movements),business_date,'SALE_REVERSAL',source_type,source_id,2,source_position,-qty_milli,-value_paise,cost_status,(SELECT qty_milli FROM item_stock)-qty_milli,(SELECT value_paise FROM item_stock)-value_paise,0,id,'x' FROM stock_movements WHERE id=?1", [&first_sale.id])
        .is_err());
    for sql in [
        "UPDATE stock_movements SET value_paise=0",
        "DELETE FROM stock_movements",
        "UPDATE stock_settings SET start_date='2026-01-01'",
        "DELETE FROM item_stock",
        "UPDATE item_stock SET qty_milli=qty_milli+1",
    ] {
        assert!(c.execute(sql, []).is_err(), "{sql}");
    }
    let back = stock_of(&s, &cup.id);
    assert_eq!(
        (back.qty.as_str(), back.value_paise.as_str()),
        ("50", "5000")
    );
    ledger_ok(&s);
}

#[test]
fn short_sales_are_estimated_or_missing_and_return_warnings() {
    let s = shop();
    let pkt = item(&s.db, "Synthetic Packet", 0);
    let unknown = item(&s.db, "Synthetic Unknown Cost", 0);
    let never = item(&s.db, "Synthetic Not Opened", 0);
    opening(
        &s.db,
        "open",
        START,
        &[(&pkt.id, "30", Some("120")), (&unknown.id, "10", None)],
    )
    .unwrap();
    assert!(stock_of(&s, &unknown.id).cost_missing);
    assert!(stock_of(&s, &unknown.id).has_opening);
    assert!(!stock_of(&s, &never.id).has_movements);

    // Spec Ex 3: 30 in stock worth 3,600, sale of 50 → 3,600 + 20 × 120 = 6,000, Estimated.
    let short = sale(&s, "short", "2026-11-02", &[(&pkt.id, "50", "200")]);
    let row = &invoice_rows(&s, &short.id)[0];
    assert_eq!((row.value, row.status.as_str()), (-6_000, "ESTIMATED"));
    assert_eq!((row.balance_qty, row.balance_value), (-20 * U, -2_400));
    let warnings = s.db.invoice_stock_warnings(&short.id).unwrap();
    assert_eq!(warnings.len(), 1);
    assert_eq!(
        (
            warnings[0].item_name.as_str(),
            warnings[0].before_qty.as_str(),
            warnings[0].after_qty.as_str()
        ),
        ("Synthetic Packet", "30", "-20")
    );

    let missing = sale(
        &s,
        "missing",
        "2026-11-02",
        &[(&unknown.id, "4", "200"), (&never.id, "5", "200")],
    );
    let rows = invoice_rows(&s, &missing.id);
    assert_eq!((rows[0].value, rows[0].status.as_str()), (0, "MISSING"));
    assert_eq!((rows[1].value, rows[1].status.as_str()), (0, "MISSING"));
    let warnings = s.db.invoice_stock_warnings(&missing.id).unwrap();
    assert_eq!(warnings.len(), 1);
    assert_eq!(
        (
            warnings[0].before_qty.as_str(),
            warnings[0].after_qty.as_str()
        ),
        ("0", "-5")
    );
    assert_eq!(stock_of(&s, &never.id).qty, "-5");
    // Cancelling clears the warning: reversed rows no longer count.
    cancel(&s.db, &short, "cancel-short").unwrap();
    assert!(s.db.invoice_stock_warnings(&short.id).unwrap().is_empty());
    assert_eq!(stock_of(&s, &pkt.id).value_paise, "3600");
    ledger_ok(&s);
}

#[test]
fn opening_is_idempotent_once_per_item_and_start_date_is_fixed() {
    let s = shop();
    let a = item(&s.db, "Synthetic Opening A", 0);
    let b = item(&s.db, "Synthetic Opening B", 3);
    let c_item = item(&s.db, "Synthetic Opening C", 0);
    let first = opening(&s.db, "open-a", START, &[(&a.id, "12", Some("250"))]).unwrap();
    // Same key, same data: the saved result, nothing posted twice.
    assert_eq!(
        opening(&s.db, "open-a", START, &[(&a.id, "12", Some("250"))]).unwrap(),
        first
    );
    assert_eq!(count(&s, "stock_movements"), 1);
    assert_eq!(count(&s, "stock_corrections"), 1);
    // Same key, other data: refused.
    assert!(opening(&s.db, "open-a", START, &[(&a.id, "13", Some("250"))]).is_err());
    // Second opening for the same item: refused (later fixes are Adjust Stock, #93).
    let err = opening(&s.db, "open-a-2", START, &[(&a.id, "1", Some("250"))]).unwrap_err();
    assert!(err.contains("already saved"), "{err}");
    // The start date cannot change once set.
    let err = opening(
        &s.db,
        "open-b-other-date",
        "2026-11-02",
        &[(&b.id, "1", None)],
    )
    .unwrap_err();
    assert!(err.contains("cannot change"), "{err}");
    // Invalid lines are refused as a whole and post nothing.
    for (key, lines) in [
        (
            "dup",
            vec![(b.id.as_str(), "1", None), (b.id.as_str(), "2", None)],
        ),
        ("empty", vec![(b.id.as_str(), "0", None)]),
        ("precision", vec![(b.id.as_str(), "1.0001", None)]),
        ("negative", vec![(b.id.as_str(), "-1", None)]),
        ("bad-rate", vec![(b.id.as_str(), "1", Some("1.5"))]),
        (
            "mixed",
            vec![(c_item.id.as_str(), "1", None), (a.id.as_str(), "1", None)],
        ),
    ] {
        assert!(opening(&s.db, key, START, &lines).is_err(), "{key}");
    }
    assert_eq!(count(&s, "stock_movements"), 1);
    // An item that already sold after the start gets no opening (use Adjust Stock).
    sale(&s, "sold-c", "2026-11-03", &[(&c_item.id, "1", "100")]);
    let err = opening(&s.db, "open-c", START, &[(&c_item.id, "5", None)]).unwrap_err();
    assert!(err.contains("first entry"), "{err}");
    // Zero qty with a rate only sets the cost rate; blank cost means Cost missing.
    let saved = opening(&s.db, "open-b", START, &[(&b.id, "0.5", None)]).unwrap();
    assert_eq!(saved.lines[0].cost_status, "MISSING");
    assert_eq!(saved.lines[0].qty, "0.5");
    assert!(stock_of(&s, &b.id).cost_missing);
    // A future start date is refused on a fresh shop.
    let fresh = shop();
    let x = item(&fresh.db, "Synthetic Future", 0);
    assert!(opening(&fresh.db, "future", "2999-01-01", &[(&x.id, "1", None)]).is_err());
    assert!(opening(&fresh.db, "bad-date", "2026-02-30", &[(&x.id, "1", None)]).is_err());
    assert_eq!(count(&fresh, "stock_settings"), 0);
    // Audit event recorded once per saved opening.
    let audits: i64 = Connection::open(&s.path)
        .unwrap()
        .query_row(
            "SELECT count(*) FROM audit_events WHERE action='OPENING_STOCK_SAVED'",
            [],
            |r| r.get(0),
        )
        .unwrap();
    assert_eq!(audits, 2);
    ledger_ok(&s);
}

#[test]
fn item_stock_equals_movements_after_a_mixed_sequence_and_drift_fails_loudly() {
    let s = shop();
    let items: Vec<Item> = (0..4)
        .map(|n| {
            item(
                &s.db,
                &format!("Synthetic Mixed {n}"),
                if n == 3 { 3 } else { 0 },
            )
        })
        .collect();
    opening(
        &s.db,
        "open",
        START,
        &[
            (&items[0].id, "40", Some("137")),
            (&items[1].id, "5", Some("4875")),
            (&items[2].id, "100", None),
        ],
    )
    .unwrap();
    // Deterministic pseudo-random sequence of sales, edits, cancels and bins.
    let mut seed: u64 = 0x005e_ed92;
    let mut next = |n: u64| {
        seed = seed
            .wrapping_mul(6364136223846793005)
            .wrapping_add(1442695040888963407);
        (seed >> 33) % n
    };
    let mut open: Vec<Invoice> = vec![];
    for step in 0..60 {
        let action = next(10);
        if action < 5 || open.is_empty() {
            let i = &items[next(4) as usize];
            let qty = if i.qty_precision == 3 {
                format!("{}.{}", next(3) + 1, next(1000))
            } else {
                (next(9) + 1).to_string()
            };
            open.push(sale(
                &s,
                &format!("mix-{step}"),
                "2026-11-05",
                &[(&i.id, &qty, "500")],
            ));
        } else {
            let at = next(open.len() as u64) as usize;
            let bill = open.remove(at);
            match action {
                5..=6 => {
                    let i = &items[next(4) as usize];
                    let edited = amend(
                        &s,
                        &bill,
                        &format!("edit-{step}"),
                        "2026-11-06",
                        &[(&i.id, "2", "500"), (&items[0].id, "1", "500")],
                    )
                    .unwrap();
                    open.push(edited);
                }
                7..=8 => {
                    cancel(&s.db, &bill, &format!("cancel-{step}")).unwrap();
                }
                _ => {
                    s.db.move_invoice_to_bin(MoveInvoiceToBinInput {
                        invoice_id: bill.id.clone(),
                        expected_revision: bill.revision,
                        idempotency_key: format!("bin-{step}"),
                        reason: "Synthetic".into(),
                    })
                    .unwrap();
                }
            }
        }
        s.db.health().unwrap();
    }
    let c = Connection::open(&s.path).unwrap();
    for i in &items {
        let (qty, value): (i64, i64) = c
            .query_row(
                "SELECT COALESCE(sum(qty_milli),0),COALESCE(sum(value_paise),0) FROM stock_movements WHERE item_id=?1",
                [&i.id],
                |r| Ok((r.get(0)?, r.get(1)?)),
            )
            .unwrap();
        let cached = stock_of(&s, &i.id);
        let cached_qty = item_rows(&s, &i.id)
            .last()
            .map(|r| r.balance_qty)
            .unwrap_or(0);
        assert_eq!(qty, cached_qty, "{}", i.name);
        assert_eq!(value.to_string(), cached.value_paise, "{}", i.name);
        // Open bills alone explain the stock change: cancelled and binned bills net to zero.
        let open_qty: i64 = c
            .query_row("SELECT COALESCE(sum(m.qty_milli),0) FROM stock_movements m WHERE m.item_id=?1 AND m.kind IN ('SALE','SALE_REVERSAL')", [&i.id], |r| r.get(0))
            .unwrap();
        let expected: i64 = open
            .iter()
            .flat_map(|bill| bill.lines.iter())
            .filter(|line| line.item_id == i.id)
            .map(|line| {
                let (whole, fraction) = line
                    .final_qty
                    .split_once('.')
                    .unwrap_or((&line.final_qty, ""));
                whole.parse::<i64>().unwrap() * U
                    + format!("{fraction:0<3}").parse::<i64>().unwrap()
            })
            .sum();
        assert_eq!(open_qty, -expected, "{}", i.name);
    }
    ledger_ok(&s);

    // Drift is never fixed silently: health and backup verify both stop.
    drop(c);
    let c = Connection::open(&s.path).unwrap();
    c.execute_batch("DROP TRIGGER item_stock_update_guard; UPDATE item_stock SET qty_milli = qty_milli + 1 WHERE item_id = (SELECT item_id FROM item_stock LIMIT 1);").unwrap();
    assert!(s.db.health().is_err());
    let err = sqlite::validate_database_version(&c, sqlite::SCHEMA_VERSION).unwrap_err();
    assert!(err.contains("Stock ledger check failed"), "{err}");
}

const SCHEMA_TWELVE: &[&str] = &[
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
fn schema_twelve_upgrade_keeps_existing_data_and_starts_without_stock() {
    let dir = tempfile::tempdir().unwrap();
    let path = dir.path().join("schema-twelve.sqlite3");
    let mut c = Connection::open(&path).unwrap();
    c.execute_batch("CREATE TABLE schema_migrations (version INTEGER PRIMARY KEY, checksum TEXT NOT NULL, applied_at TEXT NOT NULL);").unwrap();
    let tx = c.transaction().unwrap();
    for (index, sql) in SCHEMA_TWELVE.iter().enumerate() {
        tx.execute_batch(sql).unwrap();
        tx.execute(
            "INSERT INTO schema_migrations VALUES(?1,?2,'2026-12-01T00:00:00.000Z')",
            params![index as i64 + 1, sqlite::checksum(sql.as_bytes())],
        )
        .unwrap();
    }
    tx.execute_batch("
        INSERT INTO businesses(id,name,created_at,updated_at) VALUES('b','Synthetic Twelve','2026-12-01','2026-12-01');
        INSERT INTO parties(id,business_id,name,party_type,created_at,updated_at) VALUES('p','b','Synthetic Old Customer','BOTH','2026-12-01','2026-12-01');
        INSERT INTO items(id,business_id,name,unit,sale_rate_paise,qty_precision,created_at,updated_at) VALUES('i','b','Synthetic Old Item','pcs',500,0,'2026-12-01','2026-12-01');
        INSERT INTO invoice_series(id,business_id,financial_year,prefix,next_sequence) VALUES('s','b','2026-27','XL',2);
        INSERT INTO invoices(id,business_id,party_id,series_id,invoice_number,idempotency_key,request_hash,invoice_date,status,subtotal_paise,discount_paise,discount_kind,discount_value,total_paise,party_name_snapshot,party_phone_snapshot,party_address_snapshot,business_name_snapshot,business_phone_snapshot,business_address_snapshot,created_at,updated_at)
          VALUES('inv','b','p','s','XL/2026-27/000001','old-key','hash','2026-11-20','ISSUED',1000,0,'AMOUNT','0',1000,'Synthetic Old Customer','','','Synthetic Twelve','','','2026-11-20T10:00:00.000Z','2026-11-20T10:00:00.000Z');
        INSERT INTO invoice_lines(id,invoice_id,position,item_id,item_name_snapshot,unit_snapshot,brand_snapshot,packing_snapshot,qty_precision_snapshot,qty_per_pack_decimal,final_qty_decimal,rate_paise,line_amount_paise)
          VALUES('l','inv',0,'i','Synthetic Old Item','pcs','','',0,'2','2',500,1000);
    ").unwrap();
    tx.commit().unwrap();
    sqlite::validate_database_version(&c, 12).unwrap();
    let tables = [
        "businesses",
        "parties",
        "items",
        "invoices",
        "invoice_lines",
        "invoice_series",
    ];
    let before: Vec<_> = tables.iter().map(|t| table_rows(&c, t)).collect();
    drop(c);

    let db = Backend::open(&path).unwrap();
    assert_eq!(db.health().unwrap().schema_version, sqlite::SCHEMA_VERSION);
    let c = Connection::open(&path).unwrap();
    for (table, rows) in tables.iter().zip(&before) {
        let after = table_rows(&c, table);
        if *table == "items" {
            // New nullable columns (0013 and 0017), nothing else changes.
            assert_eq!(after.len(), rows.len());
            for (new, old) in after.iter().zip(rows) {
                assert_eq!(new, &format!("{old}|Null|Null|Null|Null"));
            }
        } else {
            assert_eq!(&after, rows, "{table}");
        }
    }
    for table in [
        "stock_settings",
        "stock_movements",
        "item_stock",
        "stock_corrections",
        "stock_operations",
    ] {
        let n: i64 = c
            .query_row(&format!("SELECT count(*) FROM {table}"), [], |r| r.get(0))
            .unwrap();
        assert_eq!(n, 0, "{table}");
    }
    assert!(dir.path().join("verified-backups").exists());
    sqlite::validate_database_version(&c, sqlite::SCHEMA_VERSION).unwrap();
    let list = db.item_stock().unwrap();
    assert!(list.start_date.is_none());
    assert_eq!(list.rows[0].qty, "0");
    assert!(list.rows[0].purchase_rate_paise.is_none() && list.rows[0].min_stock.is_none());

    // The old bill (saved before stock started) stays outside stock after opening.
    opening(&db, "open", "2026-11-01", &[("i", "10", Some("300"))]).unwrap();
    let old = db.get_invoice("inv").unwrap();
    db.cancel_invoice(CancelInvoiceInput {
        invoice_id: old.id,
        expected_revision: old.revision,
        idempotency_key: "cancel-old".into(),
        reason: "Synthetic".into(),
    })
    .unwrap();
    let movements: i64 = c
        .query_row(
            "SELECT count(*) FROM stock_movements WHERE source_type='INVOICE'",
            [],
            |r| r.get(0),
        )
        .unwrap();
    assert_eq!(movements, 0);
    assert_eq!(db.item_stock().unwrap().rows[0].qty, "10");
    // An older app refuses the upgraded file (existing rule, rechecked for 13).
    c.execute(
        "INSERT INTO schema_migrations VALUES(?1,'future','2026-12-01T00:00:00.000Z')",
        [sqlite::SCHEMA_VERSION + 1],
    )
    .unwrap();
    drop(db);
    assert!(Backend::open(&path).is_err());
}

#[test]
fn data_scale_fifty_thousand_movements_stay_fast() {
    let s = shop();
    let items: Vec<Item> = (0..50)
        .map(|n| item(&s.db, &format!("Synthetic Scale {n:02}"), 0))
        .collect();
    let lines: Vec<(&str, &str, Option<&str>)> = items
        .iter()
        .map(|i| (i.id.as_str(), "2000", Some("100")))
        .collect();
    opening(&s.db, "open", START, &lines).unwrap();
    // 49,950 synthetic SALE rows written straight into the ledger (the triggers still check
    // every row), then each item's cache is moved to its last balance.
    let mut c = Connection::open(&s.path).unwrap();
    let business: String = c
        .query_row("SELECT id FROM businesses", [], |r| r.get(0))
        .unwrap();
    let seed = Instant::now();
    let tx = c.transaction().unwrap();
    {
        let mut insert = tx.prepare("INSERT INTO stock_movements(id,business_id,item_id,seq,business_date,kind,source_type,source_id,source_revision,source_position,qty_milli,value_paise,cost_status,balance_qty_milli,balance_value_paise,balance_unit_cost_millipaise,balance_cost_missing,created_at) VALUES(?1,?2,?3,?4,'2026-11-02','SALE','INVOICE',?5,1,0,-1000,-100,'EXACT',?6,?7,100000,0,'2026-11-02T00:00:00.000Z')").unwrap();
        let mut seq = 50;
        for round in 0..999_i64 {
            for (n, i) in items.iter().enumerate() {
                seq += 1;
                let left = 2000 - (round + 1);
                insert
                    .execute(params![
                        format!("scale-{seq}"),
                        business,
                        i.id,
                        seq,
                        format!("synthetic-bill-{n}"),
                        left * 1000,
                        left * 100
                    ])
                    .unwrap();
            }
        }
        tx.execute("UPDATE item_stock SET qty_milli=1001000,value_paise=100100,last_seq=(SELECT max(seq) FROM stock_movements m WHERE m.item_id=item_stock.item_id),updated_at='x'", []).unwrap();
    }
    tx.commit().unwrap();
    assert!(seed.elapsed() < Duration::from_secs(120));
    assert_eq!(count(&s, "stock_movements"), 50_000);

    let limit = Duration::from_secs(3);
    let timed = |label: &str, f: &dyn Fn()| {
        let start = Instant::now();
        f();
        let took = start.elapsed();
        assert!(took < limit, "{label} took {took:?}");
    };
    timed("health", &|| {
        s.db.health().unwrap();
    });
    timed("item stock list", &|| {
        assert_eq!(s.db.item_stock().unwrap().rows.len(), 50);
    });
    timed("first movement page", &|| {
        let page =
            s.db.item_stock_movements(StockMovementFilter {
                item_id: items[7].id.clone(),
                offset: 0,
                limit: 100,
            })
            .unwrap();
        assert_eq!(page.total_rows, 1000);
        assert_eq!(page.rows[0].balance_qty, "1001");
    });
    timed("last movement page", &|| {
        let page =
            s.db.item_stock_movements(StockMovementFilter {
                item_id: items[7].id.clone(),
                offset: 900,
                limit: 500,
            })
            .unwrap();
        assert_eq!(page.rows.last().unwrap().kind, "OPENING");
    });
    timed("sale posting", &|| {
        sale(
            &s,
            "after-scale",
            "2026-11-03",
            &[(&items[3].id, "1", "150")],
        );
    });
    timed("backup verify", &|| {
        let c = Connection::open(&s.path).unwrap();
        sqlite::validate_database_version(&c, sqlite::SCHEMA_VERSION).unwrap();
    });
    assert_eq!(stock_of(&s, &items[3].id).qty, "1000");
}

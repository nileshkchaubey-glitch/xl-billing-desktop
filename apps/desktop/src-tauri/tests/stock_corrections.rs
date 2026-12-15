//! Manual stock corrections: Adjust Stock, Stock Count and Fix Cost (#93, spec #48
//! section 4, FIN-13). Synthetic data only; every database lives in a temporary folder.
use rusqlite::{params, Connection};
use std::path::PathBuf;
use xl_billing_core::{infrastructure::sqlite, *};

const START: &str = "2026-11-01";
const U: i64 = 1000;

struct Shop {
    db: Backend,
    path: PathBuf,
    party: String,
    _dir: tempfile::TempDir,
}

fn shop() -> Shop {
    let dir = tempfile::tempdir().unwrap();
    let path = dir.path().join("corrections.sqlite3");
    let db = Backend::open(&path).unwrap();
    db.save_business(BusinessInput {
        name: "Synthetic Correction Wholesale".into(),
        address: "".into(),
        phone: "".into(),
    })
    .unwrap();
    let party = db
        .create_party(PartyInput {
            party_type: Default::default(),
            creation: None,
            city: "".into(),
            name: "Synthetic Correction Customer".into(),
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

fn item(db: &Backend, name: &str, precision: u8) -> String {
    db.create_item(ItemInput {
        name: name.into(),
        unit: if precision == 0 { "pcs" } else { "kg" }.into(),
        sale_rate_paise: "100".into(),
        qty_precision: precision,
        brand: "".into(),
        packing: "".into(),
    })
    .unwrap()
    .id
}

fn sale(s: &Shop, key: &str, lines: &[(&str, &str)]) -> Invoice {
    s.db.create_invoice(InvoiceInput {
        idempotency_key: key.into(),
        party_id: s.party.clone(),
        invoice_date: "2026-11-05".into(),
        due_date: None,
        notes: "Synthetic correction test".into(),
        lines: lines
            .iter()
            .map(|(item, qty)| LineInput {
                item_id: (*item).into(),
                packs: "".into(),
                qty: (*qty).into(),
                rate_paise: "200".into(),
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

fn opening(s: &Shop, key: &str, lines: &[(&str, &str, Option<&str>)]) {
    s.db.save_opening_stock(OpeningStockInput {
        idempotency_key: key.into(),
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

fn adjust(
    s: &Shop,
    key: &str,
    item: &str,
    counted: &str,
    rate: Option<&str>,
    reason: &str,
    note: &str,
) -> Result<StockCorrection, String> {
    s.db.adjust_stock(StockAdjustInput {
        idempotency_key: key.into(),
        item_id: item.into(),
        counted_qty: counted.into(),
        cost_rate_paise: rate.map(Into::into),
        reason: reason.into(),
        note: note.into(),
    })
}

fn count(
    s: &Shop,
    key: &str,
    lines: &[(&str, &str, Option<&str>)],
) -> Result<StockCorrection, String> {
    s.db.save_stock_count(StockCountInput {
        idempotency_key: key.into(),
        reason: "COUNT_DIFFERENCE".into(),
        note: "".into(),
        lines: lines
            .iter()
            .map(|(item, qty, rate)| StockCountLineInput {
                item_id: (*item).into(),
                counted_qty: (*qty).into(),
                cost_rate_paise: rate.map(Into::into),
            })
            .collect(),
    })
}

fn fix(s: &Shop, key: &str, item: &str, rate: &str) -> Result<StockCorrection, String> {
    s.db.fix_cost(FixCostInput {
        idempotency_key: key.into(),
        item_id: item.into(),
        cost_rate_paise: rate.into(),
        reason: "OPENING_MISTAKE".into(),
        note: "".into(),
    })
}

fn stock_of(s: &Shop, item: &str) -> ItemStockRow {
    s.db.item_stock()
        .unwrap()
        .rows
        .into_iter()
        .find(|row| row.item_id == item)
        .unwrap()
}

fn qty_value(s: &Shop, item: &str) -> (String, String) {
    let row = stock_of(s, item);
    (row.qty, row.value_paise)
}

fn db(s: &Shop) -> Connection {
    Connection::open(&s.path).unwrap()
}

fn rows(s: &Shop, table: &str) -> i64 {
    db(s)
        .query_row(&format!("SELECT count(*) FROM {table}"), [], |r| r.get(0))
        .unwrap()
}

/// (kind, qty, value, cost status) of every ledger row of one source.
fn source_rows(s: &Shop, source: &str) -> Vec<(String, i64, i64, String)> {
    db(s)
        .prepare("SELECT kind,qty_milli,value_paise,cost_status FROM stock_movements WHERE source_id=?1 ORDER BY seq")
        .unwrap()
        .query_map([source], |r| Ok((r.get(0)?, r.get(1)?, r.get(2)?, r.get(3)?)))
        .unwrap()
        .map(Result::unwrap)
        .collect()
}

fn ledger_ok(s: &Shop) {
    s.db.health().unwrap();
    sqlite::validate_database_version(&db(s), sqlite::SCHEMA_VERSION).unwrap();
}

/// Financial year of today in India, like the correction's business date.
fn this_year() -> String {
    let today = chrono::Utc::now()
        .with_timezone(&chrono::FixedOffset::east_opt(19_800).unwrap())
        .date_naive();
    use chrono::Datelike;
    let start = if today.month() < 4 {
        today.year() - 1
    } else {
        today.year()
    };
    format!("{start}-{:02}", (start + 1) % 100)
}

fn today() -> String {
    chrono::Utc::now()
        .with_timezone(&chrono::FixedOffset::east_opt(19_800).unwrap())
        .format("%Y-%m-%d")
        .to_string()
}

#[test]
fn example_3_negative_stock_then_adjust_minus_two_at_average() {
    let s = shop();
    let packet = item(&s.db, "Synthetic Packet", 0);
    opening(&s, "open", &[(&packet, "30", Some("120"))]);
    let bill = sale(&s, "sale-50", &[(&packet, "50")]);
    assert_eq!(
        source_rows(&s, &bill.id),
        vec![("SALE".into(), -50 * U, -6_000, "ESTIMATED".into())]
    );
    // Purchases come with #96: the "100 @ ₹1.30" fill is entered as an Adjust Stock that
    // adds units at a given rate, ending at the same 80 pkt worth ₹104.00.
    let fill = adjust(
        &s,
        "fill",
        &packet,
        "80",
        Some("130"),
        "COUNT_DIFFERENCE",
        "",
    )
    .unwrap();
    assert_eq!(fill.value_change_paise, "12800");
    assert_eq!(
        qty_value(&s, &packet),
        ("80".to_string(), "10400".to_string())
    );

    let saved = adjust(&s, "ex3", &packet, "78", None, "DAMAGED", "").unwrap();
    assert_eq!(saved.kind, "ADJUST");
    assert_eq!(saved.number, None);
    assert_eq!(saved.business_date, today());
    assert_eq!(saved.reason, "Damaged");
    assert_eq!(saved.value_change_paise, "-260");
    let line = &saved.lines[0];
    assert_eq!(
        (
            line.qty.as_str(),
            line.qty_change.as_str(),
            line.before_qty.as_str(),
            line.after_qty.as_str(),
            line.value_paise.as_str(),
            line.cost_status.as_str()
        ),
        ("78", "-2", "80", "78", "-260", "EXACT")
    );
    assert_eq!(line.before_unit_cost_millipaise.as_deref(), Some("130000"));
    assert_eq!(line.after_unit_cost_millipaise.as_deref(), Some("130000"));
    assert_eq!(
        source_rows(&s, &saved.id),
        vec![("ADJUSTMENT".into(), -2 * U, -260, "EXACT".into())]
    );
    assert_eq!(
        qty_value(&s, &packet),
        ("78".to_string(), "10140".to_string())
    );
    // The old sale bill still says 6,000 (owner answer 9a).
    assert_eq!(
        source_rows(&s, &bill.id),
        vec![("SALE".into(), -50 * U, -6_000, "ESTIMATED".into())]
    );
    assert_eq!(s.db.get_invoice(&bill.id).unwrap(), bill);

    // Audit: who/when/why with before and after balance.
    let (before, after): (String, String) = db(&s)
        .query_row(
            "SELECT before_json,after_json FROM audit_events WHERE action='STOCK_ADJUSTED' AND entity_id=?1",
            [&saved.id],
            |r| Ok((r.get(0)?, r.get(1)?)),
        )
        .unwrap();
    let before: serde_json::Value = serde_json::from_str(&before).unwrap();
    let after: serde_json::Value = serde_json::from_str(&after).unwrap();
    assert_eq!(before["balances"][0]["qty"], "80");
    assert_eq!(before["balances"][0]["valuePaise"], "10400");
    assert_eq!(after["balances"][0]["qty"], "78");
    assert_eq!(after["balances"][0]["valuePaise"], "10140");
    assert_eq!(after["correction"]["reason"], "Damaged");
    assert_eq!(after["actor"], "local-owner");

    // Corrections cannot be edited or deleted; a mistake needs another correction.
    let c = db(&s);
    assert!(c
        .execute(
            "UPDATE stock_corrections SET reason='x' WHERE id=?1",
            [&saved.id]
        )
        .is_err());
    assert!(c
        .execute(
            "DELETE FROM stock_correction_lines WHERE correction_id=?1",
            [&saved.id]
        )
        .is_err());
    // Counting the same qty again posts nothing and is refused for a single adjust.
    let same = adjust(&s, "same", &packet, "78", None, "DAMAGED", "").unwrap_err();
    assert!(same.contains("Nothing to adjust"), "{same}");
    ledger_ok(&s);
}

#[test]
fn count_from_negative_stock_uses_last_average_and_leaves_uncounted_items() {
    let s = shop();
    let foil = item(&s.db, "Synthetic Foil Roll", 0);
    let cup = item(&s.db, "Synthetic Cup", 0);
    let spoon = item(&s.db, "Synthetic Spoon", 0);
    opening(
        &s,
        "open",
        &[
            (&foil, "1", Some("4800")),
            (&cup, "120", Some("95")),
            (&spoon, "10", Some("50")),
        ],
    );
    sale(&s, "foil-5", &[(&foil, "5")]);
    assert_eq!(
        qty_value(&s, &foil),
        ("-4".to_string(), "-19200".to_string())
    );
    let spoon_before = stock_of(&s, &spoon);

    // Foil −4 → 0 at last average ₹48.00 = +₹192.00; Cup counted as in stock: no change.
    let saved = count(&s, "count-1", &[(&foil, "0", None), (&cup, "120", None)]).unwrap();
    assert_eq!(saved.kind, "COUNT");
    assert_eq!(saved.number, Some(format!("SC/{}/0001", this_year())));
    assert_eq!(saved.reason, "Count difference");
    assert_eq!(saved.value_change_paise, "19200");
    assert_eq!(saved.lines.len(), 2);
    let foil_line = &saved.lines[0];
    assert_eq!(
        (
            foil_line.before_qty.as_str(),
            foil_line.after_qty.as_str(),
            foil_line.qty_change.as_str(),
            foil_line.value_paise.as_str(),
        ),
        ("-4", "0", "4", "19200")
    );
    let cup_line = &saved.lines[1];
    assert_eq!(
        (
            cup_line.qty.as_str(),
            cup_line.qty_change.as_str(),
            cup_line.value_paise.as_str(),
            cup_line.cost_status.as_str()
        ),
        ("120", "0", "0", "NONE")
    );
    // One ADJUSTMENT for the changed item only; the unchanged line is stored but posts nothing.
    assert_eq!(
        source_rows(&s, &saved.id),
        vec![("ADJUSTMENT".into(), 4 * U, 19_200, "EXACT".into())]
    );
    assert_eq!(rows(&s, "stock_correction_lines WHERE correction_id IN (SELECT id FROM stock_corrections WHERE kind='COUNT')"), 2);
    assert_eq!(qty_value(&s, &foil), ("0".to_string(), "0".to_string()));
    assert_eq!(
        qty_value(&s, &cup),
        ("120".to_string(), "11400".to_string())
    );
    // Owner answer 8a: items not in the count stay as they are.
    assert_eq!(stock_of(&s, &spoon), spoon_before);
    ledger_ok(&s);
}

#[test]
fn added_units_use_given_rate_current_average_or_cost_missing() {
    let s = shop();
    let started = item(&s.db, "Synthetic Started Item", 0);
    let bowl = item(&s.db, "Synthetic Bowl", 0);
    let lid = item(&s.db, "Synthetic Lid", 0);
    let cup = item(&s.db, "Synthetic Cup", 0);
    opening(
        &s,
        "open",
        &[(&started, "1", Some("100")), (&cup, "120", Some("95"))],
    );

    // No cost known and none given: Cost missing (owner answer 6b).
    let missing = adjust(&s, "bowl", &bowl, "5", None, "COUNT_DIFFERENCE", "").unwrap();
    assert_eq!(missing.lines[0].cost_status, "MISSING");
    assert_eq!(missing.value_change_paise, "0");
    let row = stock_of(&s, &bowl);
    assert!(row.cost_missing);
    assert_eq!((row.qty.as_str(), row.value_paise.as_str()), ("5", "0"));

    // Given rate with decimals: 5 × ₹0.205 = 102.5 → 103 paise (half-up).
    let given = adjust(&s, "lid", &lid, "5", Some("20.5"), "COUNT_DIFFERENCE", "").unwrap();
    assert_eq!(given.lines[0].cost_rate_paise.as_deref(), Some("20.5"));
    assert_eq!(given.lines[0].cost_status, "EXACT");
    assert_eq!(given.value_change_paise, "103");
    assert!(!stock_of(&s, &lid).cost_missing);

    // No rate given: added units at the current average (₹0.95 each).
    let up = adjust(&s, "cup", &cup, "140", None, "COUNT_DIFFERENCE", "").unwrap();
    assert_eq!(up.value_change_paise, "1900");

    // A rate is only for added units.
    let err = adjust(&s, "down", &cup, "100", Some("95"), "DAMAGED", "").unwrap_err();
    assert!(err.contains("only when the count adds units"), "{err}");
    let err = count(&s, "down-count", &[(&cup, "100", Some("95"))]).unwrap_err();
    assert!(err.contains("only when the count adds units"), "{err}");

    // Fix Cost clears Cost missing and revalues the stock.
    let fixed = fix(&s, "fix-bowl", &bowl, "18").unwrap();
    assert_eq!(fixed.value_change_paise, "90");
    assert_eq!(fixed.lines[0].cost_status, "EXACT");
    assert!(!stock_of(&s, &bowl).cost_missing);

    // Invalid qty and rate text are refused without writing anything.
    let before = rows(&s, "stock_corrections");
    assert!(adjust(&s, "bad-qty", &cup, "1.5", None, "DAMAGED", "").is_err());
    assert!(adjust(&s, "neg-qty", &cup, "-1", None, "DAMAGED", "").is_err());
    assert!(adjust(&s, "bad-rate", &cup, "150", Some("1.2345"), "DAMAGED", "").is_err());
    assert!(fix(&s, "bad-fix", &cup, "-5").is_err());
    assert_eq!(rows(&s, "stock_corrections"), before);
    ledger_ok(&s);
}

#[test]
fn stock_count_numbers_follow_the_year_and_failures_consume_none() {
    let s = shop();
    let a = item(&s.db, "Synthetic A", 0);
    let b = item(&s.db, "Synthetic B", 0);
    opening(
        &s,
        "open",
        &[(&a, "10", Some("100")), (&b, "10", Some("100"))],
    );
    let year = this_year();

    let first = count(&s, "c1", &[(&a, "9", None)]).unwrap();
    assert_eq!(first.number, Some(format!("SC/{year}/0001")));

    // Failures inside the save roll back the number: duplicate item, unknown item,
    // a bad qty on the last line, an empty or too long sheet.
    let corrections = rows(&s, "stock_corrections");
    let movements = rows(&s, "stock_movements");
    let dup = count(&s, "c-dup", &[(&a, "8", None), (&a, "7", None)]).unwrap_err();
    assert!(dup.contains("listed twice"), "{dup}");
    assert!(count(
        &s,
        "c-missing",
        &[(&a, "8", None), ("no-such-item", "1", None)]
    )
    .is_err());
    let bad = count(&s, "c-bad", &[(&b, "8", None), (&a, "x", None)]).unwrap_err();
    assert!(bad.contains("Synthetic A"), "{bad}");
    assert!(count(&s, "c-empty", &[]).is_err());
    let many: Vec<(&str, &str, Option<&str>)> = (0..501).map(|_| (a.as_str(), "1", None)).collect();
    assert!(count(&s, "c-many", &many).is_err());
    assert_eq!(rows(&s, "stock_corrections"), corrections);
    assert_eq!(rows(&s, "stock_movements"), movements);
    assert_eq!(
        rows(&s, "stock_operations WHERE idempotency_key LIKE 'c-%'"),
        0
    );

    // Next save takes 0002: no gap. A count with no differences is still a record.
    let second = count(&s, "c2", &[(&a, "9", None), (&b, "10", None)]).unwrap();
    assert_eq!(second.number, Some(format!("SC/{year}/0002")));
    assert_eq!(second.value_change_paise, "0");
    assert!(source_rows(&s, &second.id).is_empty());
    // Adjust Stock and Fix Cost are not numbered and do not move the count series.
    assert_eq!(
        adjust(&s, "adj", &a, "5", None, "LOST_MISSING", "")
            .unwrap()
            .number,
        None
    );
    assert_eq!(fix(&s, "fix", &b, "120").unwrap().number, None);
    let third = count(&s, "c3", &[(&b, "11", None)]).unwrap();
    assert_eq!(third.number, Some(format!("SC/{year}/0003")));

    // Numbers are unique per business even if a row is forced in by hand.
    let c = db(&s);
    let business: String = c
        .query_row("SELECT id FROM businesses", [], |r| r.get(0))
        .unwrap();
    assert!(c
        .execute(
            "INSERT INTO stock_corrections(id,business_id,kind,number,business_date,reason,created_at) VALUES('x',?1,'COUNT',?2,?3,'x','x')",
            params![business, format!("SC/{year}/0003"), today()],
        )
        .is_err());
    ledger_ok(&s);
}

#[test]
fn retry_with_the_same_key_saves_once() {
    let s = shop();
    let a = item(&s.db, "Synthetic A", 0);
    opening(&s, "open", &[(&a, "10", Some("100"))]);

    let first = adjust(&s, "k-adj", &a, "8", None, "DAMAGED", "").unwrap();
    let movements = rows(&s, "stock_movements");
    let audits = rows(&s, "audit_events");
    // Same request again (for example a double click): same record, nothing new.
    assert_eq!(
        adjust(&s, "k-adj", &a, " 8 ", None, "DAMAGED", "").unwrap(),
        first
    );
    assert_eq!(rows(&s, "stock_movements"), movements);
    assert_eq!(rows(&s, "audit_events"), audits);
    assert_eq!(qty_value(&s, &a), ("8".to_string(), "800".to_string()));
    let err = adjust(&s, "k-adj", &a, "7", None, "DAMAGED", "").unwrap_err();
    assert!(err.contains("already saved different stock data"), "{err}");

    let counted = count(&s, "k-count", &[(&a, "6", None)]).unwrap();
    assert_eq!(count(&s, "k-count", &[(&a, "6", None)]).unwrap(), counted);
    assert!(count(&s, "k-count", &[(&a, "5", None)]).is_err());
    assert_eq!(
        count(&s, "k-count-2", &[(&a, "5", None)]).unwrap().number,
        Some(format!("SC/{}/0002", this_year()))
    );

    let fixed = fix(&s, "k-fix", &a, "150").unwrap();
    assert_eq!(fix(&s, "k-fix", &a, "150").unwrap(), fixed);
    assert!(fix(&s, "k-fix", &a, "160").is_err());
    // A key used by another kind of save is not reused.
    assert!(fix(&s, "k-adj", &a, "150").is_err());
    assert_eq!(rows(&s, "stock_corrections WHERE kind!='OPENING'"), 4);
    ledger_ok(&s);
}

#[test]
fn reason_is_required_and_other_needs_text() {
    let s = shop();
    let a = item(&s.db, "Synthetic A", 0);
    opening(&s, "open", &[(&a, "10", Some("100"))]);
    let before = rows(&s, "stock_corrections");
    for (reason, note) in [
        ("", ""),
        ("BROKEN", ""),
        ("damaged", ""),
        ("OTHER", ""),
        ("OTHER", "   "),
    ] {
        let err = adjust(&s, "r", &a, "9", None, reason, note).unwrap_err();
        assert!(err.contains("reason") || err.contains("Reason"), "{err}");
    }
    let long = "x".repeat(201);
    assert!(adjust(&s, "r", &a, "9", None, "DAMAGED", &long).is_err());
    let mut input = StockCountInput {
        idempotency_key: "r-count".into(),
        reason: "".into(),
        note: "".into(),
        lines: vec![StockCountLineInput {
            item_id: a.clone(),
            counted_qty: "9".into(),
            cost_rate_paise: None,
        }],
    };
    assert!(s.db.save_stock_count(input.clone()).is_err());
    input.reason = "OTHER".into();
    assert!(s.db.save_stock_count(input).is_err());
    assert!(s
        .db
        .fix_cost(FixCostInput {
            idempotency_key: "r-fix".into(),
            item_id: a.clone(),
            cost_rate_paise: "120".into(),
            reason: "OTHER".into(),
            note: "".into(),
        })
        .is_err());
    assert_eq!(rows(&s, "stock_corrections"), before);

    let other = adjust(&s, "other", &a, "9", None, "OTHER", " Found in godown ").unwrap();
    assert_eq!(other.reason, "Other: Found in godown");
    let noted = adjust(&s, "noted", &a, "8", None, "LOST_MISSING", "Rat damage").unwrap();
    assert_eq!(noted.reason, "Lost/Missing: Rat damage");
    let opening_fix = adjust(&s, "plain", &a, "7", None, "OPENING_MISTAKE", "").unwrap();
    assert_eq!(opening_fix.reason, "Opening mistake");
    let reason: String = db(&s)
        .query_row(
            "SELECT reason FROM stock_movements WHERE source_id=?1",
            [&other.id],
            |r| r.get(0),
        )
        .unwrap();
    assert_eq!(reason, "Other: Found in godown");
}

#[test]
fn fix_cost_revalues_positive_stock_and_never_changes_old_sales() {
    let s = shop();
    let a = item(&s.db, "Synthetic A", 0);
    opening(&s, "open", &[(&a, "100", Some("10"))]);
    let old = sale(&s, "old", &[(&a, "40")]);
    assert_eq!(
        source_rows(&s, &old.id),
        vec![("SALE".into(), -40 * U, -400, "EXACT".into())]
    );

    let fixed = fix(&s, "fix", &a, "12").unwrap();
    assert_eq!(fixed.kind, "FIX_COST");
    assert_eq!(fixed.reason, "Opening mistake");
    assert_eq!(fixed.value_change_paise, "120");
    let line = &fixed.lines[0];
    assert_eq!(
        (
            line.qty.as_str(),
            line.qty_change.as_str(),
            line.before_qty.as_str(),
            line.after_qty.as_str(),
            line.cost_rate_paise.as_deref(),
        ),
        ("60", "0", "60", "60", Some("12"))
    );
    assert_eq!(line.before_unit_cost_millipaise.as_deref(), Some("10000"));
    assert_eq!(line.after_unit_cost_millipaise.as_deref(), Some("12000"));
    assert_eq!(
        source_rows(&s, &fixed.id),
        vec![("COST_ADJUSTMENT".into(), 0, 120, "EXACT".into())]
    );
    assert_eq!(qty_value(&s, &a), ("60".to_string(), "720".to_string()));
    // Same rate again changes nothing and is refused.
    let err = fix(&s, "same", &a, "12.000").unwrap_err();
    assert!(err.contains("Nothing to fix"), "{err}");
    // Owner answer 9a: the old bill keeps its frozen cost; new sales use the new rate.
    assert_eq!(
        source_rows(&s, &old.id),
        vec![("SALE".into(), -40 * U, -400, "EXACT".into())]
    );
    assert_eq!(s.db.get_invoice(&old.id).unwrap(), old);
    let new = sale(&s, "new", &[(&a, "10")]);
    assert_eq!(source_rows(&s, &new.id)[0].2, -120);
    // Cancelling the old bill still returns it at its frozen ₹4.00, not the new rate.
    s.db.cancel_invoice(CancelInvoiceInput {
        invoice_id: old.id.clone(),
        expected_revision: old.revision,
        idempotency_key: "cancel-old".into(),
        reason: "Synthetic cancel".into(),
    })
    .unwrap();
    assert_eq!(
        source_rows(&s, &old.id)[1],
        ("SALE_REVERSAL".into(), 40 * U, 400, "EXACT".into())
    );

    let audits = rows(&s, "audit_events WHERE action='STOCK_COST_FIXED'");
    assert_eq!(audits, 1);
    ledger_ok(&s);
}

#[test]
fn fix_cost_on_negative_or_empty_stock_only_sets_the_rate() {
    let s = shop();
    let a = item(&s.db, "Synthetic A", 0);
    let fresh = item(&s.db, "Synthetic Fresh", 0);
    opening(&s, "open", &[(&a, "1", Some("100"))]);
    sale(&s, "short", &[(&a, "3")]);
    assert_eq!(qty_value(&s, &a), ("-2".to_string(), "-200".to_string()));

    let fixed = fix(&s, "fix", &a, "150").unwrap();
    assert_eq!(fixed.value_change_paise, "0");
    assert_eq!(
        source_rows(&s, &fixed.id),
        vec![("COST_ADJUSTMENT".into(), 0, 0, "EXACT".into())]
    );
    let row = stock_of(&s, &a);
    assert_eq!((row.qty.as_str(), row.value_paise.as_str()), ("-2", "-200"));
    assert_eq!(row.unit_cost_millipaise.as_deref(), Some("150000"));
    // The next short sale is estimated at the new rate.
    let next = sale(&s, "next", &[(&a, "1")]);
    assert_eq!(
        source_rows(&s, &next.id),
        vec![("SALE".into(), -U, -150, "ESTIMATED".into())]
    );

    // An item with no stock rows yet: the rate is set for future estimates.
    let set = fix(&s, "fresh", &fresh, "0.333").unwrap();
    assert_eq!(set.lines[0].cost_rate_paise.as_deref(), Some("0.333"));
    assert_eq!(set.lines[0].before_unit_cost_millipaise, None);
    assert_eq!(
        set.lines[0].after_unit_cost_millipaise.as_deref(),
        Some("333")
    );
    assert_eq!(
        stock_of(&s, &fresh).unit_cost_millipaise.as_deref(),
        Some("333")
    );
    ledger_ok(&s);
}

#[test]
fn corrections_are_refused_before_stock_starts() {
    let s = shop();
    let a = item(&s.db, "Synthetic A", 0);
    for err in [
        adjust(&s, "a", &a, "5", None, "DAMAGED", "").unwrap_err(),
        count(&s, "c", &[(&a, "5", None)]).unwrap_err(),
        fix(&s, "f", &a, "100").unwrap_err(),
    ] {
        assert!(err.contains("Stock has not started"), "{err}");
    }
    // A start date after today (PC clock moved back): refused until that date.
    let c = db(&s);
    let business: String = c
        .query_row("SELECT id FROM businesses", [], |r| r.get(0))
        .unwrap();
    c.execute(
        "INSERT INTO stock_settings(business_id,start_date,started_at,created_at) VALUES(?1,'9998-01-01','x','x')",
        [&business],
    )
    .unwrap();
    for err in [
        adjust(&s, "a", &a, "5", None, "DAMAGED", "").unwrap_err(),
        count(&s, "c", &[(&a, "5", None)]).unwrap_err(),
        fix(&s, "f", &a, "100").unwrap_err(),
    ] {
        assert!(err.contains("Stock starts on 9998-01-01"), "{err}");
    }
    assert_eq!(rows(&s, "stock_corrections"), 0);
    assert_eq!(rows(&s, "stock_movements"), 0);
    assert_eq!(rows(&s, "stock_operations"), 0);
}

#[test]
fn mixed_sequence_keeps_item_stock_equal_to_ledger_and_lists_newest_first() {
    let s = shop();
    let a = item(&s.db, "Synthetic A", 0);
    let b = item(&s.db, "Synthetic B", 3);
    let c = item(&s.db, "Synthetic C", 0);
    opening(
        &s,
        "open",
        &[(&a, "50", Some("120")), (&b, "12.5", Some("4875"))],
    );
    let bill = sale(&s, "s1", &[(&a, "20"), (&b, "2.25")]);
    adjust(&s, "m1", &a, "28", None, "DAMAGED", "").unwrap();
    count(
        &s,
        "m2",
        &[
            (&a, "30", None),
            (&b, "10.125", None),
            (&c, "4", Some("75")),
        ],
    )
    .unwrap();
    sale(&s, "s2", &[(&c, "6"), (&a, "1")]);
    fix(&s, "m3", &c, "80").unwrap();
    fix(&s, "m4", &b, "5000.5").unwrap();
    s.db.cancel_invoice(CancelInvoiceInput {
        invoice_id: bill.id.clone(),
        expected_revision: bill.revision,
        idempotency_key: "cancel".into(),
        reason: "Synthetic cancel".into(),
    })
    .unwrap();
    count(&s, "m5", &[(&c, "0", None), (&a, "0", None)]).unwrap();
    adjust(&s, "m6", &b, "0.5", None, "OTHER", "Synthetic note").unwrap();
    ledger_ok(&s);
    for item in [&a, &b, &c] {
        let (q, v): (i64, i64) = db(&s)
            .query_row(
                "SELECT sum(qty_milli),sum(value_paise) FROM stock_movements WHERE item_id=?1",
                [item],
                |r| Ok((r.get(0)?, r.get(1)?)),
            )
            .unwrap();
        let cached: (i64, i64) = db(&s)
            .query_row(
                "SELECT qty_milli,value_paise FROM item_stock WHERE item_id=?1",
                [item],
                |r| Ok((r.get(0)?, r.get(1)?)),
            )
            .unwrap();
        assert_eq!(cached, (q, v));
    }
    assert_eq!(qty_value(&s, &a), ("0".to_string(), "0".to_string()));
    assert_eq!(stock_of(&s, &b).qty, "0.5");

    // Newest first (business date, then save order); opening is last.
    let page =
        s.db.list_stock_corrections(StockCorrectionFilter {
            kind: None,
            from_date: None,
            to_date: None,
            offset: 0,
            limit: 3,
        })
        .unwrap();
    assert_eq!(page.total_rows, 7);
    let kinds: Vec<&str> = page.rows.iter().map(|r| r.kind.as_str()).collect();
    assert_eq!(kinds, ["ADJUST", "COUNT", "FIX_COST"]);
    assert_eq!(page.rows[0].reason, "Other: Synthetic note");
    assert_eq!(page.rows[1].lines.len(), 2);
    let last =
        s.db.list_stock_corrections(StockCorrectionFilter {
            kind: None,
            from_date: None,
            to_date: None,
            offset: 6,
            limit: 3,
        })
        .unwrap();
    assert_eq!(last.rows.len(), 1);
    assert_eq!(last.rows[0].kind, "OPENING");
    assert_eq!(last.rows[0].lines[1].value_paise, "60938"); // 12.5 kg × ₹48.75
    let counts =
        s.db.list_stock_corrections(StockCorrectionFilter {
            kind: Some("COUNT".into()),
            from_date: Some(today()),
            to_date: Some(today()),
            offset: 0,
            limit: 100,
        })
        .unwrap();
    assert_eq!(counts.total_rows, 2);
    let numbers: Vec<_> = counts
        .rows
        .iter()
        .map(|r| r.number.clone().unwrap())
        .collect();
    let year = this_year();
    assert_eq!(
        numbers,
        [format!("SC/{year}/0002"), format!("SC/{year}/0001")]
    );
    // Each correction's value change is the sum of its ledger rows.
    for row in counts.rows {
        let sum: i64 = db(&s)
            .query_row(
                "SELECT COALESCE(sum(value_paise),0) FROM stock_movements WHERE source_id=?1",
                [&row.id],
                |r| r.get(0),
            )
            .unwrap();
        assert_eq!(row.value_change_paise, sum.to_string());
    }
    let before_start =
        s.db.list_stock_corrections(StockCorrectionFilter {
            kind: None,
            from_date: None,
            to_date: Some("2026-10-31".into()),
            offset: 0,
            limit: 10,
        })
        .unwrap();
    assert_eq!(before_start.total_rows, 0);
    for bad in [
        StockCorrectionFilter {
            kind: Some("SALE".into()),
            from_date: None,
            to_date: None,
            offset: 0,
            limit: 10,
        },
        StockCorrectionFilter {
            kind: None,
            from_date: Some("2026-13-01".into()),
            to_date: None,
            offset: 0,
            limit: 10,
        },
        StockCorrectionFilter {
            kind: None,
            from_date: None,
            to_date: None,
            offset: -1,
            limit: 10,
        },
        StockCorrectionFilter {
            kind: None,
            from_date: None,
            to_date: None,
            offset: 0,
            limit: 101,
        },
    ] {
        assert!(s.db.list_stock_corrections(bad).is_err());
    }

    // Drift injected behind the app's back fails the health check loudly.
    let raw = db(&s);
    raw.execute_batch("DROP TRIGGER item_stock_update_guard")
        .unwrap();
    raw.execute(
        "UPDATE item_stock SET value_paise=value_paise+1 WHERE item_id=?1",
        [&c],
    )
    .unwrap();
    assert!(s.db.health().is_err());
}

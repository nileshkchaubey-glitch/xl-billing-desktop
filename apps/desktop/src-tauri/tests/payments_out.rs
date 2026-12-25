//! Payment-Out (#100, spec #48 sections 5, 6 and 12, FIN-15). Synthetic data only; every
//! database lives in a temporary folder.
use rusqlite::{params, Connection};
use std::path::PathBuf;
use xl_billing_core::{infrastructure::sqlite, *};

struct Shop {
    db: Backend,
    path: PathBuf,
    supplier: String,
    other_supplier: String,
    customer: String,
    item: String,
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
    let path = dir.path().join("payments-out.sqlite3");
    let db = Backend::open(&path).unwrap();
    db.save_business(BusinessInput {
        name: "Synthetic Payment-Out Wholesale".into(),
        address: "".into(),
        phone: "".into(),
    })
    .unwrap();
    let supplier = party(&db, "Synthetic Supplier One", PartyType::Supplier);
    let other_supplier = party(&db, "Synthetic Supplier Two", PartyType::Supplier);
    let customer = party(&db, "Synthetic Customer One", PartyType::Customer);
    let item = db
        .create_item(ItemInput {
            name: "Synthetic Container".into(),
            unit: "pcs".into(),
            sale_rate_paise: "200".into(),
            qty_precision: 0,
            brand: "".into(),
            packing: "".into(),
        })
        .unwrap()
        .id;
    Shop {
        db,
        path,
        supplier,
        other_supplier,
        customer,
        item,
        _dir: dir,
    }
}

fn bill_input(
    s: &Shop,
    supplier: &str,
    key: &str,
    date: &str,
    qty: &str,
    rate: &str,
) -> PurchaseInput {
    PurchaseInput {
        idempotency_key: key.into(),
        supplier_id: supplier.into(),
        supplier_bill_no: "".into(),
        bill_date: date.into(),
        due_date: None,
        notes: "Synthetic purchase".into(),
        lines: vec![PurchaseLineInput {
            item_id: s.item.clone(),
            packs: "".into(),
            qty: qty.into(),
            rate_kind: "UNIT".into(),
            rate_paise: rate.into(),
        }],
        discount: DiscountInput {
            kind: "AMOUNT".into(),
            value: "0".into(),
        },
        other_charges_label: "".into(),
        other_charges_paise: "".into(),
        round_off_paise: Some("0".into()),
        editor_state: None,
        paid_now: None,
    }
}

/// A bill of qty × ₹1 (100 paise) for `supplier`: total = qty × 100 paise.
fn buy(s: &Shop, supplier: &str, key: &str, date: &str, qty: &str) -> PurchaseBill {
    s.db.create_purchase(bill_input(s, supplier, key, date, qty, "100"))
        .unwrap()
}

/// (kind, target, amount, expected due)
type A<'a> = (&'a str, &'a str, &'a str, &'a str);

fn payment(
    supplier: &str,
    key: &str,
    date: &str,
    amount: &str,
    allocations: &[A<'_>],
) -> SupplierPaymentInput {
    SupplierPaymentInput {
        idempotency_key: key.into(),
        supplier_id: supplier.into(),
        payment_date: date.into(),
        amount_paise: amount.into(),
        method: "UPI".into(),
        reference: "Synthetic ref".into(),
        notes: "".into(),
        allocations: allocations
            .iter()
            .map(|(kind, id, amount, due)| SupplierPaymentAllocationInput {
                kind: (*kind).into(),
                target_id: (*id).into(),
                amount_paise: (*amount).into(),
                expected_due_paise: (*due).into(),
            })
            .collect(),
    }
}

fn pay(
    s: &Shop,
    key: &str,
    date: &str,
    amount: &str,
    allocations: &[A<'_>],
) -> Result<SupplierPayment, String> {
    s.db.create_payment_out(payment(&s.supplier, key, date, amount, allocations))
}

fn reverse(s: &Shop, id: &str, key: &str) -> Result<SupplierPaymentDetail, String> {
    s.db.reverse_payment_out(ReversePaymentOutInput {
        payment_id: id.into(),
        idempotency_key: key.into(),
        reason: "Synthetic wrong payment".into(),
    })
}

fn to_pay(s: &Shop, supplier: &str) -> SupplierToPay {
    s.db.supplier_to_pay(supplier).unwrap()
}

fn count(s: &Shop, sql: &str) -> i64 {
    Connection::open(&s.path)
        .unwrap()
        .query_row(sql, [], |r| r.get(0))
        .unwrap()
}

fn purchase(s: &Shop, id: &str) -> PurchaseBill {
    s.db.get_purchase(id).unwrap().purchase
}

fn opening(s: &Shop, supplier: &str, key: &str, amount: &str) -> Result<OpeningPayable, String> {
    s.db.create_opening_payable(OpeningPayableInput {
        idempotency_key: key.into(),
        supplier_id: supplier.into(),
        opening_date: "2026-10-01".into(),
        amount_paise: amount.into(),
        notes: "Synthetic old dues".into(),
    })
}

#[test]
fn exact_allocation_pays_bills_and_updates_to_pay() {
    let s = shop();
    let one = buy(&s, &s.supplier, "b1", "2026-12-01", "100"); // 10,000
    let two = buy(&s, &s.supplier, "b2", "2026-12-02", "50"); // 5,000
    assert_eq!(to_pay(&s, &s.supplier).to_pay_paise, "15000");
    let input = payment(
        &s.supplier,
        "p1",
        "2026-12-05",
        "12000",
        &[
            ("PURCHASE", &two.id, "2000", "5000"),
            ("purchase", &one.id, "10000", "10000"),
        ],
    );
    let p = s.db.create_payment_out(input.clone()).unwrap();
    assert_eq!(p.status, "ACTIVE");
    assert_eq!(p.source, "PAYMENT_OUT");
    assert_eq!(p.method, "UPI");
    assert_eq!(p.allocations.len(), 2);
    assert_eq!(p.allocations[0].reference, one.purchase_number);
    assert_eq!(p.allocations[0].amount_paise, "10000");
    assert_eq!(p.allocations[1].amount_paise, "2000");
    let (a, b) = (purchase(&s, &one.id), purchase(&s, &two.id));
    assert_eq!(
        (a.paid_paise.as_str(), a.to_pay_paise.as_str()),
        ("10000", "0")
    );
    assert_eq!(
        (b.paid_paise.as_str(), b.to_pay_paise.as_str()),
        ("2000", "3000")
    );
    let t = to_pay(&s, &s.supplier);
    assert_eq!(
        (
            t.purchases_paise.as_str(),
            t.opening_paise.as_str(),
            t.paid_paise.as_str(),
            t.to_pay_paise.as_str()
        ),
        ("15000", "0", "12000", "3000")
    );
    let open = s.db.supplier_open_bills(&s.supplier).unwrap();
    assert_eq!(open.len(), 1);
    assert_eq!(
        (open[0].id.as_str(), open[0].due_paise.as_str()),
        (two.id.as_str(), "3000")
    );
    // Same key and data: the same payment, nothing new. Same key, other data: refused.
    assert_eq!(s.db.create_payment_out(input).unwrap(), p);
    let err = pay(
        &s,
        "p1",
        "2026-12-05",
        "3000",
        &[("PURCHASE", &two.id, "3000", "3000")],
    )
    .unwrap_err();
    assert!(err.contains("different"), "{err}");
    assert_eq!(count(&s, "SELECT count(*) FROM supplier_payments"), 1);
    assert_eq!(
        count(
            &s,
            "SELECT count(*) FROM audit_events WHERE action='PAYMENT_OUT'"
        ),
        1
    );
    let page =
        s.db.list_payments_out(SupplierPaymentFilter {
            supplier_id: Some(s.supplier.clone()),
            from_date: None,
            to_date: None,
            status: None,
            offset: 0,
            limit: 50,
        })
        .unwrap();
    assert_eq!(
        (page.total_rows, page.active_total_paise.as_str()),
        (1, "12000")
    );
    assert_eq!(s.db.get_payment_out(&p.id).unwrap().payment, p);
    // The purchase list shows the same paid and To pay.
    let list =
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
    let row = list.rows.iter().find(|r| r.id == two.id).unwrap();
    assert_eq!(
        (row.paid_paise.as_str(), row.to_pay_paise.as_str()),
        ("2000", "3000")
    );
    s.db.health().unwrap();
}

#[test]
fn sum_mismatch_and_bad_inputs_are_refused_and_save_nothing() {
    let s = shop();
    let one = buy(&s, &s.supplier, "b1", "2026-12-01", "100");
    let id = one.id.as_str();
    let cases: Vec<(SupplierPaymentInput, &str)> = vec![
        (
            payment(
                &s.supplier,
                "x1",
                "2026-12-05",
                "6000",
                &[("PURCHASE", id, "5000", "10000")],
            ),
            "exactly equal",
        ),
        (
            payment(
                &s.supplier,
                "x2",
                "2026-12-05",
                "4000",
                &[("PURCHASE", id, "5000", "10000")],
            ),
            "exactly equal",
        ),
        (
            payment(
                &s.supplier,
                "x3",
                "2026-12-05",
                "0",
                &[("PURCHASE", id, "0", "10000")],
            ),
            "positive",
        ),
        (
            payment(&s.supplier, "x4", "2026-12-05", "5000", &[]),
            "positive amount",
        ),
        (
            payment(
                &s.supplier,
                "x5",
                "2026-12-05",
                "5000",
                &[
                    ("PURCHASE", id, "0", "10000"),
                    ("OPENING", "o", "5000", "5000"),
                ],
            ),
            "positive",
        ),
        (
            payment(
                &s.supplier,
                "x6",
                "2026-12-05",
                "2000",
                &[
                    ("PURCHASE", id, "1000", "10000"),
                    ("PURCHASE", id, "1000", "10000"),
                ],
            ),
            "only once",
        ),
        (
            payment(
                &s.supplier,
                "x7",
                "2026-12-05",
                "1000",
                &[("INVOICE", id, "1000", "10000")],
            ),
            "PURCHASE",
        ),
        (
            payment(
                &s.supplier,
                "purchase:x",
                "2026-12-05",
                "1000",
                &[("PURCHASE", id, "1000", "10000")],
            ),
            "Reserved",
        ),
        (
            payment(
                &s.supplier,
                "x9",
                "2026-13-05",
                "1000",
                &[("PURCHASE", id, "1000", "10000")],
            ),
            "date",
        ),
        (
            payment(
                &s.supplier,
                "x10",
                "2026-12-05",
                "-1000",
                &[("PURCHASE", id, "-1000", "10000")],
            ),
            "paise",
        ),
    ];
    for (input, expected) in cases {
        let err = s.db.create_payment_out(input).unwrap_err();
        assert!(err.contains(expected), "{expected}: {err}");
    }
    let mut bad_method = payment(
        &s.supplier,
        "x11",
        "2026-12-05",
        "1000",
        &[("PURCHASE", id, "1000", "10000")],
    );
    bad_method.method = "Cheque".into();
    assert!(s
        .db
        .create_payment_out(bad_method)
        .unwrap_err()
        .contains("method"));
    let many: Vec<(String, String)> = (0..501)
        .map(|i| (format!("t{i}"), "1".to_string()))
        .collect();
    let allocations: Vec<A<'_>> = many
        .iter()
        .map(|(t, a)| ("PURCHASE", t.as_str(), a.as_str(), "1"))
        .collect();
    let err =
        s.db.create_payment_out(payment(
            &s.supplier,
            "x12",
            "2026-12-05",
            "501",
            &allocations,
        ))
        .unwrap_err();
    assert!(err.contains("1–500"), "{err}");
    assert_eq!(count(&s, "SELECT count(*) FROM supplier_payments"), 0);
    assert_eq!(
        count(&s, "SELECT count(*) FROM supplier_payment_allocations"),
        0
    );
    assert_eq!(to_pay(&s, &s.supplier).to_pay_paise, "10000");
}

#[test]
fn wrong_supplier_and_customer_party_are_refused() {
    let s = shop();
    let one = buy(&s, &s.supplier, "b1", "2026-12-01", "100");
    let err =
        s.db.create_payment_out(payment(
            &s.other_supplier,
            "w1",
            "2026-12-05",
            "1000",
            &[("PURCHASE", &one.id, "1000", "10000")],
        ))
        .unwrap_err();
    assert!(err.contains("another supplier"), "{err}");
    let err =
        s.db.create_payment_out(payment(
            &s.customer,
            "w2",
            "2026-12-05",
            "1000",
            &[("PURCHASE", &one.id, "1000", "10000")],
        ))
        .unwrap_err();
    assert!(err.contains("Customer"), "{err}");
    let err = pay(
        &s,
        "w3",
        "2026-12-05",
        "1000",
        &[("PURCHASE", "missing", "1000", "10000")],
    )
    .unwrap_err();
    assert!(err.contains("not found"), "{err}");
    assert_eq!(count(&s, "SELECT count(*) FROM supplier_payments"), 0);
    // The database refuses the same mistakes without Rust.
    let c = Connection::open(&s.path).unwrap();
    let business: String = c
        .query_row("SELECT id FROM businesses", [], |r| r.get(0))
        .unwrap();
    let insert = "INSERT INTO supplier_payments(id,business_id,supplier_id,payment_date,amount_paise,method,source,idempotency_key,request_hash,created_at) VALUES(?1,?2,?3,'2026-12-05',1000,'CASH','PAYMENT_OUT',?1,'0000000000000000000000000000000000000000000000000000000000000000','2026-12-05T00:00:00.000Z')";
    assert!(c
        .execute(insert, params!["raw-customer", business, s.customer])
        .is_err());
    c.execute(insert, params!["raw-other", business, s.other_supplier])
        .unwrap();
    let err = c
        .execute(
            "INSERT INTO supplier_payment_allocations(id,payment_id,purchase_id,amount_paise) VALUES('a','raw-other',?1,1000)",
            [&one.id],
        )
        .unwrap_err()
        .to_string();
    assert!(err.contains("mismatch"), "{err}");
}

#[test]
fn over_due_stale_due_and_early_date_are_refused() {
    let s = shop();
    let one = buy(&s, &s.supplier, "b1", "2026-12-01", "100");
    let err = pay(
        &s,
        "o1",
        "2026-12-05",
        "10001",
        &[("PURCHASE", &one.id, "10001", "10000")],
    )
    .unwrap_err();
    assert!(err.contains("more than its To pay"), "{err}");
    pay(
        &s,
        "o2",
        "2026-12-05",
        "4000",
        &[("PURCHASE", &one.id, "4000", "10000")],
    )
    .unwrap();
    // The screen still shows the old due: refused, nothing saved.
    let err = pay(
        &s,
        "o3",
        "2026-12-06",
        "1000",
        &[("PURCHASE", &one.id, "1000", "10000")],
    )
    .unwrap_err();
    assert!(err.contains("changed") && err.contains("60.00"), "{err}");
    let err = pay(
        &s,
        "o4",
        "2026-12-06",
        "6001",
        &[("PURCHASE", &one.id, "6001", "6000")],
    )
    .unwrap_err();
    assert!(err.contains("more than its To pay"), "{err}");
    // A payment dated before the bill.
    let err = pay(
        &s,
        "o5",
        "2026-11-30",
        "1000",
        &[("PURCHASE", &one.id, "1000", "6000")],
    )
    .unwrap_err();
    assert!(err.contains("before the date"), "{err}");
    assert_eq!(count(&s, "SELECT count(*) FROM supplier_payments"), 1);
    // Same day as the bill is fine, and the exact rest clears it.
    pay(
        &s,
        "o6",
        "2026-12-01",
        "6000",
        &[("PURCHASE", &one.id, "6000", "6000")],
    )
    .unwrap();
    assert_eq!(to_pay(&s, &s.supplier).to_pay_paise, "0");
    assert!(s.db.supplier_open_bills(&s.supplier).unwrap().is_empty());
    // Database guard: no allocation beyond the bill's due.
    let c = Connection::open(&s.path).unwrap();
    let business: String = c
        .query_row("SELECT id FROM businesses", [], |r| r.get(0))
        .unwrap();
    c.execute("INSERT INTO supplier_payments(id,business_id,supplier_id,payment_date,amount_paise,method,source,idempotency_key,request_hash,created_at) VALUES('raw',?1,?2,'2026-12-05',1000,'CASH','PAYMENT_OUT','raw','0000000000000000000000000000000000000000000000000000000000000000','2026-12-05T00:00:00.000Z')", params![business, s.supplier]).unwrap();
    let err = c
        .execute("INSERT INTO supplier_payment_allocations(id,payment_id,purchase_id,amount_paise) VALUES('a','raw',?1,1)", [&one.id])
        .unwrap_err()
        .to_string();
    assert!(err.contains("exceeds"), "{err}");
}

#[test]
fn reversal_restores_dues_moves_to_bin_and_is_idempotent() {
    let s = shop();
    let one = buy(&s, &s.supplier, "b1", "2026-12-01", "100");
    let p = pay(
        &s,
        "r1",
        "2026-12-05",
        "10000",
        &[("PURCHASE", &one.id, "10000", "10000")],
    )
    .unwrap();
    assert_eq!(to_pay(&s, &s.supplier).to_pay_paise, "0");
    let blank = s.db.reverse_payment_out(ReversePaymentOutInput {
        payment_id: p.id.clone(),
        idempotency_key: "rev-blank".into(),
        reason: "  ".into(),
    });
    assert!(blank.unwrap_err().contains("reason"));
    let detail = reverse(&s, &p.id, "rev-1").unwrap();
    assert_eq!(detail.payment.status, "REVERSED");
    assert_eq!(
        detail.payment.reversal_reason.as_deref(),
        Some("Synthetic wrong payment")
    );
    let entry = detail.bin_entry.clone().unwrap();
    assert_eq!(
        (entry.amount_paise.as_str(), entry.method.as_str()),
        ("10000", "UPI")
    );
    assert_eq!(entry.supplier_name, "Synthetic Supplier One");
    // Allocations stay as history but no longer count.
    assert_eq!(
        count(&s, "SELECT count(*) FROM supplier_payment_allocations"),
        1
    );
    assert_eq!(purchase(&s, &one.id).to_pay_paise, "10000");
    assert_eq!(to_pay(&s, &s.supplier).to_pay_paise, "10000");
    // Replay returns the same result; the key cannot be reused for other data.
    assert_eq!(reverse(&s, &p.id, "rev-1").unwrap(), detail);
    let other = s.db.reverse_payment_out(ReversePaymentOutInput {
        payment_id: p.id.clone(),
        idempotency_key: "rev-1".into(),
        reason: "Other reason".into(),
    });
    assert!(other.unwrap_err().contains("different"));
    assert!(reverse(&s, &p.id, "rev-2")
        .unwrap_err()
        .contains("already reversed"));
    assert_eq!(
        count(&s, "SELECT count(*) FROM supplier_payment_bin_entries"),
        1
    );
    assert_eq!(
        count(
            &s,
            "SELECT count(*) FROM audit_events WHERE action='PAYMENT_OUT_REVERSED'"
        ),
        1
    );
    assert_eq!(s.db.get_payment_out(&p.id).unwrap(), detail);
    // The bill can be paid again.
    pay(
        &s,
        "r2",
        "2026-12-06",
        "10000",
        &[("PURCHASE", &one.id, "10000", "10000")],
    )
    .unwrap();
    // The database keeps everything immutable.
    let c = Connection::open(&s.path).unwrap();
    assert!(c
        .execute(
            "UPDATE supplier_payments SET notes='x' WHERE id=?1",
            [&p.id]
        )
        .is_err());
    assert!(c.execute("DELETE FROM supplier_payments", []).is_err());
    assert!(c
        .execute("DELETE FROM supplier_payment_allocations", [])
        .is_err());
    assert!(c
        .execute("UPDATE supplier_payment_bin_entries SET reason='x'", [])
        .is_err());
    assert!(c
        .execute("DELETE FROM supplier_payment_bin_entries", [])
        .is_err());
    let business: String = c
        .query_row("SELECT id FROM businesses", [], |r| r.get(0))
        .unwrap();
    let fake = c.execute(
        "INSERT INTO supplier_payment_bin_entries(id,business_id,payment_id,deleted_at,reason,idempotency_key,request_hash,original_snapshot_json,original_snapshot_hash,payment_date,reference,supplier_name,method,amount_paise) SELECT '00000000-0000-0000-0000-000000000000',?1,id,'2026-12-06T00:00:00.000Z','x','fake','0000000000000000000000000000000000000000000000000000000000000000','{}','0000000000000000000000000000000000000000000000000000000000000000',payment_date,reference,'Synthetic Supplier One',method,'10000' FROM supplier_payments WHERE idempotency_key='r2'",
        [&business],
    );
    assert!(fake.unwrap_err().to_string().contains("matching reversal"));
    s.db.health().unwrap();
}

#[test]
fn opening_to_pay_is_once_per_supplier_allocatable_and_correctable() {
    let s = shop();
    assert!(opening(&s, &s.customer, "op-c", "50000")
        .unwrap_err()
        .contains("Customer"));
    assert!(opening(&s, &s.supplier, "op-0", "0")
        .unwrap_err()
        .contains("more than 0"));
    let mut future = OpeningPayableInput {
        idempotency_key: "op-f".into(),
        supplier_id: s.supplier.clone(),
        opening_date: "2999-01-01".into(),
        amount_paise: "100".into(),
        notes: "".into(),
    };
    assert!(s
        .db
        .create_opening_payable(future.clone())
        .unwrap_err()
        .contains("future"));
    let o = opening(&s, &s.supplier, "op-1", "50000").unwrap();
    assert_eq!(
        (o.amount_paise.as_str(), o.due_paise.as_str(), o.revision),
        ("50000", "50000", 1)
    );
    assert_eq!(opening(&s, &s.supplier, "op-1", "50000").unwrap(), o);
    assert!(opening(&s, &s.supplier, "op-1", "40000")
        .unwrap_err()
        .contains("different"));
    assert!(opening(&s, &s.supplier, "op-2", "100")
        .unwrap_err()
        .contains("already has"));
    future.idempotency_key = "op-x".into();
    future.opening_date = "2026-10-01".into();
    future.supplier_id = s.other_supplier.clone();
    s.db.create_opening_payable(future).unwrap();
    // The database also allows only one per supplier.
    let c = Connection::open(&s.path).unwrap();
    let raw = c.execute("INSERT INTO opening_payables(id,business_id,supplier_id,opening_date,idempotency_key,request_hash,created_at) SELECT 'raw',business_id,supplier_id,opening_date,'raw',request_hash,created_at FROM opening_payables WHERE id=?1", [&o.id]);
    assert!(raw.unwrap_err().to_string().contains("UNIQUE"));

    let one = buy(&s, &s.supplier, "b1", "2026-12-01", "100");
    let t = to_pay(&s, &s.supplier);
    assert_eq!(
        (
            t.purchases_paise.as_str(),
            t.opening_paise.as_str(),
            t.to_pay_paise.as_str()
        ),
        ("10000", "50000", "60000")
    );
    let open = s.db.supplier_open_bills(&s.supplier).unwrap();
    assert_eq!(
        open.iter().map(|d| d.kind.as_str()).collect::<Vec<_>>(),
        ["OPENING", "PURCHASE"]
    );
    // Payment before the opening date is refused.
    let err = pay(
        &s,
        "po0",
        "2026-09-30",
        "100",
        &[("OPENING", &o.id, "100", "50000")],
    )
    .unwrap_err();
    assert!(err.contains("before the date"), "{err}");
    pay(
        &s,
        "po1",
        "2026-12-05",
        "30000",
        &[
            ("OPENING", &o.id, "20000", "50000"),
            ("PURCHASE", &one.id, "10000", "10000"),
        ],
    )
    .unwrap();
    let t = to_pay(&s, &s.supplier);
    assert_eq!(
        (t.paid_paise.as_str(), t.to_pay_paise.as_str()),
        ("30000", "30000")
    );
    // Another supplier's opening cannot be paid.
    let other =
        s.db.list_opening_payables(Some(s.other_supplier.clone()))
            .unwrap();
    let err = pay(
        &s,
        "po2",
        "2026-12-05",
        "100",
        &[("OPENING", &other[0].id, "100", "100")],
    )
    .unwrap_err();
    assert!(err.contains("another supplier"), "{err}");
    // Corrections: never below paid, stale revision refused, replay safe.
    let correct = |key: &str, amount: &str, revision: i64| {
        s.db.correct_opening_payable(OpeningPayableCorrectionInput {
            id: o.id.clone(),
            expected_revision: revision,
            amount_paise: amount.into(),
            reason: "Synthetic recount".into(),
            idempotency_key: key.into(),
        })
    };
    assert!(correct("c0", "19999", 1).unwrap_err().contains("below"));
    let fixed = correct("c1", "60000", 1).unwrap();
    assert_eq!((fixed.revision, fixed.due_paise.as_str()), (2, "40000"));
    assert_eq!(correct("c1", "60000", 1).unwrap(), fixed);
    assert!(correct("c2", "70000", 1).unwrap_err().contains("changed"));
    assert_eq!(to_pay(&s, &s.supplier).to_pay_paise, "40000");
    assert_eq!(s.db.list_opening_payables(None).unwrap().len(), 2);
    let st =
        s.db.supplier_statement(SupplierStatementFilter {
            supplier_id: s.supplier.clone(),
            from_date: None,
            to_date: None,
        })
        .unwrap();
    let kinds: Vec<_> = st.rows.iter().map(|r| r.kind.as_str()).collect();
    assert_eq!(
        kinds,
        [
            "OPENING_PAYABLE",
            "PURCHASE",
            "PAYMENT_OUT",
            "OPENING_PAYABLE_CORRECTION"
        ]
    );
    assert_eq!(st.rows[3].added_paise, "10000");
    assert_eq!(st.closing_balance_paise, "40000");
    // Database: opening history and versions are immutable; a version below paid is refused.
    assert!(c
        .execute("UPDATE opening_payable_versions SET amount_paise=1", [])
        .is_err());
    assert!(c.execute("DELETE FROM opening_payables", []).is_err());
    let err = c
        .execute(
            "INSERT INTO opening_payable_versions VALUES(?1,3,100,'2099-01-01','x','t')",
            [&o.id],
        )
        .unwrap_err()
        .to_string();
    assert!(err.contains("invariant"), "{err}");
    // A supplier with only an opening To pay or Payment-Out cannot become Customer only.
    let err =
        s.db.update_party(PartyUpdateInput {
            party_id: s.other_supplier.clone(),
            name: "Synthetic Supplier Two".into(),
            phone: "".into(),
            address: "".into(),
            city: "".into(),
            party_type: Some(PartyType::Customer),
        })
        .unwrap_err();
    assert!(err.contains("opening To pay"), "{err}");
    s.db.health().unwrap();
}

#[test]
fn paid_now_on_a_purchase_is_one_atomic_save() {
    let s = shop();
    s.db.save_opening_stock(OpeningStockInput {
        idempotency_key: "open".into(),
        start_date: "2026-11-01".into(),
        lines: vec![OpeningStockLine {
            item_id: s.item.clone(),
            qty: "10".into(),
            cost_rate_paise: Some("100".into()),
        }],
    })
    .unwrap();
    let mut input = bill_input(&s, &s.supplier, "pn-1", "2026-12-01", "100", "100");
    input.paid_now = Some(PaidNowInput {
        amount_paise: "4000".into(),
        method: "cash".into(),
        reference: " Counter ".into(),
    });
    let bill = s.db.create_purchase(input.clone()).unwrap();
    assert_eq!(
        (
            bill.total_paise.as_str(),
            bill.paid_paise.as_str(),
            bill.to_pay_paise.as_str()
        ),
        ("10000", "4000", "6000")
    );
    let page =
        s.db.list_payments_out(SupplierPaymentFilter {
            supplier_id: None,
            from_date: None,
            to_date: None,
            status: Some("ACTIVE".into()),
            offset: 0,
            limit: 10,
        })
        .unwrap();
    assert_eq!(page.rows.len(), 1);
    let p = &page.rows[0];
    assert_eq!(
        (
            p.source.as_str(),
            p.purchase_id.as_deref(),
            p.method.as_str(),
            p.reference.as_str()
        ),
        ("PAID_NOW", Some(bill.id.as_str()), "CASH", "Counter")
    );
    assert_eq!(
        (p.payment_date.as_str(), p.amount_paise.as_str()),
        ("2026-12-01", "4000")
    );
    assert_eq!(p.allocations[0].target_id, bill.id);
    // Replay: the same bill, no second payment.
    assert_eq!(s.db.create_purchase(input.clone()).unwrap(), bill);
    assert_eq!(count(&s, "SELECT count(*) FROM supplier_payments"), 1);
    assert_eq!(
        count(
            &s,
            "SELECT count(*) FROM audit_events WHERE action='PAYMENT_OUT_PAID_NOW'"
        ),
        1
    );
    // Paid now above the total, zero, or with a bad method: refused before any number is used.
    for (amount, method, expected) in [
        ("10001", "CASH", "more than the bill total"),
        ("0", "CASH", "more than 0"),
        ("100", "CARD", "method"),
    ] {
        let mut bad = bill_input(&s, &s.supplier, "pn-bad", "2026-12-02", "100", "100");
        bad.paid_now = Some(PaidNowInput {
            amount_paise: amount.into(),
            method: method.into(),
            reference: "".into(),
        });
        let err = s.db.create_purchase(bad.clone()).unwrap_err();
        assert!(err.contains(expected), "{expected}: {err}");
        assert!(s.db.preview_purchase(bad).is_err());
    }
    assert_eq!(count(&s, "SELECT count(*) FROM purchase_bills"), 1);
    // A late failure in the payment rolls back the bill, its number and its stock.
    let movements = count(&s, "SELECT count(*) FROM stock_movements");
    let c = Connection::open(&s.path).unwrap();
    c.execute_batch("CREATE TRIGGER synthetic_fail BEFORE INSERT ON supplier_payment_allocations BEGIN SELECT RAISE(ABORT,'Synthetic allocation failure'); END;").unwrap();
    let mut second = bill_input(&s, &s.supplier, "pn-2", "2026-12-02", "50", "100");
    second.paid_now = Some(PaidNowInput {
        amount_paise: "5000".into(),
        method: "BANK".into(),
        reference: "".into(),
    });
    assert!(s
        .db
        .create_purchase(second.clone())
        .unwrap_err()
        .contains("Synthetic allocation failure"));
    assert_eq!(count(&s, "SELECT count(*) FROM purchase_bills"), 1);
    assert_eq!(count(&s, "SELECT count(*) FROM supplier_payments"), 1);
    assert_eq!(count(&s, "SELECT count(*) FROM stock_movements"), movements);
    assert_eq!(count(&s, "SELECT next_sequence FROM purchase_series"), 2);
    c.execute_batch("DROP TRIGGER synthetic_fail;").unwrap();
    let saved = s.db.create_purchase(second).unwrap();
    assert_eq!(saved.purchase_number, "PUR/2026-27/000002");
    assert_eq!(saved.to_pay_paise, "0");
    assert_eq!(to_pay(&s, &s.supplier).to_pay_paise, "6000");
    // An edit cannot carry Paid now.
    let mut edit = bill_input(&s, &s.supplier, "pn-edit", "2026-12-01", "100", "100");
    edit.paid_now = Some(PaidNowInput {
        amount_paise: "100".into(),
        method: "CASH".into(),
        reference: "".into(),
    });
    let err =
        s.db.amend_purchase(AmendPurchaseInput {
            purchase_id: bill.id.clone(),
            expected_revision: bill.revision,
            input: edit,
            reason: "Synthetic".into(),
        })
        .unwrap_err();
    assert!(err.contains("only for a new bill"), "{err}");
    s.db.health().unwrap();
}

#[test]
fn purchase_edit_cancel_and_bin_wait_until_payment_out_is_reversed() {
    let s = shop();
    let one = buy(&s, &s.supplier, "b1", "2026-12-01", "100");
    let p = pay(
        &s,
        "e1",
        "2026-12-05",
        "100",
        &[("PURCHASE", &one.id, "100", "10000")],
    )
    .unwrap();
    let amend = |key: &str, revision: i64| {
        s.db.amend_purchase(AmendPurchaseInput {
            purchase_id: one.id.clone(),
            expected_revision: revision,
            input: bill_input(&s, &s.supplier, key, "2026-12-01", "90", "100"),
            reason: "Synthetic edit".into(),
        })
    };
    let cancel = |key: &str, revision: i64| {
        s.db.cancel_purchase(CancelPurchaseInput {
            purchase_id: one.id.clone(),
            expected_revision: revision,
            idempotency_key: key.into(),
            reason: "Synthetic cancel".into(),
        })
    };
    assert!(amend("a1", 1)
        .unwrap_err()
        .contains("reverse the Payment-Out"));
    assert!(cancel("c1", 1)
        .unwrap_err()
        .contains("reverse the Payment-Out"));
    let bin = s.db.move_purchase_to_bin(MovePurchaseToBinInput {
        purchase_id: one.id.clone(),
        expected_revision: 1,
        idempotency_key: "bin1".into(),
        reason: "Synthetic".into(),
    });
    assert!(bin.unwrap_err().contains("reverse the Payment-Out"));
    // The database refuses the same without Rust.
    let c = Connection::open(&s.path).unwrap();
    c.execute(
        "INSERT INTO purchase_edit_context VALUES(?1,1,'CANCELLED')",
        [&one.id],
    )
    .unwrap();
    let err = c
        .execute(
            "UPDATE purchase_bills SET status='CANCELLED',revision=2 WHERE id=?1",
            [&one.id],
        )
        .unwrap_err()
        .to_string();
    assert!(err.contains("Paid purchase"), "{err}");
    c.execute("DELETE FROM purchase_edit_context", []).unwrap();
    // After the reversal the bill can be edited, then cancelled.
    reverse(&s, &p.id, "e-rev").unwrap();
    let edited = amend("a2", 1).unwrap();
    assert_eq!(
        (edited.total_paise.as_str(), edited.to_pay_paise.as_str()),
        ("9000", "9000")
    );
    let cancelled = cancel("c2", edited.revision).unwrap();
    assert_eq!(
        (cancelled.status.as_str(), cancelled.to_pay_paise.as_str()),
        ("CANCELLED", "0")
    );
    assert_eq!(to_pay(&s, &s.supplier).to_pay_paise, "0");
    // A cancelled bill cannot be paid.
    let err = pay(
        &s,
        "e2",
        "2026-12-06",
        "100",
        &[("PURCHASE", &one.id, "100", "0")],
    )
    .unwrap_err();
    assert!(err.contains("cancelled"), "{err}");
    s.db.health().unwrap();
}

#[test]
fn both_party_keeps_to_pay_and_to_receive_separate_with_a_running_statement() {
    let s = shop();
    let both = party(&s.db, "Synthetic Both Party", PartyType::Both);
    let invoice =
        s.db.create_invoice(InvoiceInput {
            idempotency_key: "sale-1".into(),
            party_id: both.clone(),
            invoice_date: "2026-12-01".into(),
            due_date: None,
            notes: "".into(),
            lines: vec![LineInput {
                item_id: s.item.clone(),
                packs: "".into(),
                qty: "100".into(),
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
        .unwrap();
    s.db.create_payment(PaymentInput {
        idempotency_key: "in-1".into(),
        party_id: both.clone(),
        payment_date: "2026-12-02".into(),
        amount_paise: "5000".into(),
        method: "Cash".into(),
        reference: "".into(),
        notes: "".into(),
        allocations: vec![PaymentAllocation {
            invoice_id: invoice.id.clone(),
            amount_paise: "5000".into(),
        }],
        opening_allocations: vec![],
    })
    .unwrap();
    let one = buy(&s, &both, "b1", "2026-12-01", "70"); // 7,000
    let two = buy(&s, &both, "b2", "2026-12-03", "30"); // 3,000
    let p1 =
        s.db.create_payment_out(payment(
            &both,
            "o1",
            "2026-12-04",
            "3000",
            &[("PURCHASE", &one.id, "3000", "7000")],
        ))
        .unwrap();
    let p2 =
        s.db.create_payment_out(payment(
            &both,
            "o2",
            "2026-12-05",
            "3000",
            &[("PURCHASE", &two.id, "3000", "3000")],
        ))
        .unwrap();
    let _ = p1;
    // Wrong payment on bill two: reverse it, then cancel the bill.
    s.db.reverse_payment_out(ReversePaymentOutInput {
        payment_id: p2.id.clone(),
        idempotency_key: "o2-rev".into(),
        reason: "Synthetic duplicate".into(),
    })
    .unwrap();
    s.db.cancel_purchase(CancelPurchaseInput {
        purchase_id: two.id.clone(),
        expected_revision: 1,
        idempotency_key: "b2-cancel".into(),
        reason: "Synthetic return".into(),
    })
    .unwrap();
    // To receive (sales side) and To pay (purchase side) are never netted.
    let receivable =
        s.db.bootstrap()
            .unwrap()
            .parties
            .into_iter()
            .find(|p| p.id == both)
            .unwrap()
            .outstanding_paise;
    assert_eq!(receivable, "15000");
    let t = s.db.supplier_to_pay(&both).unwrap();
    assert_eq!(
        (
            t.purchases_paise.as_str(),
            t.paid_paise.as_str(),
            t.to_pay_paise.as_str()
        ),
        ("7000", "3000", "4000")
    );
    let st = |from: Option<&str>, to: Option<&str>| {
        s.db.supplier_statement(SupplierStatementFilter {
            supplier_id: both.clone(),
            from_date: from.map(Into::into),
            to_date: to.map(Into::into),
        })
        .unwrap()
    };
    let all = st(None, None);
    let view: Vec<_> = all
        .rows
        .iter()
        .map(|r| {
            (
                r.kind.as_str(),
                r.added_paise.as_str(),
                r.paid_paise.as_str(),
            )
        })
        .collect();
    // No sale or Payment-In rows; payment two and its reversal both appear.
    assert_eq!(
        &view[..4],
        &[
            ("PURCHASE", "7000", "0"),
            ("PURCHASE", "3000", "0"),
            ("PAYMENT_OUT", "0", "3000"),
            ("PAYMENT_OUT", "0", "3000")
        ]
    );
    assert_eq!(
        view[4..].iter().map(|v| v.0).collect::<Vec<_>>(),
        ["PAYMENT_OUT_REVERSED", "PURCHASE_CANCELLED"]
    );
    assert_eq!(
        all.rows
            .iter()
            .map(|r| r.balance_paise.as_str())
            .collect::<Vec<_>>()[..4],
        ["7000", "10000", "7000", "4000"]
    );
    assert_eq!(all.closing_balance_paise, t.to_pay_paise);
    assert_eq!(
        (all.added_paise.as_str(), all.paid_paise.as_str()),
        ("13000", "9000")
    );
    // A from date folds earlier rows into the opening balance.
    let later = st(Some("2026-12-04"), Some("2026-12-04"));
    assert_eq!(later.opening_balance_paise, "10000");
    assert_eq!(later.rows.len(), 1);
    assert_eq!(later.closing_balance_paise, "7000");
    assert!(s
        .db
        .supplier_statement(SupplierStatementFilter {
            supplier_id: both.clone(),
            from_date: Some("2026-12-05".into()),
            to_date: Some("2026-12-04".into()),
        })
        .is_err());
    s.db.health().unwrap();
}

const SCHEMA_FOURTEEN: &[&str] = &[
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
    include_str!("../migrations/0014_purchases.sql"),
];

fn table_rows(c: &Connection, table: &str) -> Vec<String> {
    let mut s = c
        .prepare(&format!("SELECT * FROM {table} ORDER BY rowid"))
        .unwrap();
    let n = s.column_count();
    s.query_map([], |r| {
        Ok((0..n)
            .map(|i| format!("{:?}", r.get_ref(i).unwrap()))
            .collect::<Vec<_>>()
            .join("|"))
    })
    .unwrap()
    .map(Result::unwrap)
    .collect()
}

#[test]
fn schema_fourteen_upgrade_keeps_data_and_pays_old_bills() {
    let dir = tempfile::tempdir().unwrap();
    let path = dir.path().join("schema-fourteen.sqlite3");
    let mut c = Connection::open(&path).unwrap();
    c.execute_batch("CREATE TABLE schema_migrations (version INTEGER PRIMARY KEY, checksum TEXT NOT NULL, applied_at TEXT NOT NULL);").unwrap();
    let tx = c.transaction().unwrap();
    for (index, sql) in SCHEMA_FOURTEEN.iter().enumerate() {
        tx.execute_batch(sql).unwrap();
        tx.execute(
            "INSERT INTO schema_migrations VALUES(?1,?2,'2026-12-01T00:00:00.000Z')",
            params![index as i64 + 1, sqlite::checksum(sql.as_bytes())],
        )
        .unwrap();
    }
    tx.execute_batch("
        INSERT INTO businesses(id,name,created_at,updated_at) VALUES('b','Synthetic Fourteen','2026-12-01','2026-12-01');
        INSERT INTO parties(id,business_id,name,party_type,created_at,updated_at) VALUES('p','b','Synthetic Old Supplier','SUPPLIER','2026-12-01','2026-12-01');
        INSERT INTO items(id,business_id,name,unit,sale_rate_paise,qty_precision,created_at,updated_at) VALUES('i','b','Synthetic Old Item','pcs',500,0,'2026-12-01','2026-12-01');
        INSERT INTO purchase_series VALUES('s','b','2026-27',2);
        INSERT INTO purchase_bills(id,business_id,supplier_id,series_id,financial_year,purchase_number,idempotency_key,request_hash,bill_date,subtotal_paise,discount_kind,discount_value,discount_paise,total_paise,supplier_name_snapshot,supplier_phone_snapshot,supplier_address_snapshot,created_at,updated_at)
          VALUES('pb','b','p','s','2026-27','PUR/2026-27/000001','old-key','h','2026-12-01',500,'AMOUNT','0',0,500,'Synthetic Old Supplier','','','2026-12-01T00:00:00.000Z','2026-12-01T00:00:00.000Z');
        INSERT INTO purchase_lines VALUES('l','pb',0,'i','Synthetic Old Item','pcs','','',0,NULL,'5','5',5000,'UNIT',100,500,100);
        INSERT INTO purchase_revisions VALUES('pb',1,'SAVED','Original saved purchase','{\"id\":\"pb\"}','2026-12-01T00:00:00.000Z');
    ").unwrap();
    tx.commit().unwrap();
    sqlite::validate_database_version(&c, 14).unwrap();
    let tables = [
        "businesses",
        "parties",
        "items",
        "purchase_series",
        "purchase_bills",
        "purchase_lines",
        "purchase_revisions",
    ];
    let before: Vec<_> = tables.iter().map(|t| table_rows(&c, t)).collect();
    drop(c);

    let db = Backend::open(&path).unwrap();
    assert_eq!(db.health().unwrap().schema_version, sqlite::SCHEMA_VERSION);
    let c = Connection::open(&path).unwrap();
    for (table, rows) in tables.iter().zip(&before) {
        // Migration 0017 adds empty columns.
        let added = match *table {
            "items" => "|Null|Null",
            "purchase_lines" => "|Null",
            _ => "",
        };
        let rows: Vec<_> = rows.iter().map(|row| format!("{row}{added}")).collect();
        assert_eq!(table_rows(&c, table), rows, "{table}");
    }
    for table in [
        "opening_payables",
        "opening_payable_versions",
        "supplier_payments",
        "supplier_payment_allocations",
        "payment_out_operations",
        "supplier_payment_bin_entries",
    ] {
        let n: i64 = c
            .query_row(&format!("SELECT count(*) FROM {table}"), [], |r| r.get(0))
            .unwrap();
        assert_eq!(n, 0, "{table}");
    }
    assert!(dir.path().join("verified-backups").exists());
    // The old bill is due in full and can be paid at once.
    let old = db.supplier_open_bills("p").unwrap();
    assert_eq!(old.len(), 1);
    assert_eq!(
        (
            old[0].reference.as_str(),
            old[0].paid_paise.as_str(),
            old[0].due_paise.as_str()
        ),
        ("PUR/2026-27/000001", "0", "500")
    );
    db.create_payment_out(payment(
        "p",
        "after-upgrade",
        "2026-12-02",
        "500",
        &[("PURCHASE", "pb", "500", "500")],
    ))
    .unwrap();
    assert_eq!(db.supplier_to_pay("p").unwrap().to_pay_paise, "0");
    // An older app refuses the upgraded file.
    c.execute(
        "INSERT INTO schema_migrations VALUES(?1,'future','2026-12-01T00:00:00.000Z')",
        [sqlite::SCHEMA_VERSION + 1],
    )
    .unwrap();
    drop(db);
    assert!(Backend::open(&path).is_err());
}

#[test]
fn reversed_future_payment_does_not_block_a_correction_of_the_opening_to_pay() {
    let s = shop();
    let o = opening(&s, &s.supplier, "op-1", "50000").unwrap();
    let correct = |key: &str| {
        s.db.correct_opening_payable(OpeningPayableCorrectionInput {
            id: o.id.clone(),
            expected_revision: 1,
            amount_paise: "60000".into(),
            reason: "Synthetic recount".into(),
            idempotency_key: key.into(),
        })
    };
    let wrong_year = pay(
        &s,
        "wrong-year",
        "2099-01-05",
        "20000",
        &[("OPENING", &o.id, "20000", "50000")],
    )
    .unwrap();
    // While the payment is active, its date still limits the correction.
    assert!(correct("c0").unwrap_err().contains("allocated payment"));
    reverse(&s, &wrong_year.id, "undo").unwrap();
    assert_eq!(correct("c1").unwrap().due_paise, "60000");
    assert_eq!(to_pay(&s, &s.supplier).to_pay_paise, "60000");
}

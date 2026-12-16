//! Synthetic only: atomic CSV master application; no existing business files.
use rusqlite::Connection;
use xl_billing_core::application::master_batch::*;
use xl_billing_core::*;

fn setup() -> (tempfile::TempDir, Backend, Party, Item, Item) {
    let tmp = tempfile::tempdir().unwrap();
    let db = Backend::open(tmp.path().join("synthetic.sqlite3")).unwrap();
    db.save_business(BusinessInput {
        name: "Synthetic Business".into(),
        address: "".into(),
        phone: "".into(),
    })
    .unwrap();
    let p = db
        .create_party(PartyInput {
            party_type: Default::default(),
            name: "Synthetic ग्राहक".into(),
            phone: "111".into(),
            address: "A".into(),
            city: "Surat".into(),
            creation: None,
        })
        .unwrap();
    let i1 = db
        .create_item(ItemInput {
            name: "Synthetic Box".into(),
            brand: "B".into(),
            packing: "12".into(),
            unit: "pcs".into(),
            qty_precision: 0,
            sale_rate_paise: "420".into(),
        })
        .unwrap();
    let i2 = db
        .create_item(ItemInput {
            name: "Synthetic Spoon".into(),
            brand: "C".into(),
            packing: "50".into(),
            unit: "pcs".into(),
            qty_precision: 0,
            sale_rate_paise: "600".into(),
        })
        .unwrap();
    (tmp, db, p, i1, i2)
}
fn row(i: &Item, name: &str, rate: &str) -> MasterBatchRow {
    MasterBatchRow {
        id: i.id.clone(),
        name: name.into(),
        brand: i.brand.clone(),
        packing: i.packing.clone(),
        sale_rate_paise: rate.into(),
        phone: String::new(),
        address: String::new(),
        city: String::new(),
        party_type: None,
    }
}
fn party_row(p: &Party, name: &str) -> MasterBatchRow {
    MasterBatchRow {
        id: p.id.clone(),
        name: name.into(),
        phone: p.phone.clone(),
        address: p.address.clone(),
        city: p.city.clone(),
        party_type: None,
        brand: String::new(),
        packing: String::new(),
        sale_rate_paise: String::new(),
    }
}
#[test]
fn two_items_commit_atomically_with_one_audit_each_and_immutable_invoice() {
    let (tmp, db, p, i1, i2) = setup();
    let invoice = db
        .create_invoice(InvoiceInput {
            idempotency_key: "synthetic-sale".into(),
            party_id: p.id.clone(),
            invoice_date: "2000-01-01".into(),
            due_date: None,
            notes: "".into(),
            lines: vec![LineInput {
                item_id: i1.id.clone(),
                packs: "".into(),
                qty: "2".into(),
                rate_paise: "420".into(),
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
    let original = db.get_invoice(&invoice.id).unwrap();
    let plan = db
        .prepare_master_batch(MasterBatchRequest {
            kind: "ITEMS".into(),
            rows: vec![
                row(&i1, "Synthetic Box updated", "9007199254740993"),
                row(&i2, "Synthetic Spoon updated", "800"),
            ],
        })
        .unwrap();
    assert!(plan.entries.iter().all(|entry| entry.revision >= 1));
    assert_eq!(
        db.apply_master_batch(plan.clone(), false).unwrap_err(),
        "Review and explicitly confirm the master updates first"
    );
    assert_eq!(
        db.apply_master_batch(plan.clone(), true).unwrap().updated,
        2
    );
    assert!(db
        .apply_master_batch(plan, true)
        .unwrap_err()
        .contains("Master changed since preview"));
    let masters = db.bootstrap().unwrap().items;
    assert_eq!(
        masters
            .iter()
            .find(|x| x.id == i1.id)
            .unwrap()
            .sale_rate_paise,
        "9007199254740993"
    );
    assert_eq!(
        masters.iter().find(|x| x.id == i2.id).unwrap().name,
        "Synthetic Spoon updated"
    );
    assert_eq!(db.get_invoice(&invoice.id).unwrap(), original);
    let c = Connection::open(tmp.path().join("synthetic.sqlite3")).unwrap();
    for id in [&i1.id, &i2.id] {
        let count:i64=c.query_row("SELECT count(*) FROM audit_events WHERE entity_type='item' AND entity_id=?1 AND action='UPDATED'",[id],|r|r.get(0)).unwrap();
        assert_eq!(count, 1);
    }
}
#[test]
fn stale_audit_revision_aborts_whole_batch_before_any_write() {
    let (_, db, _, i1, i2) = setup();
    let plan = db
        .prepare_master_batch(MasterBatchRequest {
            kind: "ITEMS".into(),
            rows: vec![
                row(&i1, "First changed", "500"),
                row(&i2, "Second changed", "700"),
            ],
        })
        .unwrap();
    db.update_item(ItemUpdateInput {
        item_id: i2.id.clone(),
        name: i2.name.clone(),
        brand: "external change".into(),
        packing: i2.packing.clone(),
        sale_rate_paise: i2.sale_rate_paise.clone(),
    })
    .unwrap();
    assert!(db
        .apply_master_batch(plan, true)
        .unwrap_err()
        .contains("Master changed since preview"));
    assert_eq!(
        db.bootstrap()
            .unwrap()
            .items
            .into_iter()
            .find(|i| i.id == i1.id)
            .unwrap()
            .name,
        i1.name
    );
}
#[test]
fn duplicate_name_validation_and_invalid_money_never_write_first_row() {
    let (_, db, _, i1, i2) = setup();
    assert!(db
        .prepare_master_batch(MasterBatchRequest {
            kind: "ITEMS".into(),
            rows: vec![row(&i1, "Same", "500"), row(&i2, "Same", "700")]
        })
        .is_err());
    assert!(db
        .prepare_master_batch(MasterBatchRequest {
            kind: "ITEMS".into(),
            rows: vec![
                row(&i1, "Valid modified", "500"),
                row(&i2, "Invalid modified", "-1")
            ]
        })
        .is_err());
    assert_eq!(
        db.bootstrap()
            .unwrap()
            .items
            .into_iter()
            .find(|i| i.id == i1.id)
            .unwrap()
            .name,
        i1.name
    );
}
#[test]
fn tampered_preview_is_rejected_and_party_identity_balance_preserved() {
    let (_, db, p, i1, _) = setup();
    let plan = db
        .prepare_master_batch(MasterBatchRequest {
            kind: "PARTIES".into(),
            rows: vec![party_row(&p, "Synthetic ग्राहक Updated")],
        })
        .unwrap();
    let mut bad = plan.clone();
    bad.entries[0].after["id"] = serde_json::json!("wrong-id");
    assert!(db.apply_master_batch(bad, true).is_err());
    assert_eq!(db.apply_master_batch(plan, true).unwrap().updated, 1);
    let after = db.bootstrap().unwrap();
    assert_eq!(after.parties[0].id, p.id);
    assert_eq!(after.parties[0].outstanding_paise, p.outstanding_paise);
    assert_eq!(after.items[0].unit, i1.unit); // unchanged Item unit contract
}
#[test]
fn unchanged_rows_are_not_audited_and_batch_can_abort_duplicate_ids() {
    let (tmp, db, _, i1, _) = setup();
    let plan = db
        .prepare_master_batch(MasterBatchRequest {
            kind: "ITEMS".into(),
            rows: vec![row(&i1, &i1.name, &i1.sale_rate_paise)],
        })
        .unwrap();
    assert_eq!(db.apply_master_batch(plan, true).unwrap().updated, 0);
    let c = Connection::open(tmp.path().join("synthetic.sqlite3")).unwrap();
    let count:i64=c.query_row("SELECT count(*) FROM audit_events WHERE entity_type='item' AND entity_id=?1 AND action='UPDATED'",[&i1.id],|r|r.get(0)).unwrap();
    assert_eq!(count, 0);
    assert!(db
        .prepare_master_batch(MasterBatchRequest {
            kind: "ITEMS".into(),
            rows: vec![row(&i1, "X", "500"), row(&i1, "Y", "600")]
        })
        .is_err());
}

#[test]
fn sqlite_failure_on_second_row_rolls_back_first_row_and_its_audit() {
    let (tmp, db, _, i1, i2) = setup();
    let plan = db
        .prepare_master_batch(MasterBatchRequest {
            kind: "ITEMS".into(),
            rows: vec![
                row(&i1, "First successfully validated", "510"),
                row(&i2, "Second changed", "720"),
            ],
        })
        .unwrap();
    let path = tmp.path().join("synthetic.sqlite3");
    let c = Connection::open(&path).unwrap();
    c.execute_batch(
        "CREATE TRIGGER synthetic_fail_second BEFORE UPDATE ON items
         WHEN NEW.name = 'Second changed'
         BEGIN SELECT RAISE(ABORT, 'synthetic second-write failure'); END;",
    )
    .unwrap();
    drop(c);
    let error = db.apply_master_batch(plan, true).unwrap_err();
    assert!(error.contains("synthetic second-write failure"), "{error}");
    let snapshot = db.bootstrap().unwrap();
    assert_eq!(snapshot.items.iter().find(|x| x.id == i1.id).unwrap(), &i1);
    assert_eq!(snapshot.items.iter().find(|x| x.id == i2.id).unwrap(), &i2);
    let c = Connection::open(path).unwrap();
    let changed: i64 = c
        .query_row(
            "SELECT count(*) FROM audit_events WHERE entity_type='item' AND action='UPDATED'",
            [],
            |r| r.get(0),
        )
        .unwrap();
    assert_eq!(changed, 0);
}

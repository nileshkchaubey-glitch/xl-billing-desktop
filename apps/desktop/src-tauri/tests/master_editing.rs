//! Safe master maintenance on disposable synthetic databases only.
use rusqlite::Connection;
use xl_billing_core::*;

fn fixture(path: &std::path::Path) -> (Backend, Party, Item) {
    let db = Backend::open(path).unwrap();
    db.save_business(BusinessInput {
        name: "Synthetic master editing".into(),
        phone: "".into(),
        address: "".into(),
    })
    .unwrap();
    let party = db
        .create_party(PartyInput {
            party_type: Default::default(),
            name: "Synthetic Party".into(),
            phone: "111".into(),
            address: "Original address".into(),
            city: "Original City".into(),
            creation: Some(PartyCreation {
                idempotency_key: "opening".into(),
                opening_balance_paise: "7000".into(),
                opening_date: "2000-01-01".into(),
            }),
        })
        .unwrap();
    let item = db
        .create_item(ItemInput {
            name: "Synthetic Item".into(),
            unit: "kg".into(),
            qty_precision: 3,
            sale_rate_paise: "420".into(),
            brand: "Original brand".into(),
            packing: "Original pack".into(),
        })
        .unwrap();
    (db, party, item)
}
fn party_edit(p: &Party) -> PartyUpdateInput {
    PartyUpdateInput {
        party_type: None,
        party_id: p.id.clone(),
        name: "Synthetic Party renamed".into(),
        phone: "222".into(),
        address: "Changed address".into(),
        city: "Changed City".into(),
    }
}
fn item_edit(i: &Item) -> ItemUpdateInput {
    ItemUpdateInput {
        item_id: i.id.clone(),
        name: "Synthetic Item renamed".into(),
        brand: "Changed brand".into(),
        packing: "Changed pack".into(),
        sale_rate_paise: "9007199254740993".into(),
    }
}
fn invoice(p: &Party, i: &Item) -> InvoiceInput {
    InvoiceInput {
        idempotency_key: "synthetic-invoice".into(),
        party_id: p.id.clone(),
        invoice_date: "2000-01-02".into(),
        due_date: None,
        notes: "Synthetic history".into(),
        lines: vec![LineInput {
            item_id: i.id.clone(),
            packs: "2".into(),
            qty: "5".into(),
            rate_paise: "12345".into(),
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

#[test]
fn master_edits_preserve_financial_history_and_restart_with_exact_rate_and_audit() {
    let root = tempfile::tempdir().unwrap();
    let path = root.path().join("synthetic.sqlite3");
    let (db, p, i) = fixture(&path);
    let saved = db.create_invoice(invoice(&p, &i)).unwrap();
    db.create_payment(PaymentInput {
        idempotency_key: "receipt".into(),
        party_id: p.id.clone(),
        payment_date: "2000-01-03".into(),
        amount_paise: "3000".into(),
        method: "Cash".into(),
        reference: "Synthetic receipt".into(),
        notes: "".into(),
        allocations: vec![PaymentAllocation {
            invoice_id: saved.id.clone(),
            amount_paise: "2000".into(),
        }],
        opening_allocations: vec![OpeningAllocation {
            opening_receivable_id: db.list_opening_receivables(Some(p.id.clone())).unwrap()[0]
                .id
                .clone(),
            amount_paise: "1000".into(),
        }],
    })
    .unwrap();
    let original = db.get_invoice(&saved.id).unwrap();
    let history = db.party_invoice_history(&p.id).unwrap();
    let rates = db.item_rate_history(&p.id, &i.id).unwrap();
    let mut openings = db.list_opening_receivables(Some(p.id.clone())).unwrap();
    let mut draft = invoice(&p, &i);
    draft.idempotency_key = "working-draft".into();
    db.save_draft(draft.clone()).unwrap();
    let before = db.bootstrap().unwrap().parties[0].clone();
    assert_eq!(original.balance_paise, "121450");
    assert_eq!(openings[0].balance_paise, "6000");
    assert_eq!(before.outstanding_paise, "127450");
    let changed_p = db.update_party(party_edit(&p)).unwrap();
    let changed_i = db.update_item(item_edit(&i)).unwrap();
    // Current register labels follow the master; opening evidence and amounts do not change.
    for opening in &mut openings {
        opening.party_name = changed_p.name.clone();
    }
    assert_eq!(changed_p.id, p.id);
    assert_eq!(changed_p.outstanding_paise, before.outstanding_paise);
    assert_eq!(changed_i.id, i.id);
    assert_eq!(changed_i.unit, i.unit);
    assert_eq!(changed_i.qty_precision, i.qty_precision);
    assert_eq!(changed_i.sale_rate_paise, "9007199254740993");
    // Identical retries are harmless and create no duplicate audit history.
    assert_eq!(db.update_party(party_edit(&p)).unwrap(), changed_p);
    assert_eq!(db.update_item(item_edit(&i)).unwrap(), changed_i);
    let c = Connection::open(&path).unwrap();
    for (entity, id, expected_before, expected_after) in [
        (
            "party",
            &p.id,
            serde_json::to_value(&before).unwrap(),
            serde_json::to_value(&changed_p).unwrap(),
        ),
        (
            "item",
            &i.id,
            serde_json::to_value(&i).unwrap(),
            serde_json::to_value(&changed_i).unwrap(),
        ),
    ] {
        let audits: Vec<(String, String)> = c.prepare("SELECT before_json,after_json FROM audit_events WHERE entity_type=?1 AND entity_id=?2 AND action='UPDATED'").unwrap().query_map([entity,id], |r| Ok((r.get(0)?,r.get(1)?))).unwrap().map(Result::unwrap).collect();
        assert_eq!(audits.len(), 1);
        assert_eq!(
            serde_json::from_str::<serde_json::Value>(&audits[0].0).unwrap(),
            expected_before
        );
        assert_eq!(
            serde_json::from_str::<serde_json::Value>(&audits[0].1).unwrap(),
            expected_after
        );
    }
    drop(c);
    drop(db);
    let reopened = Backend::open(&path).unwrap();
    assert_eq!(reopened.bootstrap().unwrap().parties[0], changed_p);
    assert_eq!(reopened.bootstrap().unwrap().items[0], changed_i);
    assert_eq!(reopened.bootstrap().unwrap().draft, Some(draft));
    assert_eq!(reopened.get_invoice(&saved.id).unwrap(), original);
    assert_eq!(reopened.party_invoice_history(&p.id).unwrap(), history);
    assert_eq!(reopened.item_rate_history(&p.id, &i.id).unwrap(), rates);
    assert_eq!(
        reopened.last_rate(&p.id, &i.id).unwrap(),
        Some("12345".into())
    );
    assert_eq!(
        reopened.list_opening_receivables(Some(p.id)).unwrap(),
        openings
    );
    assert_eq!(reopened.health().unwrap().integrity, "ok");
}

#[test]
fn validation_duplicates_ownership_and_failed_audit_leave_masters_unchanged() {
    let root = tempfile::tempdir().unwrap();
    let path = root.path().join("synthetic.sqlite3");
    let (db, p, i) = fixture(&path);
    for rate in ["-1", "1.23", "NaN", "1e3", "9223372036854775808", ""] {
        let mut input = item_edit(&i);
        input.sale_rate_paise = rate.into();
        assert!(db.update_item(input).unwrap_err().contains("Sale rate"));
    }
    for name in ["".into(), "x".repeat(161), "bad\0name".into()] {
        let mut input = party_edit(&p);
        input.name = name.clone();
        assert!(db.update_party(input).is_err());
        let mut input = item_edit(&i);
        input.name = name;
        assert!(db.update_item(input).is_err());
    }
    let mut duplicate = party_edit(&p);
    duplicate.name = "SYNTHETIC PARTY".into();
    // Same record is excluded from duplicate checks.
    db.update_party(duplicate).unwrap();
    let c = Connection::open(&path).unwrap();
    c.execute("INSERT INTO parties(id,business_id,name,created_at,updated_at) SELECT 'other-party',business_id,'Reserved Party',created_at,updated_at FROM parties WHERE id=?1", [&p.id]).unwrap();
    c.execute("INSERT INTO items(id,business_id,name,unit,sale_rate_paise,qty_precision,created_at,updated_at) SELECT 'other-item',business_id,'Reserved Item',unit,0,qty_precision,created_at,updated_at FROM items WHERE id=?1", [&i.id]).unwrap();
    let mut pe = party_edit(&p);
    pe.name = " reserved party ".into();
    assert!(db.update_party(pe).unwrap_err().contains("already exists"));
    let mut ie = item_edit(&i);
    ie.name = "reserved item".into();
    assert!(db.update_item(ie).unwrap_err().contains("already exists"));
    let before = db.bootstrap().unwrap();
    c.execute_batch("CREATE TRIGGER reject_master_audit BEFORE INSERT ON audit_events WHEN NEW.action='UPDATED' BEGIN SELECT RAISE(ABORT,'synthetic audit failure'); END;").unwrap();
    assert!(db.update_party(party_edit(&p)).is_err());
    assert!(db.update_item(item_edit(&i)).is_err());
    assert_eq!(db.bootstrap().unwrap(), before);
    c.execute_batch("DROP TRIGGER reject_master_audit;")
        .unwrap();
    for table in ["parties", "items"] {
        c.execute(&format!("UPDATE {table} SET is_active=0"), [])
            .unwrap();
    }
    assert!(db
        .update_party(party_edit(&p))
        .unwrap_err()
        .contains("inactive"));
    assert!(db
        .update_item(item_edit(&i))
        .unwrap_err()
        .contains("inactive"));
    // A foreign/missing ID cannot be used to modify the active business.
    let mut pe = party_edit(&p);
    pe.party_id = "foreign-party".into();
    assert!(db.update_party(pe).is_err());
    let mut ie = item_edit(&i);
    ie.item_id = "foreign-item".into();
    assert!(db.update_item(ie).is_err());
    c.pragma_update(None, "foreign_keys", "OFF").unwrap();
    c.execute(
        "UPDATE parties SET is_active=1,business_id='foreign-synthetic-business' WHERE id=?1",
        [&p.id],
    )
    .unwrap();
    c.execute(
        "UPDATE items SET is_active=1,business_id='foreign-synthetic-business' WHERE id=?1",
        [&i.id],
    )
    .unwrap();
    assert!(db.update_party(party_edit(&p)).is_err());
    assert!(db.update_item(item_edit(&i)).is_err());
}

#[test]
fn edit_contracts_forbid_balance_and_quantity_mutation_and_preserve_unicode() {
    assert!(serde_json::from_value::<PartyUpdateInput>(serde_json::json!({"partyId":"p","name":"Name","phone":"","address":"","city":"","outstandingPaise":"0"})).is_err());
    assert!(serde_json::from_value::<ItemUpdateInput>(serde_json::json!({"itemId":"i","name":"Name","brand":"","packing":"","saleRatePaise":"0","unit":"pcs"})).is_err());
    let root = tempfile::tempdir().unwrap();
    let (db, p, i) = fixture(&root.path().join("synthetic.sqlite3"));
    let mut pe = party_edit(&p);
    pe.name = "Synthetic — શ્રી ट्रेडिंग".into();
    pe.city = "Synthetic — અમદાવાદ".into();
    assert_eq!(db.update_party(pe.clone()).unwrap().name, pe.name);
    let mut ie = item_edit(&i);
    ie.name = "Synthetic — चावल".into();
    ie.sale_rate_paise = "0001".into();
    assert_eq!(db.update_item(ie.clone()).unwrap().name, ie.name);
    assert_eq!(db.bootstrap().unwrap().items[0].sale_rate_paise, "1");
}

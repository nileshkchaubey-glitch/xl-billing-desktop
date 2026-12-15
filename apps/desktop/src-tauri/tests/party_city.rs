//! Structured City maintenance preserves financial authority and immutable history.
use rusqlite::{params, Connection};
use xl_billing_core::*;

fn fixture(path: &std::path::Path) -> (Backend, Party, String) {
    let db = Backend::open(path).unwrap();
    db.save_business(BusinessInput {
        name: "Synthetic City Business".into(),
        address: "Synthetic Business Address".into(),
        phone: "000".into(),
    })
    .unwrap();
    // Old native clients omit City entirely; Address must never become City.
    let old_request = serde_json::json!({
        "name": "Synthetic City Party", "phone": "111", "address": "Address, Postal 000000"
    });
    let party = db
        .create_party(serde_json::from_value(old_request).unwrap())
        .unwrap();
    let item = db
        .create_item(ItemInput {
            name: "Synthetic City Item".into(),
            unit: "pcs".into(),
            sale_rate_paise: "10000".into(),
            qty_precision: 0,
            brand: "".into(),
            packing: "".into(),
        })
        .unwrap();
    (db, party, item.id)
}

fn invoice(party: &str, item: &str, key: &str, rate: &str) -> InvoiceInput {
    InvoiceInput {
        idempotency_key: key.into(),
        party_id: party.into(),
        invoice_date: "2000-01-01".into(),
        due_date: None,
        notes: "Synthetic City invariant check".into(),
        lines: vec![LineInput {
            item_id: item.into(),
            packs: "".into(),
            qty: "1".into(),
            rate_paise: rate.into(),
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

fn update(db: &Backend, party: &str, city: &str) -> Result<Party, String> {
    db.update_party_city(PartyCityInput {
        party_id: party.into(),
        city: city.into(),
    })
}

#[test]
fn legacy_create_city_validation_and_duplicates_keep_existing_semantics() {
    let directory = tempfile::tempdir().unwrap();
    let path = directory.path().join("city-validation.sqlite3");
    let (db, party, _) = fixture(&path);
    assert_eq!(party.city, "");
    assert_eq!(party.address, "Address, Postal 000000");
    assert_eq!(
        update(&db, &party.id, "  Synthetic City  ").unwrap().city,
        "Synthetic City"
    );
    assert_eq!(update(&db, &party.id, " \t\r\n ").unwrap().city, "");
    let max = "x".repeat(160);
    assert_eq!(update(&db, &party.id, &max).unwrap().city, max);
    for city in ["x".repeat(161), "Synthetic\0City".into()] {
        assert!(update(&db, &party.id, &city).unwrap_err().contains("City"));
        assert!(db
            .create_party(PartyInput {
                party_type: Default::default(),
                creation: None,
                name: "Invalid Synthetic City".into(),
                phone: "".into(),
                address: "".into(),
                city,
            })
            .unwrap_err()
            .contains("City"));
    }
    assert_eq!(db.bootstrap().unwrap().parties[0].city, max);
    // New duplicates are rejected. Existing legacy duplicates remain distinct
    // identities, and updating City must not merge or rewrite either row.
    assert!(db
        .create_party(PartyInput {
            party_type: Default::default(),
            creation: None,
            name: party.name.clone(),
            phone: party.phone.clone(),
            address: party.address.clone(),
            city: "Second Synthetic City".into(),
        })
        .unwrap_err()
        .contains("already exists"));
    let c = Connection::open(&path).unwrap();
    c.execute("INSERT INTO parties(id,business_id,name,city,phone,address,created_at,updated_at) SELECT 'legacy-duplicate',business_id,name,'Second Synthetic City',phone,address,created_at,updated_at FROM parties WHERE id=?1", [&party.id]).unwrap();
    assert_eq!(
        update(&db, "legacy-duplicate", "Distinct City")
            .unwrap()
            .city,
        "Distinct City"
    );
    assert_eq!(db.bootstrap().unwrap().parties.len(), 2);
    assert_eq!(update(&db, &party.id, &max).unwrap().city, max);
    assert!(serde_json::from_value::<PartyCityInput>(serde_json::json!({
        "partyId": party.id, "city": "Synthetic", "name": "Forbidden overwrite"
    }))
    .is_err());
}

#[test]
fn city_edit_reconciles_allocations_reversal_and_preserves_snapshots_draft_and_audit() {
    let directory = tempfile::tempdir().unwrap();
    let path = directory.path().join("city-finance.sqlite3");
    let (db, party, item) = fixture(&path);
    let first = db
        .create_invoice(invoice(&party.id, &item, "city-first", "10000"))
        .unwrap();
    let second = db
        .create_invoice(invoice(&party.id, &item, "city-second", "20000"))
        .unwrap();
    let payment = db
        .create_payment(PaymentInput {
            opening_allocations: vec![],
            idempotency_key: "city-payment".into(),
            party_id: party.id.clone(),
            payment_date: "2000-01-02".into(),
            amount_paise: "7500".into(),
            method: "Bank".into(),
            reference: "Synthetic receipt".into(),
            notes: "".into(),
            allocations: vec![
                PaymentAllocation {
                    invoice_id: first.id.clone(),
                    amount_paise: "2500".into(),
                },
                PaymentAllocation {
                    invoice_id: second.id.clone(),
                    amount_paise: "5000".into(),
                },
            ],
        })
        .unwrap();
    let first_after_payment = db.get_invoice(&first.id).unwrap();
    let second_after_payment = db.get_invoice(&second.id).unwrap();
    let draft = invoice(&party.id, &item, "city-working-draft", "12345");
    db.save_draft(draft.clone()).unwrap();
    let changed = update(&db, &party.id, "  Synthetic River City  ").unwrap();
    assert_eq!(changed.city, "Synthetic River City");
    assert_eq!(changed.outstanding_paise, "22500");
    assert_eq!(
        (&changed.name, &changed.address, &changed.phone),
        (&party.name, &party.address, &party.phone)
    );
    assert_eq!(db.get_invoice(&first.id).unwrap(), first_after_payment);
    assert_eq!(db.get_invoice(&second.id).unwrap(), second_after_payment);
    assert_eq!(db.bootstrap().unwrap().draft, Some(draft.clone()));
    let connection = Connection::open(&path).unwrap();
    let (before, after): (String, String) = connection.query_row(
        "SELECT before_json, after_json FROM audit_events WHERE entity_type = 'party' AND entity_id = ?1 AND action = 'CITY_UPDATED'",
        [&party.id], |row| Ok((row.get(0)?, row.get(1)?)),
    ).unwrap();
    let before: Party = serde_json::from_str(&before).unwrap();
    let after: Party = serde_json::from_str(&after).unwrap();
    assert_eq!(before.city, "");
    assert_eq!(before.outstanding_paise, "22500");
    assert_eq!(after, changed);
    assert_eq!(
        connection
            .query_row::<i64, _, _>("SELECT next_sequence FROM invoice_series", [], |row| row
                .get(0))
            .unwrap(),
        3
    );
    drop(connection);
    db.reverse_payment(ReversePaymentInput {
        payment_id: payment.id,
        idempotency_key: "city-reversal".into(),
        reason: "Synthetic receipt correction".into(),
    })
    .unwrap();
    assert_eq!(
        update(&db, &party.id, "Synthetic Lake City")
            .unwrap()
            .outstanding_paise,
        "30000"
    );
    drop(db);
    let reopened = Backend::open(&path).unwrap();
    let state = reopened.bootstrap().unwrap();
    assert_eq!(state.parties[0].city, "Synthetic Lake City");
    assert_eq!(state.parties[0].outstanding_paise, "30000");
    assert_eq!(state.draft, Some(draft));
    assert_eq!(reopened.get_invoice(&first.id).unwrap(), first);
    assert_eq!(reopened.get_invoice(&second.id).unwrap(), second);
    assert_eq!(reopened.health().unwrap().integrity, "ok");
}

#[test]
fn city_edit_is_business_scoped_and_failed_audit_rolls_back_the_city() {
    let directory = tempfile::tempdir().unwrap();
    let path = directory.path().join("city-rollback.sqlite3");
    let (db, party, _) = fixture(&path);
    assert!(update(&db, "unknown-synthetic-party", "Synthetic").is_err());
    let connection = Connection::open(&path).unwrap();
    connection.execute_batch("CREATE TRIGGER synthetic_city_audit_failure BEFORE INSERT ON audit_events WHEN NEW.action = 'CITY_UPDATED' BEGIN SELECT RAISE(ABORT, 'Synthetic failed audit'); END;").unwrap();
    assert!(update(&db, &party.id, "Must Roll Back").is_err());
    assert_eq!(db.bootstrap().unwrap().parties[0].city, "");
    assert_eq!(
        connection
            .query_row::<i64, _, _>(
                "SELECT count(*) FROM audit_events WHERE action = 'CITY_UPDATED'",
                [],
                |row| row.get(0)
            )
            .unwrap(),
        0
    );
    connection
        .execute_batch("DROP TRIGGER synthetic_city_audit_failure;")
        .unwrap();
    connection
        .execute(
            "UPDATE parties SET is_active = 0 WHERE id = ?1",
            [&party.id],
        )
        .unwrap();
    assert!(update(&db, &party.id, "Inactive Must Not Change").is_err());
    connection
        .execute(
            "UPDATE parties SET is_active = 1 WHERE id = ?1",
            [&party.id],
        )
        .unwrap();
    // Corrupt only this disposable fixture's ownership to prove the command
    // will not mutate an ID belonging to a different business.
    connection
        .pragma_update(None, "foreign_keys", "OFF")
        .unwrap();
    connection
        .execute(
            "UPDATE parties SET business_id = ?1 WHERE id = ?2",
            params!["foreign-synthetic-business", party.id],
        )
        .unwrap();
    assert!(update(&db, &party.id, "Wrong Business Must Not Change").is_err());
    assert_eq!(
        connection
            .query_row::<String, _, _>(
                "SELECT city FROM parties WHERE id = ?1",
                [&party.id],
                |row| row.get(0)
            )
            .unwrap(),
        ""
    );
}

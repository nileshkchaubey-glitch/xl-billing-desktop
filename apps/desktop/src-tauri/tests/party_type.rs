//! Party type (#90, schema 12): Customer / Supplier / Both. Synthetic data only.
use rusqlite::{params, Connection};
use xl_billing_core::application::master_batch::*;
use xl_billing_core::{infrastructure::sqlite, *};

const SCHEMA_ELEVEN: &[(i64, &str)] = &[
    (1, include_str!("../migrations/0001_core.sql")),
    (2, include_str!("../migrations/0002_finance.sql")),
    (3, include_str!("../migrations/0003_party_city.sql")),
    (4, include_str!("../migrations/0004_legacy_openings.sql")),
    (5, include_str!("../migrations/0005_unified_legacy.sql")),
    (6, include_str!("../migrations/0006_manual_openings.sql")),
    (7, include_str!("../migrations/0007_numbering.sql")),
    (
        8,
        include_str!("../migrations/0008_sales_column_widths.sql"),
    ),
    (
        9,
        include_str!("../migrations/0009_invoice_print_options.sql"),
    ),
    (10, include_str!("../migrations/0010_recycle_bin.sql")),
    (
        11,
        include_str!("../migrations/0011_invoice_recycle_bin.sql"),
    ),
];

fn business(db: &Backend) {
    db.save_business(BusinessInput {
        name: "Synthetic Party Type Business".into(),
        address: "".into(),
        phone: "".into(),
    })
    .unwrap();
}

fn new_party(name: &str, party_type: PartyType) -> PartyInput {
    PartyInput {
        creation: None,
        city: "".into(),
        party_type,
        name: name.into(),
        phone: "".into(),
        address: "".into(),
    }
}

fn change_type(db: &Backend, party: &Party, party_type: PartyType) -> Result<Party, String> {
    db.update_party(PartyUpdateInput {
        party_id: party.id.clone(),
        name: party.name.clone(),
        phone: party.phone.clone(),
        address: party.address.clone(),
        city: party.city.clone(),
        party_type: Some(party_type),
    })
}

fn stored_type(path: &std::path::Path, id: &str) -> String {
    Connection::open(path)
        .unwrap()
        .query_row("SELECT party_type FROM parties WHERE id=?1", [id], |r| {
            r.get(0)
        })
        .unwrap()
}

fn sale(db: &Backend, party: &Party) -> Invoice {
    let item = db
        .create_item(ItemInput {
            name: format!("Synthetic Item for {}", party.name),
            unit: "pcs".into(),
            sale_rate_paise: "1000".into(),
            qty_precision: 0,
            brand: "".into(),
            packing: "".into(),
        })
        .unwrap();
    db.create_invoice(InvoiceInput {
        idempotency_key: format!("sale-{}", party.id),
        party_id: party.id.clone(),
        invoice_date: "2026-12-01".into(),
        due_date: None,
        notes: "".into(),
        lines: vec![LineInput {
            item_id: item.id,
            packs: "".into(),
            qty: "2".into(),
            rate_paise: "1000".into(),
        }],
        discount: DiscountInput {
            kind: "AMOUNT".into(),
            value: "0".into(),
        },
        received_paise: "500".into(),
        payment_method: "Cash".into(),
        editor_state: None,
    })
    .unwrap()
}

#[test]
fn schema_eleven_parties_read_as_customer_after_migration_0012() {
    let root = tempfile::tempdir().unwrap();
    let path = root.path().join("schema-eleven.sqlite3");
    let mut c = Connection::open(&path).unwrap();
    c.execute_batch("PRAGMA foreign_keys=OFF; CREATE TABLE schema_migrations (version INTEGER PRIMARY KEY, checksum TEXT NOT NULL, applied_at TEXT NOT NULL);").unwrap();
    let tx = c.transaction().unwrap();
    for (version, sql) in SCHEMA_ELEVEN {
        tx.execute_batch(sql).unwrap();
        tx.execute(
            "INSERT INTO schema_migrations VALUES(?1,?2,'2026-12-01T00:00:00.000Z')",
            params![version, sqlite::checksum(sql.as_bytes())],
        )
        .unwrap();
    }
    tx.execute_batch("
        INSERT INTO businesses(id,name,created_at,updated_at) VALUES('b','Synthetic Eleven','2026-12-01','2026-12-01');
        INSERT INTO parties(id,business_id,name,city,created_at,updated_at) VALUES('p1','b','Synthetic Old Customer','Surat','2026-12-01','2026-12-01');
        INSERT INTO parties(id,business_id,name,created_at,updated_at) VALUES('p2','b','Synthetic Second Customer','2026-12-01','2026-12-01');
    ").unwrap();
    tx.commit().unwrap();
    sqlite::validate_database_version(&c, 11).unwrap();
    drop(c);

    let db = Backend::open(&path).unwrap();
    // Upgraded to the current schema (13 since the stock ledger, #92).
    assert_eq!(db.health().unwrap().schema_version, sqlite::SCHEMA_VERSION);
    let parties = db.bootstrap().unwrap().parties;
    assert_eq!(parties.len(), 2);
    assert!(parties
        .iter()
        .all(|party| party.party_type == PartyType::Customer));
    assert_eq!(stored_type(&path, "p1"), "CUSTOMER");
    let c = Connection::open(&path).unwrap();
    sqlite::validate_database_version(&c, sqlite::SCHEMA_VERSION).unwrap();
    // The database itself refuses any other value.
    for bad in ["VENDOR", "customer", ""] {
        assert!(c
            .execute("UPDATE parties SET party_type=?1 WHERE id='p1'", [bad])
            .is_err());
    }
    // Older apps refuse this database: its ledger is newer than schema 11.
    assert!(sqlite::validate_schema_version(&c, 11).is_err());
}

#[test]
fn create_and_update_each_type_and_reject_unknown_types() {
    let root = tempfile::tempdir().unwrap();
    let path = root.path().join("types.sqlite3");
    let db = Backend::open(&path).unwrap();
    business(&db);
    let mut created = Vec::new();
    for (name, party_type, stored) in [
        ("Synthetic Customer", PartyType::Customer, "CUSTOMER"),
        ("Synthetic Supplier", PartyType::Supplier, "SUPPLIER"),
        ("Synthetic Both", PartyType::Both, "BOTH"),
    ] {
        let party = db.create_party(new_party(name, party_type)).unwrap();
        assert_eq!(party.party_type, party_type);
        assert_eq!(stored_type(&path, &party.id), stored);
        created.push(party);
    }
    // Old clients omit the type: Customer. Unknown types never reach storage.
    let old: PartyInput = serde_json::from_value(
        serde_json::json!({"name":"Synthetic Old Client","phone":"","address":""}),
    )
    .unwrap();
    assert_eq!(old.party_type, PartyType::Customer);
    // A Customer request hashes exactly like a schema-11 request (creation replay).
    assert!(!serde_json::to_string(&old).unwrap().contains("partyType"));
    assert!(serde_json::from_value::<PartyInput>(
        serde_json::json!({"name":"x","phone":"","address":"","partyType":"VENDOR"})
    )
    .is_err());
    assert!(
        serde_json::from_value::<PartyUpdateInput>(serde_json::json!({
            "partyId":"x","name":"x","phone":"","address":"","city":"","partyType":"customer"
        }))
        .is_err()
    );

    // Each type can change to every other while the Party has no sales history.
    let party = &created[0];
    let supplier = change_type(&db, party, PartyType::Supplier).unwrap();
    assert_eq!(supplier.party_type, PartyType::Supplier);
    let both = change_type(&db, &supplier, PartyType::Both).unwrap();
    assert_eq!(both.party_type, PartyType::Both);
    let customer = change_type(&db, &both, PartyType::Customer).unwrap();
    assert_eq!(customer.party_type, PartyType::Customer);
    assert_eq!(stored_type(&path, &party.id), "CUSTOMER");
    // A missing type keeps the saved one.
    let kept = db
        .update_party(PartyUpdateInput {
            party_id: created[1].id.clone(),
            name: "Synthetic Supplier renamed".into(),
            phone: "".into(),
            address: "".into(),
            city: "".into(),
            party_type: None,
        })
        .unwrap();
    assert_eq!(kept.party_type, PartyType::Supplier);
    let audits: i64 = Connection::open(&path)
        .unwrap()
        .query_row(
            "SELECT count(*) FROM audit_events WHERE entity_type='party' AND entity_id=?1 AND action='UPDATED' AND json_extract(after_json,'$.partyType') IS NOT NULL",
            [&party.id],
            |r| r.get(0),
        )
        .unwrap();
    assert_eq!(audits, 3);
}

#[test]
fn supplier_only_is_blocked_for_parties_with_sales_openings_or_payment_in() {
    let root = tempfile::tempdir().unwrap();
    let path = root.path().join("guard.sqlite3");
    let db = Backend::open(&path).unwrap();
    business(&db);

    // Sale bill (with its initial Payment-In receipt).
    let seller = db
        .create_party(new_party("Synthetic Sale Party", PartyType::Customer))
        .unwrap();
    let invoice = sale(&db, &seller);
    let before = db.get_invoice(&invoice.id).unwrap();
    let error = change_type(&db, &seller, PartyType::Supplier).unwrap_err();
    assert!(error.contains("cannot be Supplier only"), "{error}");
    assert!(error.contains("Choose Both"), "{error}");
    assert_eq!(stored_type(&path, &seller.id), "CUSTOMER");
    // Both keeps the bills visible, so it is allowed; Both → Supplier is still blocked.
    let both = change_type(&db, &seller, PartyType::Both).unwrap();
    assert!(change_type(&db, &both, PartyType::Supplier).is_err());
    assert_eq!(db.get_invoice(&invoice.id).unwrap(), before);

    // Opening receivable without any bill.
    let opening = db
        .create_party(PartyInput {
            creation: Some(PartyCreation {
                idempotency_key: "synthetic-opening".into(),
                opening_balance_paise: "1500".into(),
                opening_date: "2026-12-01".into(),
            }),
            ..new_party("Synthetic Opening Party", PartyType::Customer)
        })
        .unwrap();
    assert!(change_type(&db, &opening, PartyType::Supplier).is_err());
    assert_eq!(stored_type(&path, &opening.id), "CUSTOMER");

    // A Supplier only Party cannot start with an opening receivable.
    let error = db
        .create_party(PartyInput {
            creation: Some(PartyCreation {
                idempotency_key: "synthetic-supplier-opening".into(),
                opening_balance_paise: "100".into(),
                opening_date: "2026-12-01".into(),
            }),
            ..new_party("Synthetic Supplier Opening", PartyType::Supplier)
        })
        .unwrap_err();
    assert!(error.contains("Supplier only"), "{error}");
    assert!(!db
        .bootstrap()
        .unwrap()
        .parties
        .iter()
        .any(|p| p.name == "Synthetic Supplier Opening"));

    // The same guard applies to the master CSV batch, before anything is saved.
    let row = MasterBatchRow {
        id: seller.id.clone(),
        name: seller.name.clone(),
        phone: String::new(),
        address: String::new(),
        city: String::new(),
        party_type: Some(PartyType::Supplier),
        brand: String::new(),
        packing: String::new(),
        sale_rate_paise: String::new(),
    };
    let error = db
        .prepare_master_batch(MasterBatchRequest {
            kind: "PARTIES".into(),
            rows: vec![row],
        })
        .unwrap_err();
    assert!(error.contains("cannot be Supplier only"), "{error}");
    assert_eq!(stored_type(&path, &seller.id), "BOTH");
}

#[test]
fn master_csv_batch_round_trips_party_type() {
    let root = tempfile::tempdir().unwrap();
    let path = root.path().join("batch.sqlite3");
    let db = Backend::open(&path).unwrap();
    business(&db);
    let a = db
        .create_party(new_party("Synthetic Batch A", PartyType::Customer))
        .unwrap();
    let b = db
        .create_party(new_party("Synthetic Batch B", PartyType::Supplier))
        .unwrap();
    let row = |p: &Party, party_type: Option<PartyType>| MasterBatchRow {
        id: p.id.clone(),
        name: p.name.clone(),
        phone: p.phone.clone(),
        address: p.address.clone(),
        city: p.city.clone(),
        party_type,
        brand: String::new(),
        packing: String::new(),
        sale_rate_paise: String::new(),
    };
    let plan = db
        .prepare_master_batch(MasterBatchRequest {
            kind: "PARTIES".into(),
            rows: vec![
                row(&a, Some(PartyType::Supplier)),
                row(&b, Some(PartyType::Both)),
            ],
        })
        .unwrap();
    assert!(plan
        .entries
        .iter()
        .all(|entry| entry.changed_fields == vec!["partyType".to_string()]));
    assert_eq!(plan.entries[0].before["partyType"], "CUSTOMER");
    assert_eq!(plan.entries[0].after["partyType"], "SUPPLIER");
    // The plan crosses IPC as JSON and comes back unchanged.
    let plan: MasterBatchPlan =
        serde_json::from_str(&serde_json::to_string(&plan).unwrap()).unwrap();
    assert_eq!(db.apply_master_batch(plan, true).unwrap().updated, 2);
    assert_eq!(stored_type(&path, &a.id), "SUPPLIER");
    assert_eq!(stored_type(&path, &b.id), "BOTH");

    // A file without the Type column keeps every saved type: no changes.
    let saved = db.bootstrap().unwrap().parties;
    let rows = saved.iter().map(|p| row(p, None)).collect();
    let plan = db
        .prepare_master_batch(MasterBatchRequest {
            kind: "PARTIES".into(),
            rows,
        })
        .unwrap();
    assert!(plan
        .entries
        .iter()
        .all(|entry| entry.changed_fields.is_empty()));
}

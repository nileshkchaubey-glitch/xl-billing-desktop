//! Explicit Unicode interoperability checks; application copy remains English.
//! Synthetic Unicode input must survive unchanged through every storage boundary.
use rusqlite::{params, Connection};
use xl_billing_core::{contracts, *};

fn fixture(path: &std::path::Path) -> (Backend, InvoiceInput) {
    let backend = Backend::open(path).unwrap();
    backend
        .save_business(BusinessInput {
            name: "Unicode business नमूना વેપારી".into(),
            address: "Unicode address café 東京".into(),
            phone: "+00 000".into(),
        })
        .unwrap();
    let party = backend
        .create_party(PartyInput {
            party_type: Default::default(),
            creation: None,
            city: "".into(),
            name: "Unicode party ग्राहक".into(),
            phone: "000".into(),
            address: "Unicode party address અમદાવાદ".into(),
        })
        .unwrap();
    let item = backend
        .create_item(ItemInput {
            name: "Unicode item चावल".into(),
            unit: "किलो".into(),
            sale_rate_paise: "500".into(),
            qty_precision: 3,
            brand: "Unicode brand café".into(),
            packing: "Unicode packing 包".into(),
        })
        .unwrap();
    // Both the neutral and compatibility import paths name the same contract.
    let input: contracts::InvoiceInput = xl_billing_core::application::dto::InvoiceInput {
        idempotency_key: "unicode-compatibility".into(),
        party_id: party.id,
        invoice_date: "2026-10-15".into(),
        due_date: None,
        notes: "Unicode note नमूना café 東京 🧾".into(),
        lines: vec![LineInput {
            item_id: item.id,
            packs: "3".into(),
            qty: "1.25".into(),
            rate_paise: "500".into(),
        }],
        discount: DiscountInput {
            kind: "AMOUNT".into(),
            value: "0".into(),
        },
        received_paise: "0".into(),
        payment_method: "Cash".into(),
        editor_state: None,
    };
    (backend, input)
}

#[test]
fn unicode_snapshots_and_canonical_replay_survive_master_changes_and_restart() {
    let directory = tempfile::tempdir().unwrap();
    let path = directory.path().join("unicode-snapshots.sqlite3");
    let (backend, input) = fixture(&path);
    let before = backend.bootstrap().unwrap();
    backend.save_draft(input.clone()).unwrap();
    drop(backend);
    let backend = Backend::open(&path).unwrap();
    let recovered = backend.bootstrap().unwrap().draft.unwrap();
    assert_eq!(
        serde_json::to_value(&recovered).unwrap(),
        serde_json::to_value(&input).unwrap()
    );
    let saved = backend.create_invoice(input.clone()).unwrap();
    assert_eq!(saved.business.name, before.business.unwrap().name);
    assert_eq!(saved.party_name, before.parties[0].name);
    assert_eq!(saved.party_address, before.parties[0].address);
    assert_eq!(saved.lines[0].item_name, before.items[0].name);
    assert_eq!(saved.lines[0].unit, before.items[0].unit);
    assert_eq!(saved.lines[0].brand, before.items[0].brand);
    assert_eq!(saved.lines[0].packing, before.items[0].packing);
    assert_eq!(saved.notes, input.notes);
    backend
        .save_business(BusinessInput {
            name: "Changed synthetic business".into(),
            address: "Changed address".into(),
            phone: "".into(),
        })
        .unwrap();
    let connection = Connection::open(&path).unwrap();
    connection.execute("UPDATE parties SET name = 'Changed party', address = 'Changed address', phone = '111', is_active = 0 WHERE id = ?1", [&input.party_id]).unwrap();
    connection.execute("UPDATE items SET name = 'Changed item', unit = 'pcs', brand = 'Changed brand', packing_description = 'Changed pack', qty_precision = 0, is_active = 0 WHERE id = ?1", [&input.lines[0].item_id]).unwrap();
    drop(connection);
    drop(backend);

    let backend = Backend::open(&path).unwrap();
    assert_eq!(
        serde_json::to_value(backend.get_invoice(&saved.id).unwrap()).unwrap(),
        serde_json::to_value(&saved).unwrap()
    );
    let mut retry = input.clone();
    retry.lines[0].packs = "003".into();
    retry.lines[0].qty = "01.250".into();
    retry.lines[0].rate_paise = "000500".into();
    retry.editor_state = Some(DraftEditorState {
        invoice_date: "15/10/2026".into(),
        due_date: "".into(),
        lines: vec![],
        discount: "".into(),
        received: "".into(),
    });
    assert_eq!(
        serde_json::to_value(backend.create_invoice(retry).unwrap()).unwrap(),
        serde_json::to_value(&saved).unwrap()
    );
    let mut changed = input;
    changed.notes.push('!');
    assert!(backend
        .create_invoice(changed)
        .unwrap_err()
        .contains("idempotency"));
    let connection = Connection::open(&path).unwrap();
    let (invoices, sequence): (i64, i64) = connection.query_row("SELECT (SELECT count(*) FROM invoices), next_sequence FROM invoice_series WHERE id = (SELECT series_id FROM invoices WHERE id = ?1)", params![saved.id], |row| Ok((row.get(0)?, row.get(1)?))).unwrap();
    assert_eq!((invoices, sequence), (1, 2));
}

#[test]
fn notes_keep_the_existing_4000_utf8_byte_boundary() {
    let directory = tempfile::tempdir().unwrap();
    let path = directory.path().join("unicode-notes.sqlite3");
    let (backend, mut input) = fixture(&path);
    input.notes = "é".repeat(2000);
    assert_eq!(input.notes.len(), 4000);
    backend.preview_invoice(input.clone()).unwrap();
    let mut oversized = input.clone();
    oversized.notes.push('x');
    backend.save_draft(oversized.clone()).unwrap();
    assert!(backend
        .preview_invoice(oversized.clone())
        .unwrap_err()
        .contains("4000 bytes"));
    assert!(backend
        .create_invoice(oversized)
        .unwrap_err()
        .contains("4000 bytes"));
    assert_eq!(
        backend.bootstrap().unwrap().draft.unwrap().notes.len(),
        4001
    );
    assert!(backend.bootstrap().unwrap().invoices.is_empty());
    let saved = backend.create_invoice(input.clone()).unwrap();
    assert_eq!(saved.invoice_number, "XL/2026-27/000001");
    assert_eq!(saved.notes, input.notes);
    assert!(backend.bootstrap().unwrap().draft.is_none());
    drop(backend);
    assert_eq!(
        Backend::open(&path)
            .unwrap()
            .get_invoice(&saved.id)
            .unwrap()
            .notes,
        input.notes
    );
}

#[test]
fn structured_city_preserves_trimmed_unicode_and_counts_characters_not_bytes() {
    let directory = tempfile::tempdir().unwrap();
    let path = directory.path().join("unicode-city.sqlite3");
    let (backend, input) = fixture(&path);
    let city = "नगर અમદાવાદ 東京 🧾 café";
    let created = backend
        .create_party(PartyInput {
            party_type: Default::default(),
            creation: None,
            name: "Synthetic Unicode City Creation".into(),
            phone: "".into(),
            address: "Address remains separate".into(),
            city: format!("  {city}  "),
        })
        .unwrap();
    assert_eq!(created.city, city);
    assert_eq!(created.address, "Address remains separate");
    let changed = backend
        .update_party_city(PartyCityInput {
            party_id: input.party_id.clone(),
            city: format!("  {city}  "),
        })
        .unwrap();
    assert_eq!(changed.city, city);
    assert!(changed.city.len() > changed.city.chars().count());
    let boundary = "東".repeat(160);
    assert_eq!(
        backend
            .update_party_city(PartyCityInput {
                party_id: input.party_id.clone(),
                city: boundary.clone(),
            })
            .unwrap()
            .city,
        boundary
    );
    assert!(backend
        .update_party_city(PartyCityInput {
            party_id: input.party_id.clone(),
            city: "東".repeat(161),
        })
        .is_err());
    drop(backend);
    assert_eq!(
        Backend::open(&path)
            .unwrap()
            .bootstrap()
            .unwrap()
            .parties
            .into_iter()
            .find(|party| party.id == input.party_id)
            .unwrap()
            .city,
        boundary
    );
}

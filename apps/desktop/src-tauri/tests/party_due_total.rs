//! Due total of the Party list (#87). Synthetic data only.
use xl_billing_core::*;

fn open(root: &tempfile::TempDir) -> Backend {
    let db = Backend::open(root.path().join("due.sqlite3")).unwrap();
    db.save_business(BusinessInput {
        name: "Synthetic Due Business".into(),
        address: "".into(),
        phone: "".into(),
    })
    .unwrap();
    db
}

/// A Party that owes `paise` from before the app; "0" owes nothing.
fn party(db: &Backend, name: &str, paise: &str) -> String {
    db.create_party(PartyInput {
        party_type: Default::default(),
        creation: (paise != "0").then(|| PartyCreation {
            idempotency_key: format!("opening-{name}"),
            opening_balance_paise: paise.into(),
            opening_date: "2026-01-01".into(),
        }),
        city: "".into(),
        name: name.into(),
        phone: "".into(),
        address: "".into(),
    })
    .unwrap()
    .id
}

fn total(db: &Backend, ids: &[&String]) -> Result<PartyDueTotal, String> {
    let ids: Vec<String> = ids.iter().map(|id| id.to_string()).collect();
    db.party_due_total(&ids)
}

#[test]
fn adds_only_the_asked_parties_and_equals_their_rows() {
    let root = tempfile::tempdir().unwrap();
    let db = open(&root);
    let one = party(&db, "Synthetic One Paisa", "1");
    let tied = party(&db, "Synthetic Tied A", "1050");
    let also_tied = party(&db, "Synthetic Tied B", "1050");
    let clear = party(&db, "Synthetic Clear", "0");
    // Above 2^53: a screen number could not hold this exactly.
    let large = party(&db, "Synthetic Large", "9007199254740993");

    let all = total(&db, &[&one, &tied, &also_tied, &clear, &large]).unwrap();
    assert_eq!(all.party_count, 5);
    assert_eq!(all.due_paise, "9007199254743094");
    let rows: i64 = db
        .bootstrap()
        .unwrap()
        .parties
        .iter()
        .map(|row| row.outstanding_paise.parse::<i64>().unwrap())
        .sum();
    assert_eq!(all.due_paise, rows.to_string());

    let some = total(&db, &[&tied, &clear]).unwrap();
    assert_eq!((some.party_count, some.due_paise.as_str()), (2, "1050"));
    let none = total(&db, &[]).unwrap();
    assert_eq!((none.party_count, none.due_paise.as_str()), (0, "0"));
}

#[test]
fn refuses_a_repeated_or_unknown_party_and_a_total_that_does_not_fit() {
    let root = tempfile::tempdir().unwrap();
    let db = open(&root);
    let first = party(&db, "Synthetic First", "5000000000000000000");
    let second = party(&db, "Synthetic Second", "5000000000000000000");
    assert_eq!(
        total(&db, &[&first]).unwrap().due_paise,
        "5000000000000000000"
    );
    for ids in [vec![&first, &first], vec![&"unknown".to_string()]] {
        assert!(total(&db, &ids).unwrap_err().contains("list has changed"));
    }
    assert!(total(&db, &[&first, &second])
        .unwrap_err()
        .contains("too big"));
}

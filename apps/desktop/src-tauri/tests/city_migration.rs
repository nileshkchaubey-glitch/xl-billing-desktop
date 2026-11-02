#[path = "support/schema_two.rs"]
mod schema_two;
use rusqlite::Connection;
use std::fs;
use xl_billing_core::{infrastructure::sqlite, Backend};

#[test]
fn schema_two_upgrade_has_verified_safety_snapshot_and_preserves_every_old_row() {
    let root = tempfile::tempdir().unwrap();
    let path = root.path().join("legacy.sqlite3");
    schema_two::fixture(&path);
    let before = schema_two::records(&path);
    let backend = Backend::open(&path).unwrap();
    assert_eq!(
        backend.health().unwrap().schema_version,
        xl_billing_core::infrastructure::sqlite::SCHEMA_VERSION
    );
    let mut after = schema_two::records(&path);
    // Assert the appended schema-9/8 defaults before comparing all historical fields.
    for row in after.get_mut("workspace_preferences").unwrap() {
        assert_eq!(row.pop().as_deref(), Some("'{}'")); // print_options_json
        assert_eq!(row.pop().as_deref(), Some("'{}'")); // sales_column_widths_json
    }
    assert_eq!(after, before);
    let boot = backend.bootstrap().unwrap();
    assert_eq!(boot.parties[0].city, "");
    assert_eq!(boot.parties[0].outstanding_paise, "29000");
    assert_eq!(boot.parties[0].address, "Address is not a City");
    assert_eq!(boot.draft.unwrap().lines[0].qty, "7.125");
    let snapshots = fs::read_dir(root.path().join("verified-backups"))
        .unwrap()
        .collect::<Result<Vec<_>, _>>()
        .unwrap();
    assert_eq!(snapshots.len(), 1);
    let snapshot = snapshots[0].path();
    let manifest = backend
        .validate_backup(snapshot.to_str().unwrap().into())
        .unwrap();
    assert_eq!(manifest.schema_version, 2);
    assert_eq!(
        schema_two::records(&snapshot.join("xl-billing-test-profile.sqlite3")),
        before
    );
    assert!(snapshot
        .file_name()
        .unwrap()
        .to_str()
        .unwrap()
        .starts_with(&format!("pre-upgrade-v2-to-v{}-", sqlite::SCHEMA_VERSION)));
    drop(backend);
    Backend::open(&path).unwrap();
    assert_eq!(
        fs::read_dir(root.path().join("verified-backups"))
            .unwrap()
            .count(),
        1,
        "Already-upgraded profiles must not create redundant pre-upgrade snapshots"
    );
}

#[test]
fn blocked_pre_upgrade_snapshot_refuses_schema_change_and_retry_preserves_data() {
    let root = tempfile::tempdir().unwrap();
    let path = root.path().join("legacy.sqlite3");
    schema_two::fixture(&path);
    let before = schema_two::records(&path);
    fs::write(
        root.path().join("verified-backups"),
        b"synthetic obstruction",
    )
    .unwrap();
    assert!(Backend::open(&path).err().unwrap().contains("snapshot"));
    let connection = Connection::open(&path).unwrap();
    sqlite::validate_schema_version(&connection, 2).unwrap();
    assert_eq!(
        connection
            .query_row(
                "SELECT count(*) FROM pragma_table_info('parties') WHERE name='city'",
                [],
                |r| r.get::<_, i64>(0)
            )
            .unwrap(),
        0
    );
    assert_eq!(schema_two::records(&path), before);
    fs::remove_file(root.path().join("verified-backups")).unwrap();
    assert_eq!(
        Backend::open(&path)
            .unwrap()
            .health()
            .unwrap()
            .schema_version,
        xl_billing_core::infrastructure::sqlite::SCHEMA_VERSION
    );
}

#[test]
fn malformed_ledger_prefix_is_refused_without_filling_holes_or_new_snapshot() {
    for variant in [
        "DELETE FROM schema_migrations WHERE version=1",
        "UPDATE schema_migrations SET checksum='tampered' WHERE version=2",
        "INSERT INTO schema_migrations VALUES(99,'future','2026-10-16')",
    ] {
        let root = tempfile::tempdir().unwrap();
        let path = root.path().join("legacy.sqlite3");
        schema_two::fixture(&path);
        let connection = Connection::open(&path).unwrap();
        connection.execute_batch(variant).unwrap();
        drop(connection);
        assert!(Backend::open(&path).is_err());
        assert!(!root.path().join("verified-backups").exists());
        let connection = Connection::open(&path).unwrap();
        assert_eq!(
            connection
                .query_row(
                    "SELECT count(*) FROM pragma_table_info('parties') WHERE name='city'",
                    [],
                    |r| r.get::<_, i64>(0)
                )
                .unwrap(),
            0
        );
    }
}

#[test]
fn migration_three_failure_rolls_back_ledger_and_is_retryable() {
    let root = tempfile::tempdir().unwrap();
    let path = root.path().join("legacy.sqlite3");
    schema_two::fixture(&path);
    let before = schema_two::records(&path);
    let connection = Connection::open(&path).unwrap();
    // A genuine SQL migration failure after ALTER TABLE must roll back both DDL
    // and the attempted migration ledger write.
    connection.execute_batch("CREATE TRIGGER synthetic_migration_failure BEFORE INSERT ON schema_migrations WHEN NEW.version=3 BEGIN SELECT RAISE(ABORT,'synthetic migration failure'); END;").unwrap();
    assert!(Backend::open(&path)
        .err()
        .unwrap()
        .contains("synthetic migration failure"));
    sqlite::validate_schema_version(&connection, 2).unwrap();
    assert_eq!(
        connection
            .query_row(
                "SELECT count(*) FROM pragma_table_info('parties') WHERE name='city'",
                [],
                |r| r.get::<_, i64>(0)
            )
            .unwrap(),
        0
    );
    assert_eq!(schema_two::records(&path), before);
    connection
        .execute_batch("DROP TRIGGER synthetic_migration_failure")
        .unwrap();
    let backend = Backend::open(&path).unwrap();
    assert_eq!(
        backend.health().unwrap().schema_version,
        xl_billing_core::infrastructure::sqlite::SCHEMA_VERSION
    );
    let mut after = schema_two::records(&path);
    // Assert the appended schema-9/8 defaults before comparing all historical fields.
    for row in after.get_mut("workspace_preferences").unwrap() {
        assert_eq!(row.pop().as_deref(), Some("'{}'")); // print_options_json
        assert_eq!(row.pop().as_deref(), Some("'{}'")); // sales_column_widths_json
    }
    assert_eq!(after, before);
}

#[test]
fn legacy_party_can_edit_city_then_restart_without_changing_history_money_or_draft() {
    let root = tempfile::tempdir().unwrap();
    let path = root.path().join("legacy-city-edit.sqlite3");
    schema_two::fixture(&path);
    let backend = Backend::open(&path).unwrap();
    let before = backend.bootstrap().unwrap();
    let party = before.parties[0].clone();
    assert_eq!(party.city, "");
    let invoices = before
        .invoices
        .iter()
        .map(|row| backend.get_invoice(&row.id).unwrap())
        .collect::<Vec<_>>();
    let histories = before
        .invoices
        .iter()
        .map(|row| backend.invoice_history(&row.id).unwrap())
        .collect::<Vec<_>>();
    let records = schema_two::records(&path);
    let updated = backend
        .update_party_city(xl_billing_core::PartyCityInput {
            party_id: party.id.clone(),
            city: "  અમદાવાદ  ".into(),
        })
        .unwrap();
    assert_eq!(updated.id, party.id);
    assert_eq!(updated.city, "અમદાવાદ");
    assert_eq!(updated.outstanding_paise, "29000");
    drop(backend);
    let backend = Backend::open(&path).unwrap();
    let after = backend.bootstrap().unwrap();
    assert_eq!(after.parties[0].id, party.id);
    assert_eq!(after.parties[0].name, party.name);
    assert_eq!(after.parties[0].address, party.address);
    assert_eq!(after.parties[0].phone, party.phone);
    assert_eq!(after.parties[0].city, "અમદાવાદ");
    assert_eq!(after.parties[0].outstanding_paise, party.outstanding_paise);
    assert_eq!(after.draft, before.draft);
    assert_eq!(after.invoices, before.invoices);
    for (index, row) in before.invoices.iter().enumerate() {
        assert_eq!(backend.get_invoice(&row.id).unwrap(), invoices[index]);
        assert_eq!(backend.invoice_history(&row.id).unwrap(), histories[index]);
    }
    let after_records = schema_two::records(&path);
    for table in schema_two::TABLES {
        if !matches!(*table, "parties" | "audit_events") {
            assert_eq!(
                after_records[*table], records[*table],
                "City maintenance changed {table}"
            );
        }
    }
    let old_audit = &records["audit_events"];
    let new_audit = &after_records["audit_events"];
    assert_eq!(&new_audit[..old_audit.len()], old_audit);
    assert_eq!(new_audit.len(), old_audit.len() + 1);
}

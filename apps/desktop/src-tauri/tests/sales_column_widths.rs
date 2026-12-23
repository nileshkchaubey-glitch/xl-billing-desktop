#[path = "support/schema_two.rs"]
mod schema_two;
use rusqlite::{params, Connection};
use xl_billing_core::{infrastructure::sqlite, *};

fn preferences(json: serde_json::Value) -> WorkspacePreferences {
    serde_json::from_value(json).unwrap()
}

fn old_settings() -> WorkspacePreferences {
    preferences(serde_json::json!({
        "density": "COMPACT", "salesColumns": "STANDARD", "entryColumns": "DETAILS"
    }))
}

fn migrated_fixture(path: &std::path::Path) -> Backend {
    // Backend::open applies the registered schema 7 then schema 8 migrations.
    Backend::open(path).unwrap()
}

#[test]
fn widths_clamp_persist_reopen_preserve_old_settings_and_reset() {
    let directory = tempfile::tempdir().unwrap();
    let path = directory.path().join("synthetic-widths.sqlite3");
    let backend = migrated_fixture(&path);
    assert_eq!(backend.get_preferences().unwrap().sales_column_widths, None);
    let input = preferences(serde_json::json!({
        "density": "COMFORTABLE", "salesColumns": "DETAILED",
        "salesColumnWidths": {
            "srNo": -9, "invoice": 9999, "date": 1, "party": 9999,
            "total": -1, "received": 9999, "due": 321, "status": 1, "actions": 9999
        }
    }));
    let saved = backend.save_preferences(input).unwrap();
    let widths = saved.sales_column_widths.clone().unwrap();
    assert_eq!(
        serde_json::to_value(&widths).unwrap(),
        serde_json::json!({
            "srNo": 72, "invoice": 1600, "date": 120, "party": 1600,
            "total": 160, "received": 1600, "due": 321, "status": 140, "actions": 1600
        })
    );
    drop(backend);
    let backend = Backend::open(&path).unwrap();
    assert_eq!(backend.get_preferences().unwrap(), saved);
    let changed = backend.save_preferences(old_settings()).unwrap();
    assert_eq!(changed.sales_column_widths, Some(widths));
    assert_eq!(changed.density, "COMPACT");
    assert_eq!(changed.entry_columns, "DETAILS");
    let reset = backend
        .save_preferences(preferences(serde_json::json!({
            "density": "COMPACT", "salesColumns": "STANDARD", "salesColumnWidths": {}
        })))
        .unwrap();
    assert_eq!(reset.sales_column_widths, None);
    drop(backend);
    let reopened = Backend::open(&path).unwrap();
    assert_eq!(reopened.get_preferences().unwrap(), reset);
}

#[test]
fn invalid_width_contract_or_layout_does_not_replace_saved_preferences() {
    let directory = tempfile::tempdir().unwrap();
    let backend = migrated_fixture(&directory.path().join("synthetic-invalid.sqlite3"));
    let saved = backend.save_preferences(old_settings()).unwrap();
    for widths in [
        serde_json::json!({ "unknownColumn": 100 }),
        serde_json::json!({ "party": 100.5 }),
        serde_json::json!({ "party": "300" }),
    ] {
        assert!(
            serde_json::from_value::<WorkspacePreferences>(serde_json::json!({
                "density": "COMPACT", "salesColumns": "STANDARD", "salesColumnWidths": widths
            }))
            .is_err()
        );
    }
    let mut invalid = old_settings();
    invalid.density = "INVALID".into();
    invalid.sales_column_widths = Some(SalesColumnWidths::default());
    assert!(backend.save_preferences(invalid).is_err());
    assert_eq!(backend.get_preferences().unwrap(), saved);
}

#[test]
fn schema_six_to_eight_preserves_records_and_verified_preupgrade_snapshot() {
    let directory = tempfile::tempdir().unwrap();
    let path = directory.path().join("synthetic-schema-six.sqlite3");
    schema_two::fixture(&path);
    let mut connection = Connection::open(&path).unwrap();
    connection
        .execute_batch("PRAGMA foreign_keys=OFF;")
        .unwrap();
    let transaction = connection.transaction().unwrap();
    for (version, migration) in [
        (3, include_str!("../migrations/0003_party_city.sql")),
        (4, include_str!("../migrations/0004_legacy_openings.sql")),
        (5, include_str!("../migrations/0005_unified_legacy.sql")),
        (6, include_str!("../migrations/0006_manual_openings.sql")),
    ] {
        transaction.execute_batch(migration).unwrap();
        transaction
            .execute(
                "INSERT INTO schema_migrations VALUES(?1,?2,'2026-10-22')",
                params![version, sqlite::checksum(migration.as_bytes())],
            )
            .unwrap();
    }
    transaction.commit().unwrap();
    sqlite::validate_database_version(&connection, 6).unwrap();
    let old_records = schema_two::records(&path);
    drop(connection);

    let backend = Backend::open(&path).unwrap();
    assert_eq!(
        backend.health().unwrap().schema_version,
        xl_billing_core::infrastructure::sqlite::SCHEMA_VERSION
    );
    let mut migrated_records = schema_two::records(&path);
    // The appended presentation setting is new; all historical columns stay identical.
    for row in migrated_records.get_mut("workspace_preferences").unwrap() {
        assert_eq!(row.pop().as_deref(), Some("'{}'")); // A5 print preferences
        assert_eq!(row.pop().as_deref(), Some("'{}'")); // Sales widths
    }
    assert_eq!(migrated_records, old_records);
    assert_eq!(backend.get_preferences().unwrap().sales_column_widths, None);
    assert_eq!(
        backend.get_invoice_numbering().unwrap().mode,
        InvoiceNumberingMode::XlFinancialYear
    );
    let saved = backend.save_preferences(old_settings()).unwrap();
    assert_eq!(saved.sales_column_widths, None);
    let connection = Connection::open(&path).unwrap();
    sqlite::validate_database_version(
        &connection,
        xl_billing_core::infrastructure::sqlite::SCHEMA_VERSION,
    )
    .unwrap();
    let sequence: Vec<i64> = connection
        .prepare("SELECT version FROM schema_migrations ORDER BY version")
        .unwrap()
        .query_map([], |r| r.get(0))
        .unwrap()
        .map(|row| row.unwrap())
        .collect();
    assert_eq!(
        sequence,
        (1..=xl_billing_core::infrastructure::sqlite::SCHEMA_VERSION).collect::<Vec<_>>()
    );

    let backup_root = directory.path().join("verified-backups");
    let snapshots: Vec<_> = std::fs::read_dir(&backup_root)
        .unwrap()
        .map(|entry| entry.unwrap().path())
        .collect();
    assert_eq!(snapshots.len(), 1);
    let snapshot = &snapshots[0];
    let manifest: serde_json::Value =
        serde_json::from_slice(&std::fs::read(snapshot.join("manifest.json")).unwrap()).unwrap();
    assert_eq!(manifest["schemaVersion"], 6);
    let old_copy = snapshot.join("xl-billing-test-profile.sqlite3");
    let old_connection = Connection::open(&old_copy).unwrap();
    sqlite::validate_database_version(&old_connection, 6).unwrap();
    assert_eq!(schema_two::records(&old_copy), old_records);
    let current_data = std::fs::read(&old_copy).unwrap();
    use sha2::{Digest, Sha256};
    assert_eq!(
        manifest["databaseSha256"],
        format!("{:x}", Sha256::digest(&current_data))
    );
}

#[test]
fn schema_seven_to_eight_retains_selected_numbering_mode_and_old_records() {
    let directory = tempfile::tempdir().unwrap();
    let path = directory.path().join("synthetic-schema-seven.sqlite3");
    schema_two::fixture(&path);
    let mut connection = Connection::open(&path).unwrap();
    connection
        .execute_batch("PRAGMA foreign_keys=OFF;")
        .unwrap();
    let transaction = connection.transaction().unwrap();
    for (version, migration) in [
        (3, include_str!("../migrations/0003_party_city.sql")),
        (4, include_str!("../migrations/0004_legacy_openings.sql")),
        (5, include_str!("../migrations/0005_unified_legacy.sql")),
        (6, include_str!("../migrations/0006_manual_openings.sql")),
        (7, include_str!("../migrations/0007_numbering.sql")),
    ] {
        transaction.execute_batch(migration).unwrap();
        transaction
            .execute(
                "INSERT INTO schema_migrations VALUES(?1,?2,'2026-10-22')",
                params![version, sqlite::checksum(migration.as_bytes())],
            )
            .unwrap();
    }
    transaction
        .execute(
            "UPDATE invoice_numbering_configuration SET mode='INV_CONTINUOUS'",
            [],
        )
        .unwrap();
    transaction.commit().unwrap();
    sqlite::validate_database_version(&connection, 7).unwrap();
    let old_records = schema_two::records(&path);
    drop(connection);

    let backend = Backend::open(&path).unwrap();
    assert_eq!(
        backend.health().unwrap().schema_version,
        xl_billing_core::infrastructure::sqlite::SCHEMA_VERSION
    );
    assert_eq!(
        backend.get_invoice_numbering().unwrap().mode,
        InvoiceNumberingMode::InvContinuous
    );
    let mut migrated_records = schema_two::records(&path);
    for row in migrated_records.get_mut("workspace_preferences").unwrap() {
        assert_eq!(row.pop().as_deref(), Some("'{}'")); // A5 print preferences
        assert_eq!(row.pop().as_deref(), Some("'{}'")); // Sales widths
    }
    assert_eq!(migrated_records, old_records);
    let setting = backend
        .save_preferences(preferences(serde_json::json!({
            "density": "COMFORTABLE",
            "salesColumns": "DETAILED",
            "salesColumnWidths": { "party": 365 }
        })))
        .unwrap();
    assert_eq!(setting.sales_column_widths.unwrap().party, Some(365));
    drop(backend);
    let reopened = Backend::open(&path).unwrap();
    assert_eq!(
        reopened.get_invoice_numbering().unwrap().mode,
        InvoiceNumberingMode::InvContinuous
    );
    assert_eq!(
        reopened
            .get_preferences()
            .unwrap()
            .sales_column_widths
            .unwrap()
            .party,
        Some(365)
    );

    let snapshots: Vec<_> = std::fs::read_dir(directory.path().join("verified-backups"))
        .unwrap()
        .map(|entry| entry.unwrap().path())
        .collect();
    assert_eq!(snapshots.len(), 1);
    let manifest: serde_json::Value =
        serde_json::from_slice(&std::fs::read(snapshots[0].join("manifest.json")).unwrap())
            .unwrap();
    assert_eq!(manifest["schemaVersion"], 7);
    let original = snapshots[0].join("xl-billing-test-profile.sqlite3");
    let c = Connection::open(&original).unwrap();
    sqlite::validate_database_version(&c, 7).unwrap();
    assert_eq!(schema_two::records(&original), old_records);
}

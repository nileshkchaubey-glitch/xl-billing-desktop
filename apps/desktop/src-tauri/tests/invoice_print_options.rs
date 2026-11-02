#[path = "support/schema_two.rs"]
mod schema_two;
use rusqlite::{params, Connection};
use xl_billing_core::{infrastructure::sqlite, *};

fn preferences(json: serde_json::Value) -> WorkspacePreferences {
    serde_json::from_value(json).unwrap()
}

#[test]
fn print_fields_persist_and_older_layout_saves_preserve_them() {
    let dir = tempfile::tempdir().unwrap();
    let path = dir.path().join("synthetic-print-settings.sqlite3");
    let backend = Backend::open(&path).unwrap();
    assert_eq!(backend.health().unwrap().schema_version, 9);
    assert!(backend.get_preferences().unwrap().print_options.is_none());
    let base = serde_json::json!({"density":"COMPACT", "salesColumns":"STANDARD"});
    let defaults = InvoicePrintOptions::default();
    assert!(!defaults.packing_summary);
    assert!(defaults.received && defaults.final_qty);
    let mut setup = base.clone();
    setup["printOptions"] = serde_json::to_value(&defaults).unwrap();
    setup["printOptions"]["packingSummary"] = serde_json::json!(true);
    setup["printOptions"]["received"] = serde_json::json!(false);
    setup["salesColumnWidths"] = serde_json::json!({"party":290});
    let saved = backend.save_preferences(preferences(setup)).unwrap();
    let chosen = saved.print_options.clone().unwrap();
    assert!(chosen.packing_summary);
    assert!(!chosen.received);
    assert_eq!(saved.sales_column_widths.as_ref().unwrap().party, Some(290));
    drop(backend);
    let backend = Backend::open(&path).unwrap();
    assert_eq!(backend.get_preferences().unwrap(), saved);
    let layout = backend.save_preferences(preferences(base)).unwrap();
    assert_eq!(layout.print_options, Some(chosen));
    assert_eq!(
        layout.sales_column_widths.as_ref().unwrap().party,
        Some(290)
    );
    let mut restore = serde_json::json!({"density":"COMPACT", "salesColumns":"STANDARD"});
    restore["printOptions"] = serde_json::to_value(defaults).unwrap();
    let result = backend.save_preferences(preferences(restore)).unwrap();
    assert!(result.print_options.is_none());
    assert_eq!(
        result.sales_column_widths.as_ref().unwrap().party,
        Some(290)
    );
    for invalid in [
        serde_json::json!({"packingSummary":"on"}),
        serde_json::json!({"badOption":true}),
    ] {
        let candidate = serde_json::json!({
            "density":"COMPACT", "salesColumns":"STANDARD", "printOptions":invalid
        });
        assert!(serde_json::from_value::<WorkspacePreferences>(candidate).is_err());
    }
    assert_eq!(backend.get_preferences().unwrap(), result);
}

#[test]
fn schema_eight_to_nine_preserves_history_and_preupgrade_backup() {
    let dir = tempfile::tempdir().unwrap();
    let path = dir.path().join("synthetic-schema-eight.sqlite3");
    schema_two::fixture(&path);
    let mut c = Connection::open(&path).unwrap();
    c.execute_batch("PRAGMA foreign_keys=OFF;").unwrap();
    let tx = c.transaction().unwrap();
    for (version, migration) in [
        (3, include_str!("../migrations/0003_party_city.sql")),
        (4, include_str!("../migrations/0004_legacy_openings.sql")),
        (5, include_str!("../migrations/0005_unified_legacy.sql")),
        (6, include_str!("../migrations/0006_manual_openings.sql")),
        (7, include_str!("../migrations/0007_numbering.sql")),
        (
            8,
            include_str!("../migrations/0008_sales_column_widths.sql"),
        ),
    ] {
        tx.execute_batch(migration).unwrap();
        tx.execute(
            "INSERT INTO schema_migrations VALUES(?1,?2,'2026-10-22')",
            params![version, sqlite::checksum(migration.as_bytes())],
        )
        .unwrap();
    }
    tx.commit().unwrap();
    sqlite::validate_database_version(&c, 8).unwrap();
    let historical = schema_two::records(&path);
    drop(c);
    let backend = Backend::open(&path).unwrap();
    assert_eq!(backend.health().unwrap().schema_version, 9);
    assert_eq!(backend.get_preferences().unwrap().print_options, None);
    let mut updated = schema_two::records(&path);
    for row in updated.get_mut("workspace_preferences").unwrap() {
        assert_eq!(row.pop().as_deref(), Some("'{}'"));
    }
    assert_eq!(updated, historical);
    let snapshots: Vec<_> = std::fs::read_dir(dir.path().join("verified-backups"))
        .unwrap()
        .map(|entry| entry.unwrap().path())
        .collect();
    assert_eq!(snapshots.len(), 1);
    let manifest: serde_json::Value =
        serde_json::from_slice(&std::fs::read(snapshots[0].join("manifest.json")).unwrap())
            .unwrap();
    assert_eq!(manifest["schemaVersion"], 8);
    let original = snapshots[0].join("xl-billing-test-profile.sqlite3");
    let before = Connection::open(&original).unwrap();
    sqlite::validate_database_version(&before, 8).unwrap();
    assert_eq!(schema_two::records(&original), historical);
}

use rusqlite::Connection;
use xl_billing_core::*;

fn preferences(json: serde_json::Value) -> WorkspacePreferences {
    serde_json::from_value(json).unwrap()
}

fn old_settings() -> WorkspacePreferences {
    preferences(serde_json::json!({
        "density": "COMPACT", "salesColumns": "STANDARD", "entryColumns": "DETAILS"
    }))
}

fn migrated_fixture(path: &std::path::Path) -> Backend {
    let backend = Backend::open(path).unwrap();
    // DDL-only fixture in a disposable database. Do not invent/register schema 7 or 8.
    // Once integrated, Backend::open will already have applied the real migrations.
    let c = Connection::open(path).unwrap();
    let present: bool = c.query_row(
        "SELECT EXISTS(SELECT 1 FROM pragma_table_info('workspace_preferences') WHERE name='sales_column_widths_json')",
        [],
        |r| r.get(0),
    ).unwrap();
    if !present {
        c.execute_batch(include_str!("../migrations/0008_sales_column_widths.sql"))
            .unwrap();
    }
    backend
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
            "srNo": 72, "invoice": 420, "date": 120, "party": 640,
            "total": 160, "received": 480, "due": 321, "status": 140, "actions": 120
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
fn unregistered_schema_six_allows_old_settings_and_rejects_width_save_atomically() {
    let directory = tempfile::tempdir().unwrap();
    let path = directory.path().join("synthetic-schema-six.sqlite3");
    let backend = Backend::open(&path).unwrap();
    let c = Connection::open(&path).unwrap();
    let version: i64 = c
        .query_row("SELECT max(version) FROM schema_migrations", [], |r| {
            r.get(0)
        })
        .unwrap();
    // Replace this standalone guard with a registered 6 -> 7 -> 8 upgrade test at integration.
    assert_eq!(version, 6);
    let saved = backend.save_preferences(old_settings()).unwrap();
    let mut attempted = old_settings();
    attempted.density = "COMFORTABLE".into();
    attempted.sales_column_widths = Some(SalesColumnWidths::default());
    assert!(backend
        .save_preferences(attempted)
        .unwrap_err()
        .contains("integrated workspace update"));
    assert_eq!(backend.get_preferences().unwrap(), saved);
}

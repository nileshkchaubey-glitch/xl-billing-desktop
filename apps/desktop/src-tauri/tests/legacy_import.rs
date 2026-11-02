//! Synthetic file-to-profile import: no browser storage or owner exports.
use rusqlite::Connection;
use serde_json::{json, Value};
use sha2::{Digest, Sha256};
use std::{
    ffi::OsString,
    fs,
    path::{Path, PathBuf},
};
use xl_billing_core::*;

const CUTOFF: &str = "2026-10-10";
const DATABASE: &str = "xl-billing-test-profile.sqlite3";
fn backup(mut change: impl FnMut(&mut Value)) -> Vec<u8> {
    let mut records = json!({
        "settings":{"shopName":"Synthetic Migration Shop","address":"Fictional Road","phone":"","cloudApiKey":"never-transfer","pinHash":"never-transfer","invoiceEntry":{"showBrand":true}},
        "parties":[{"id":"p1","name":"Synthetic Legacy Customer","openingBal":20000,"area":"Original area"}],
        "items":[{"id":"i1","name":"Synthetic Legacy Item","unit":"Pcs","saleRate":30}],
        "invoices":[
            {"id":"s1","invoiceNo":"XL/2026-27/000001","date":CUTOFF,"partyId":"p1","partyName":"Synthetic Legacy Customer","total":100,"subtotal":100,"discount":0,"taxAmt":0,"paid":25,"balance":75,"payments":[{"id":"pay1","date":CUTOFF,"amt":25}],"items":[{"itemId":"i1","name":"Synthetic saved item","qty":10,"rate":10,"amt":100,"packCount":2}]},
            {"id":"cancelled","invoiceNo":"OLD-CANCELLED","date":CUTOFF,"partyId":"p1","total":500,"paid":0,"balance":500,"status":"cancelled","items":[{"itemId":"i1","name":"Synthetic saved item","qty":10,"rate":50,"amt":500}]}
        ],
        "purchases":[],"retail":[],"audit":[]
    });
    change(&mut records);
    let rows:Vec<_>=records.as_object().unwrap().iter().map(|(key,value)|json!({"key":format!("shop4_{key}"),"value":serde_json::to_string(value).unwrap()})).collect();
    let payload = json!({"records":rows});
    let signed=format!("{{\"format\":\"xl-billing-private\",\"version\":1,\"createdAt\":\"2026-10-10T12:00:00.000Z\",\"payload\":{}}}",serde_json::to_string(&payload).unwrap());
    let checksum = format!("{:x}", Sha256::digest(signed.as_bytes()));
    serde_json::to_vec(&json!({"format":"xl-billing-private","version":1,"createdAt":"2026-10-10T12:00:00.000Z","payload":payload,"checksum":{"algorithm":"SHA-256","value":checksum}})).unwrap()
}
fn input(path: &Path, parent: &Path, preview: &LegacyImportPreview) -> LegacyImportInput {
    LegacyImportInput {
        independent_openings_approved: true,
        source_path: path.to_str().unwrap().into(),
        cutoff_date: CUTOFF.into(),
        source_sha256: preview.source_sha256.clone(),
        destination_parent: parent.to_str().unwrap().into(),
        confirmation: "IMPORT INTO NEW PROFILE".into(),
        synthetic_only: true,
        party_mappings: preview.party_mappings.clone(),
    }
}
fn select(directory: &str, argument: &str) -> Result<PathBuf, String> {
    profile::database_path(
        PathBuf::from("unused-original"),
        [OsString::from(argument), OsString::from(directory)],
    )
}

#[test]
fn sparse_export_requires_explicit_mapping_and_persists_unresolved_archive_references() {
    let root = tempfile::tempdir().unwrap();
    let original = Backend::open(":memory:").unwrap();
    let before = original.bootstrap().unwrap();
    let source = root.path().join("synthetic-sparse.json");
    let bytes = backup(|r| {
        r.as_object_mut().unwrap().remove("purchases");
        r.as_object_mut().unwrap().remove("retail");
        r["parties"]
            .as_array_mut()
            .unwrap()
            .push(json!({"id":"p2","name":"Synthetic Other Customer","openingBal":0}));
        r["invoices"][0]["partyId"] = json!("deleted-party");
        r["invoices"][0]["items"][0]["itemId"] = json!("deleted-item");
        let mut name_only = r["invoices"][0].clone();
        name_only["id"] = json!("name-only");
        name_only["invoiceNo"] = json!("NAME-ONLY");
        name_only["payments"][0]["id"] = json!("pay-name-only");
        name_only.as_object_mut().unwrap().remove("partyId");
        r["invoices"].as_array_mut().unwrap().push(name_only);
    });
    fs::write(&source, &bytes).unwrap();
    let mut selection = LegacyPreviewInput {
        independent_openings_approved: true,
        source_path: source.to_str().unwrap().into(),
        cutoff_date: CUTOFF.into(),
        party_mappings: Default::default(),
    };
    let blocked = original.preview_legacy_import(selection.clone()).unwrap();
    assert_eq!(blocked.party_resolutions.len(), 2);
    assert_eq!(blocked.source_total_paise, "20000");
    assert_eq!(blocked.source_paid_paise, "5000");
    assert!(original
        .import_legacy(input(&source, root.path(), &blocked))
        .is_err());
    assert_eq!(fs::read_dir(root.path()).unwrap().count(), 1);
    selection.party_mappings = [
        ("s1".into(), "p1".into()),
        ("name-only".into(), "p1".into()),
    ]
    .into();
    let checked = original.preview_legacy_import(selection).unwrap();
    assert!(checked.errors.is_empty(), "{:?}", checked.errors);
    assert_eq!(checked.opening_total_paise, "2000000");
    assert_eq!(checked.invoice_outstanding_paise, "15000");
    let request = input(&source, root.path(), &checked);
    let result = original.import_legacy(request.clone()).unwrap();
    let imported = Backend::open(select(&result.directory, "--imported-profile").unwrap()).unwrap();
    let boot = imported.bootstrap().unwrap();
    assert_eq!(
        boot.parties
            .iter()
            .find(|p| p.name == "Synthetic Legacy Customer")
            .unwrap()
            .outstanding_paise,
        "2015000"
    );
    assert_eq!(boot.invoices.len(), 3);
    assert!(boot.invoices.iter().all(|i| i.imported));
    assert_eq!(boot.items.len(), 1);
    let archive = imported
        .legacy_archive(LegacyArchiveFilter {
            search: "".into(),
            collection: Some("invoices".into()),
            offset: 0,
            limit: 25,
        })
        .unwrap();
    let record = archive.rows.iter().find(|r| r.source_id == "s1").unwrap();
    let body: Value = serde_json::from_str(&record.body_json).unwrap();
    assert_eq!(body["partyId"], "deleted-party");
    assert_eq!(
        body["importReferenceResolution"]["partyStatus"],
        "explicitly mapped"
    );
    assert_eq!(
        body["importReferenceResolution"]["items"][0]["status"],
        "unresolved"
    );
    assert_eq!(
        original.import_legacy(request.clone()).unwrap().batch_id,
        result.batch_id
    );
    let mut changed = request;
    changed.party_mappings.insert("s1".into(), "p2".into());
    assert!(original
        .import_legacy(changed)
        .unwrap_err()
        .contains("different Party mappings"));
    assert_eq!(original.bootstrap().unwrap(), before);
    assert_eq!(fs::read(&source).unwrap(), bytes);
    let c = Connection::open(select(&result.directory, "--imported-profile").unwrap()).unwrap();
    let summary: String = c
        .query_row("SELECT summary_json FROM import_batches", [], |r| r.get(0))
        .unwrap();
    let summary: Value = serde_json::from_str(&summary).unwrap();
    assert_eq!(summary["partyMappings"]["name-only"], "p1");
    assert_eq!(summary["openingTotalPaise"], "2000000");
    assert_eq!(summary["invoiceOutstandingPaise"], "15000");
}
#[test]
fn import_is_isolated_reconciled_archived_and_restart_idempotent() {
    let root = tempfile::tempdir().unwrap();
    let original = Backend::open(root.path().join("original.sqlite3")).unwrap();
    let source = root.path().join("synthetic.json");
    let bytes = backup(|_| {});
    fs::write(&source, &bytes).unwrap();
    let before = original.bootstrap().unwrap();
    let preview = original
        .preview_legacy_import(LegacyPreviewInput {
            independent_openings_approved: true,
            source_path: source.to_str().unwrap().into(),
            cutoff_date: CUTOFF.into(),
            party_mappings: Default::default(),
        })
        .unwrap();
    assert!(preview.errors.is_empty(), "{:?}", preview.errors);
    assert_eq!(preview.cancelled_count, 1);
    assert_eq!(preview.opening_total_paise, "2000000");
    assert_eq!(preview.invoice_outstanding_paise, "7500");
    assert_eq!(preview.source_total_paise, "10000");
    assert_eq!(preview.source_paid_paise, "2500");
    let request = input(&source, root.path(), &preview);
    let result = original.import_legacy(request.clone()).unwrap();
    assert_eq!(original.bootstrap().unwrap(), before);
    assert_eq!(fs::read(&source).unwrap(), bytes);
    let profile_path = select(&result.directory, "--imported-profile").unwrap();
    let imported = Backend::open(&profile_path).unwrap();
    let bootstrap = imported.bootstrap().unwrap();
    assert_eq!(bootstrap.parties[0].outstanding_paise, "2007500");
    assert_eq!(bootstrap.invoices.len(), 2);
    assert!(bootstrap.invoices.iter().all(|i| i.imported));
    assert!(bootstrap.imported_profile.unwrap().synthetic_only);
    assert_eq!(imported.get_preferences().unwrap().entry_columns, "DETAILS");
    let archive = imported
        .legacy_archive(LegacyArchiveFilter {
            search: "OLD-CANCELLED".into(),
            collection: None,
            offset: 0,
            limit: 25,
        })
        .unwrap();
    assert_eq!(archive.total_rows, 1);
    assert_eq!(archive.rows[0].status, "cancelled");
    let all = imported
        .legacy_archive(LegacyArchiveFilter {
            search: "".into(),
            collection: None,
            offset: 0,
            limit: 200,
        })
        .unwrap();
    assert!(!serde_json::to_string(&all)
        .unwrap()
        .contains("never-transfer"));
    assert_eq!(
        imported
            .financial_report(ReportFilter {
                kind: "SALES".into(),
                party_id: None,
                from_date: None,
                to_date: None,
                as_of_date: CUTOFF.into(),
                offset: 0,
                limit: 200
            })
            .unwrap()
            .total_rows,
        1
    );
    let invoice = imported
        .create_invoice(InvoiceInput {
            idempotency_key: "new-post-import".into(),
            party_id: bootstrap.parties[0].id.clone(),
            invoice_date: CUTOFF.into(),
            due_date: None,
            notes: "".into(),
            lines: vec![LineInput {
                item_id: bootstrap.items[0].id.clone(),
                packs: "".into(),
                qty: "1".into(),
                rate_paise: "3000".into(),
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
    assert_eq!(invoice.invoice_number, "XL/2026-27/000002");
    drop(imported);
    drop(original);
    let reopened = Backend::open(root.path().join("original.sqlite3")).unwrap();
    let retry = reopened.import_legacy(request).unwrap();
    assert_eq!(retry.batch_id, result.batch_id);
    assert_eq!(retry.directory, result.directory);
    let imported = Backend::open(profile_path).unwrap();
    assert_eq!(imported.list_opening_receivables(None).unwrap().len(), 1);
    assert_eq!(imported.bootstrap().unwrap().invoices.len(), 3);
}
#[test]
fn changed_source_invalid_confirmation_and_financial_errors_create_nothing() {
    let root = tempfile::tempdir().unwrap();
    let original = Backend::open(":memory:").unwrap();
    let source = root.path().join("synthetic.json");
    fs::write(&source, backup(|_| {})).unwrap();
    let preview = original
        .preview_legacy_import(LegacyPreviewInput {
            independent_openings_approved: true,
            source_path: source.to_str().unwrap().into(),
            cutoff_date: CUTOFF.into(),
            party_mappings: Default::default(),
        })
        .unwrap();
    let mut request = input(&source, root.path(), &preview);
    request.confirmation.clear();
    assert!(original.import_legacy(request.clone()).is_err());
    request.confirmation = "IMPORT INTO NEW PROFILE".into();
    fs::write(
        &source,
        backup(|r| r["settings"]["shopName"] = json!("Changed synthetic business")),
    )
    .unwrap();
    assert!(original
        .import_legacy(request)
        .unwrap_err()
        .contains("changed"));
    fs::write(
        &source,
        backup(|r| r["invoices"][0]["balance"] = json!(1000)),
    )
    .unwrap();
    let bad = original
        .preview_legacy_import(LegacyPreviewInput {
            independent_openings_approved: true,
            source_path: source.to_str().unwrap().into(),
            cutoff_date: CUTOFF.into(),
            party_mappings: Default::default(),
        })
        .unwrap();
    assert!(!bad.errors.is_empty());
    assert!(original
        .import_legacy(input(&source, root.path(), &bad))
        .is_err());
    assert_eq!(fs::read_dir(root.path()).unwrap().count(), 1);
    assert!(original.bootstrap().unwrap().business.is_none());
}
#[test]
fn existing_directory_is_never_overwritten_and_interrupted_staging_does_not_block_retry() {
    let root = tempfile::tempdir().unwrap();
    let original = Backend::open(":memory:").unwrap();
    let source = root.path().join("synthetic.json");
    fs::write(&source, backup(|_| {})).unwrap();
    let preview = original
        .preview_legacy_import(LegacyPreviewInput {
            independent_openings_approved: true,
            source_path: source.to_str().unwrap().into(),
            cutoff_date: CUTOFF.into(),
            party_mappings: Default::default(),
        })
        .unwrap();
    let final_name = format!(
        "XL-Billing-Imported-Test-v2-{CUTOFF}-{}",
        &preview.source_sha256[..16]
    );
    let reserved = root.path().join(&final_name);
    fs::create_dir(&reserved).unwrap();
    fs::write(reserved.join("keep.txt"), b"owned by another operation").unwrap();
    assert!(original
        .import_legacy(input(&source, root.path(), &preview))
        .is_err());
    assert_eq!(
        fs::read(reserved.join("keep.txt")).unwrap(),
        b"owned by another operation"
    );
    let parent = root.path().join("new-parent");
    fs::create_dir(&parent).unwrap();
    let incomplete = parent.join(".XL-Billing-Import-Incomplete-interrupted-synthetic");
    fs::create_dir(&incomplete).unwrap();
    fs::write(incomplete.join("keep.txt"), b"inspect separately").unwrap();
    let result = original
        .import_legacy(input(&source, &parent, &preview))
        .unwrap();
    assert!(Path::new(&result.directory)
        .join("xl-imported-profile.json")
        .exists());
    assert!(incomplete.join("keep.txt").exists());
}
#[test]
fn business_mode_provenance_survives_verified_restore_without_becoming_synthetic() {
    // All records are independently authored synthetic fixtures. The false flag
    // exercises future cutover identity; it does not import real owner data.
    let root = tempfile::tempdir().unwrap();
    let original = Backend::open(":memory:").unwrap();
    let source = root.path().join("synthetic.json");
    fs::write(&source, backup(|_| {})).unwrap();
    let preview = original
        .preview_legacy_import(LegacyPreviewInput {
            independent_openings_approved: true,
            source_path: source.to_str().unwrap().into(),
            cutoff_date: CUTOFF.into(),
            party_mappings: Default::default(),
        })
        .unwrap();
    let mut request = input(&source, root.path(), &preview);
    request.synthetic_only = false;
    let result = original.import_legacy(request).unwrap();
    let db = Backend::open(select(&result.directory, "--imported-profile").unwrap()).unwrap();
    assert!(
        !db.bootstrap()
            .unwrap()
            .imported_profile
            .unwrap()
            .synthetic_only
    );
    let backup = root.path().join("verified-backup");
    db.create_backup(backup.to_str().unwrap().into()).unwrap();
    let restored = root.path().join("restored-copy");
    let recovery = db
        .restore_backup(
            backup.to_str().unwrap().into(),
            restored.to_str().unwrap().into(),
            "RESTORE TO NEW TEST PROFILE".into(),
        )
        .unwrap();
    assert_eq!(
        recovery.profile_argument.as_deref(),
        Some("--imported-profile")
    );
    let restored_db =
        Backend::open(select(restored.to_str().unwrap(), "--imported-profile").unwrap()).unwrap();
    assert!(
        !restored_db
            .bootstrap()
            .unwrap()
            .imported_profile
            .unwrap()
            .synthetic_only
    );
    fs::write(
        restored.join("xl-synthetic-profile.json"),
        r#"{"formatVersion":1,"syntheticOnly":true}"#,
    )
    .unwrap();
    assert!(select(restored.to_str().unwrap(), "--synthetic-profile").is_err());
    let c = Connection::open(restored.join(DATABASE)).unwrap();
    assert_eq!(
        c.query_row("SELECT count(*) FROM import_batches", [], |r| r
            .get::<_, i64>(0))
            .unwrap(),
        1
    );
}

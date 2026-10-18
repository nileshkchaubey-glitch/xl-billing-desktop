//! File selection is native-shell infrastructure; import policy stays in Rust.
use super::{
    dto::*,
    support::{json, text},
    Backend,
};
use crate::{
    domain::{
        legacy_import::{build_plan_with_mappings, LegacyImportPlan},
        numbering,
    },
    infrastructure::{legacy, sqlite},
};
use rusqlite::{Connection, OpenFlags, TransactionBehavior};
use std::{
    fs::{self, File, OpenOptions},
    io::{Read, Write},
    path::{Path, PathBuf},
};

const MAX_SOURCE_BYTES: u64 = 20 * 1024 * 1024;
pub(crate) const IMPORT_MARKER: &str = "xl-imported-profile.json";
#[derive(serde::Serialize, serde::Deserialize)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
pub(crate) struct ImportMarker {
    pub format_version: u32,
    pub synthetic_only: bool,
    pub source_sha256: String,
    pub batch_id: String,
}
fn source(input: &LegacyPreviewInput) -> Result<LegacyImportPlan, String> {
    numbering::date(&input.cutoff_date, "Migration cutoff date")?;
    let path = Path::new(&input.source_path);
    if !path.is_absolute() {
        return Err("Choose an absolute JSON backup path".into());
    }
    let metadata = fs::symlink_metadata(path).map_err(|_| "Cannot read selected backup file")?;
    if !metadata.is_file() || metadata.len() > MAX_SOURCE_BYTES {
        return Err("Choose a regular JSON backup no larger than 20 MB".into());
    }
    let mut bytes = Vec::new();
    File::open(path)
        .map_err(|_| "Cannot open selected backup")?
        .take(MAX_SOURCE_BYTES + 1)
        .read_to_end(&mut bytes)
        .map_err(|_| "Cannot read selected backup")?;
    if bytes.len() as u64 > MAX_SOURCE_BYTES {
        return Err("JSON backup exceeds 20 MB".into());
    }
    let mut plan = build_plan_with_mappings(&bytes, &input.cutoff_date, &input.party_mappings)?;
    crate::domain::legacy_unified::prepare(&mut plan, input.independent_openings_approved)?;
    Ok(plan)
}
fn preview(plan: &LegacyImportPlan) -> Result<LegacyImportPreview, String> {
    let outstanding = plan.unified_invoices.iter().try_fold(0_i128, |sum, i| {
        crate::domain::money::paise(&i.invoice.balance_paise, "Imported balance")
            .map(|n| sum + i128::from(n))
    })?;
    let adjustments = plan
        .unified_invoices
        .iter()
        .filter(|i| i.invoice.status == "ISSUED")
        .filter_map(|i| i.invoice.imported.as_ref())
        .try_fold(0_i128, |sum, i| {
            crate::domain::money::paise(&i.settlement_discount_paise, "Imported adjustment")
                .map(|n| sum + i128::from(n))
        })?;
    Ok(LegacyImportPreview {
        independent_openings_approved: plan.independent_openings_approved,
        invoice_count: plan.unified_invoices.len(),
        payment_count: plan
            .unified_invoices
            .iter()
            .map(|i| i.settlements.iter().filter(|p| !p.non_cash).count())
            .sum(),
        invoice_outstanding_paise: outstanding.to_string(),
        settlement_discount_paise: adjustments.to_string(),
        source_sha256: plan.source_sha256.clone(),
        created_at: plan.created_at.clone(),
        cutoff_date: plan.cutoff.clone(),
        business: BusinessInput {
            name: plan.business.name.clone(),
            address: plan.business.address.clone(),
            phone: plan.business.phone.clone(),
        },
        collection_counts: plan.collection_counts.clone(),
        source_total_paise: plan.source_total_paise.clone(),
        source_paid_paise: plan.source_paid_paise.clone(),
        opening_total_paise: plan.opening_total_paise.clone(),
        parties: plan
            .parties
            .iter()
            .map(|p| LegacyPreviewParty {
                source_id: p.source_id.clone(),
                name: p.name.clone(),
                opening_paise: p.opening_paise.clone(),
            })
            .collect(),
        item_count: plan.items.len(),
        archive_count: plan.history.len(),
        cancelled_count: plan
            .history
            .iter()
            .filter(|h| h.status == "cancelled")
            .count(),
        warnings: plan.warnings.clone(),
        errors: plan.errors.clone(),
        party_mappings: plan.party_mappings.clone(),
        party_resolutions: plan
            .party_resolutions
            .iter()
            .map(|r| LegacyPartyResolution {
                invoice_source_id: r.invoice_source_id.clone(),
                reference: r.reference.clone(),
                source_party_id: r.source_party_id.clone(),
                party_name: r.party_name.clone(),
                outstanding_paise: r.outstanding_paise.clone(),
                mapped_party_source_id: r.mapped_party_source_id.clone(),
            })
            .collect(),
    })
}
fn validate_masters(plan: &LegacyImportPlan) -> Result<(), String> {
    text(&plan.business.name, "Business name", 160, true)?;
    text(&plan.business.address, "Business address", 2000, false)?;
    text(&plan.business.phone, "Business phone", 80, false)?;
    for p in &plan.parties {
        text(&p.name, "Party name", 160, true)?;
        text(&p.phone, "Party phone", 80, false)?;
        text(&p.address, "Party address", 2000, false)?;
        text(&p.city, "Party city", 160, false)?;
    }
    for i in &plan.items {
        text(&i.name, "Item name", 160, true)?;
        text(&i.unit, "Unit", 40, true)?;
        text(&i.brand, "Brand", 160, false)?;
        text(&i.packing, "Packing", 160, false)?;
        if i.qty_precision > 3 {
            return Err("Imported quantity precision exceeds supported limit".into());
        }
    }
    Ok(())
}
impl Backend {
    pub fn preview_legacy_import(
        &self,
        input: LegacyPreviewInput,
    ) -> Result<LegacyImportPreview, String> {
        let mut plan = source(&input)?;
        if let Err(error) = validate_masters(&plan) {
            plan.errors.push(error);
        }
        preview(&plan)
    }
    pub fn import_legacy(&self, input: LegacyImportInput) -> Result<LegacyImportResult, String> {
        if input.confirmation != "IMPORT INTO NEW PROFILE" {
            return Err("Type IMPORT INTO NEW PROFILE to confirm isolated import".into());
        }
        let plan = source(&LegacyPreviewInput {
            independent_openings_approved: input.independent_openings_approved,
            source_path: input.source_path.clone(),
            cutoff_date: input.cutoff_date.clone(),
            party_mappings: input.party_mappings.clone(),
        })?;
        if plan.source_sha256 != input.source_sha256 {
            return Err("Source changed after preview. Validate it again before importing.".into());
        }
        validate_masters(&plan)?;
        if !plan.errors.is_empty() {
            return Err(
                "Resolve the financial or mapping errors shown in preview before importing".into(),
            );
        }
        let parent = Path::new(&input.destination_parent);
        if !parent.is_absolute()
            || !fs::symlink_metadata(parent)
                .map_err(|_| "Choose an existing writable destination folder")?
                .file_type()
                .is_dir()
        {
            return Err("Choose an existing absolute destination folder, not a link".into());
        }
        let parent = fs::canonicalize(parent).map_err(|_| "Cannot inspect destination folder")?;
        let name = format!(
            "XL-Billing-Imported-{}-v2-{}-{}",
            if input.synthetic_only {
                "Test"
            } else {
                "Business"
            },
            plan.cutoff,
            &plan.source_sha256[..16]
        );
        let destination = parent.join(name);
        // A deterministic final directory makes a successful retry restart-safe.
        // It can only return the identical already-completed batch, never merge.
        if destination
            .try_exists()
            .map_err(|_| "Cannot inspect import destination")?
        {
            return completed(&destination, &plan, input.synthetic_only);
        }
        let staging = parent.join(format!(".XL-Billing-Import-Incomplete-{}", sqlite::id()));
        fs::create_dir(&staging)
            .map_err(|_| "Cannot create new import profile; check space and permissions")?;
        let outcome = (|| {
            let database = staging.join("xl-billing-test-profile.sqlite3");
            let mut c = sqlite::open(&database)?;
            let batch = sqlite::id();
            let tx = c
                .transaction_with_behavior(TransactionBehavior::Immediate)
                .map_err(sqlite::error)?;
            legacy::populate(
                &tx,
                &plan,
                &batch,
                input.synthetic_only,
                &json(&preview(&plan)?)?,
            )?;
            sqlite::validate_database_version(&tx, sqlite::SCHEMA_VERSION)?;
            tx.commit().map_err(sqlite::error)?;
            c.execute_batch("PRAGMA wal_checkpoint(TRUNCATE)")
                .map_err(sqlite::error)?;
            drop(c);
            OpenOptions::new()
                .read(true)
                .write(true)
                .open(&database)
                .and_then(|f| f.sync_all())
                .map_err(|_| "Cannot flush imported database")?;
            let marker = ImportMarker {
                format_version: 1,
                synthetic_only: input.synthetic_only,
                source_sha256: plan.source_sha256.clone(),
                batch_id: batch,
            };
            let mut file = OpenOptions::new()
                .write(true)
                .create_new(true)
                .open(staging.join(IMPORT_MARKER))
                .map_err(|_| "Cannot create completed import marker")?;
            file.write_all(json(&marker)?.as_bytes())
                .and_then(|_| file.sync_all())
                .map_err(|_| "Cannot flush completed import marker")?;
            drop(file);
            // Recheck source bytes before publication, not just before parsing.
            if source(&LegacyPreviewInput {
                independent_openings_approved: input.independent_openings_approved,
                source_path: input.source_path,
                cutoff_date: input.cutoff_date,
                party_mappings: input.party_mappings,
            })?
            .source_sha256
                != plan.source_sha256
            {
                return Err("Source changed while importing. Re-preview before retrying.".into());
            }
            let published = publish_profile(&staging, &destination, &plan, input.synthetic_only);
            cleanup_owned_staging(&staging);
            published
        })();
        if outcome.is_err() {
            cleanup_owned_staging(&staging);
        }
        outcome
    }
    pub fn legacy_archive(
        &self,
        mut filter: LegacyArchiveFilter,
    ) -> Result<LegacyArchivePage, String> {
        if filter.offset < 0 || !(1..=200).contains(&filter.limit) {
            return Err("Archive page size must be 1–200 with a nonnegative offset".into());
        }
        filter.search = text(&filter.search, "Archive search", 200, false)?;
        if let Some(collection) = &filter.collection {
            text(collection, "Archive collection", 80, true)?;
        }
        let c = self.connection()?;
        legacy::archive(&c, &filter)
    }
}
fn completed(
    directory: &Path,
    plan: &LegacyImportPlan,
    synthetic_only: bool,
) -> Result<LegacyImportResult, String> {
    let marker = read_import_marker(directory)?;
    if marker.source_sha256 != plan.source_sha256 || marker.synthetic_only != synthetic_only {
        return Err(
            "Destination already exists with different provenance; choose another parent".into(),
        );
    }
    let path = directory.join("xl-billing-test-profile.sqlite3");
    if !fs::symlink_metadata(&path)
        .map_err(|_| "Completed import database is missing")?
        .is_file()
    {
        return Err("Completed import database must be a regular file".into());
    }
    let c = Connection::open_with_flags(&path, OpenFlags::SQLITE_OPEN_READ_ONLY)
        .map_err(sqlite::error)?;
    sqlite::validate_database_version(&c, sqlite::SCHEMA_VERSION)?;
    let matches:bool=c.query_row("SELECT EXISTS(SELECT 1 FROM import_batches WHERE id=?1 AND source_sha256=?2 AND cutoff_date=?3 AND synthetic_only=?4)",rusqlite::params![marker.batch_id,plan.source_sha256,plan.cutoff,synthetic_only],|r|r.get(0)).map_err(sqlite::error)?;
    if !matches {
        return Err("Import profile provenance does not match its database".into());
    }
    // Retries may return an existing profile only for the same explicit identity
    // decisions. Older completed summaries without mappings mean an empty map.
    let summary: String = c
        .query_row(
            "SELECT summary_json FROM import_batches WHERE id=?1",
            [&marker.batch_id],
            |r| r.get(0),
        )
        .map_err(sqlite::error)?;
    let summary: serde_json::Value =
        serde_json::from_str(&summary).map_err(|_| "Import summary is invalid")?;
    let saved: std::collections::BTreeMap<String, String> = serde_json::from_value(
        summary
            .get("partyMappings")
            .cloned()
            .unwrap_or_else(|| serde_json::json!({})),
    )
    .map_err(|_| "Import mapping provenance is invalid")?;
    if saved != plan.party_mappings {
        return Err("Destination already exists with different Party mappings; review the completed profile or choose another parent".into());
    }
    Ok(LegacyImportResult {
        invoice_count: plan.unified_invoices.len(),
        payment_count: plan
            .unified_invoices
            .iter()
            .map(|i| i.settlements.iter().filter(|p| !p.non_cash).count())
            .sum(),
        directory: directory
            .to_str()
            .ok_or("Destination path cannot be represented")?
            .into(),
        batch_id: marker.batch_id,
        source_sha256: plan.source_sha256.clone(),
        party_count: plan.parties.len(),
        item_count: plan.items.len(),
        archive_count: plan.history.len(),
        opening_total_paise: plan.opening_total_paise.clone(),
        executable_path: None,
    })
}
pub(crate) fn read_import_marker(directory: &Path) -> Result<ImportMarker, String> {
    let path = directory.join(IMPORT_MARKER);
    let metadata = fs::symlink_metadata(&path)
        .map_err(|_| "Only a completed imported profile can be opened")?;
    if !metadata.is_file() || metadata.len() > 4096 {
        return Err("Imported profile marker is invalid".into());
    }
    let marker: ImportMarker = serde_json::from_reader(
        File::open(path)
            .map_err(|_| "Cannot read import marker")?
            .take(4096),
    )
    .map_err(|_| "Imported profile marker is invalid")?;
    if marker.format_version != 1
        || marker.source_sha256.len() != 64
        || !marker.source_sha256.bytes().all(|b| b.is_ascii_hexdigit())
        || marker.batch_id.is_empty()
    {
        return Err("Imported profile marker is invalid".into());
    }
    Ok(marker)
}
fn cleanup_owned_staging(directory: &PathBuf) {
    // Never recursively remove or traverse an external/unknown directory.
    for name in [
        "xl-billing-test-profile.sqlite3",
        "xl-billing-test-profile.sqlite3-wal",
        "xl-billing-test-profile.sqlite3-shm",
        IMPORT_MARKER,
    ] {
        let _ = fs::remove_file(directory.join(name));
    }
    let _ = fs::remove_dir(directory);
}

#[cfg(windows)]
fn publish_profile(
    staging: &Path,
    destination: &Path,
    plan: &LegacyImportPlan,
    synthetic_only: bool,
) -> Result<LegacyImportResult, String> {
    // Windows directory moves refuse an existing destination, including an
    // empty directory. Move the fully flushed database+marker together, so a
    // crash cannot expose a partially published profile. Source and destination
    // share a parent/volume. See Microsoft's MoveFileExW documentation.
    match fs::rename(staging, destination) {
        Ok(()) => completed(destination, plan, synthetic_only),
        Err(_) if destination.exists() => completed(destination, plan, synthetic_only),
        Err(error) => Err(format!(
            "Cannot publish the new import profile; original profiles are unchanged: {error}"
        )),
    }
}
#[cfg(not(windows))]
fn publish_profile(
    staging: &Path,
    destination: &Path,
    plan: &LegacyImportPlan,
    synthetic_only: bool,
) -> Result<LegacyImportResult, String> {
    // Portable no-overwrite fallback for development hosts. A process interruption
    // before the completion marker requires a new destination parent; never
    // delete or take ownership of an externally existing directory on retry.
    fs::create_dir(destination).map_err(|_| "Import destination exists or cannot be created")?;
    let result = (|| {
        for name in ["xl-billing-test-profile.sqlite3", IMPORT_MARKER] {
            fs::hard_link(staging.join(name), destination.join(name))
                .map_err(|_| "Cannot publish import safely on this filesystem")?;
        }
        completed(destination, plan, synthetic_only)
    })();
    if result.is_err() {
        cleanup_owned_staging(&destination.to_path_buf());
    }
    result
}

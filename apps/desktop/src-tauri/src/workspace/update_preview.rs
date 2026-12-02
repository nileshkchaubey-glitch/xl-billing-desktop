//! Preparation preview only. No installer, restart marker or live app wiring.
use crate::update_preflight::{download::VerifiedDownload, offer_session::Consent};
use crate::{
    application::{
        backups::{BackupResult, RESTORE_CONFIRMATION},
        cloud_backup::BackupLock,
    },
    workspace::Workspace,
    Backend,
};
use std::{fs, path::Path, sync::RwLockWriteGuard};
use uuid::Uuid;

#[must_use]
pub struct PreparedBackup<'a> {
    backend: RwLockWriteGuard<'a, Backend>,
    _lock: BackupLock,
    snapshot: BackupResult,
    recovery: BackupResult,
}
impl PreparedBackup<'_> {
    pub fn snapshot(&self) -> &BackupResult {
        &self.snapshot
    }
    pub fn recovery(&self) -> &BackupResult {
        &self.recovery
    }
    pub fn revalidate(&self) -> Result<(), String> {
        if self
            .backend
            .validate_backup(self.snapshot.directory.clone())?
            != self.snapshot.manifest
            || self
                .backend
                .validate_backup(self.recovery.directory.clone())?
                != self.snapshot.manifest
        {
            return Err("Update backup or recovery copy changed".into());
        }
        Ok(())
    }
}
/// Explicit development preview. A future native coordinator must also reserve
/// PDF/editor jobs, verify free space and process ownership, and keep the guard
/// through handoff. This is not an installation gate.
pub fn prepare_backup<'a>(
    consent: &'a Consent<'_>,
    download: &'a VerifiedDownload<'_>,
) -> Result<PreparedBackup<'a>, String> {
    consent.ensure_current()?;
    if !std::ptr::eq(consent.release(), download.release()) {
        return Err("Update consent does not match downloaded release".into());
    }
    consent.claim_preparation()?;
    let prepared = prepare(consent.workspace(), consent.generation())?;
    consent.ensure_current()?;
    Ok(prepared)
}
fn prepare(workspace: &Workspace, generation: u64) -> Result<PreparedBackup<'_>, String> {
    let backend = workspace
        .backend
        .try_write()
        .map_err(|_| "Billing is busy. Try again later.")?;
    if workspace.generation() != generation {
        return Err("Workspace changed. Check again.".into());
    }
    let path = backend.update_preview_database_path();
    if path == Path::new(":memory:") {
        return Err("A saved workspace is required".into());
    }
    let database = fs::canonicalize(path).map_err(|_| "Cannot locate database")?;
    if !database.is_file() {
        return Err("A saved workspace is required".into());
    }
    let parent = database.parent().ok_or("Workspace folder unavailable")?;
    let lock =
        BackupLock::acquire(parent, "update-preview")?.ok_or("A backup is already running")?;
    if backend.update_preview_has_draft()? {
        return Err("Finish the saved invoice draft before updating".into());
    }
    let id = Uuid::new_v4();
    let snapshot = backend.create_backup(
        parent
            .join(format!("XL-Billing-Update-{id}"))
            .to_str()
            .ok_or("Invalid backup path")?
            .into(),
    )?;
    if snapshot.manifest.schema_version != 11 {
        return Err("Unsupported backup schema".into());
    }
    let recovery = backend.restore_backup(
        snapshot.directory.clone(),
        parent
            .join(format!("XL-Billing-Update-Recovery-{id}"))
            .to_str()
            .ok_or("Invalid recovery path")?
            .into(),
        RESTORE_CONFIRMATION.into(),
    )?;
    let prepared = PreparedBackup {
        backend,
        _lock: lock,
        snapshot,
        recovery,
    };
    prepared.revalidate()?;
    Ok(prepared)
}
#[cfg(test)]
mod tests {
    use super::*;
    use crate::update_preflight::offer_session::{tests::offer, OfferSession};
    use std::sync::Arc;
    fn workspace(dir: &Path) -> Arc<Workspace> {
        Arc::new(Workspace::new(
            Backend::open(dir.join("fixture.sqlite3")).unwrap(),
            dir.to_path_buf(),
        ))
    }
    #[test]
    fn busy_workspace_or_backup_refuses_preview() {
        let d = tempfile::tempdir().unwrap();
        let w = workspace(d.path());
        w.with_backend(|_| {
            assert!(prepare(&w, 0).is_err());
            Ok(())
        })
        .unwrap();
        let lock = BackupLock::acquire(d.path(), "fixture").unwrap().unwrap();
        assert!(prepare(&w, 0).is_err());
        drop(lock);
        assert!(prepare(&w, 1).is_err());
    }
    #[test]
    fn verified_copy_holds_workspace_and_refuses_tampering() {
        let d = tempfile::tempdir().unwrap();
        let w = workspace(d.path());
        let s = OfferSession::new(w.clone());
        let o = offer(&s);
        let c = s.consume(&o.id).unwrap();
        let bytes = include_bytes!("../../tests/fixtures/update_preflight/package.txt").to_vec();
        let downloaded =
            crate::update_preflight::download::verify_bytes(c.release(), bytes).unwrap();
        let prepared = prepare_backup(&c, &downloaded).unwrap();
        assert_eq!(prepared.snapshot().manifest, prepared.recovery().manifest);
        assert_ne!(prepared.snapshot().directory, prepared.recovery().directory);
        assert!(w.backend.try_read().is_err());
        assert!(BackupLock::acquire(d.path(), "fixture").unwrap().is_none());
        fs::write(
            Path::new(&prepared.recovery().directory)
                .join(crate::application::backups::DATABASE_FILE),
            b"invalid",
        )
        .unwrap();
        assert!(prepared.revalidate().is_err());
        drop(prepared);
        w.with_backend(|_| Ok(())).unwrap();
        assert!(d.path().join("fixture.sqlite3").is_file());
    }
    #[test]
    fn saved_working_draft_is_preserved_and_blocks_backup() {
        use crate::{BusinessInput, DiscountInput, InvoiceInput};
        let d = tempfile::tempdir().unwrap();
        let w = workspace(d.path());
        w.with_backend(|db| {
            db.save_business(BusinessInput {
                name: "Synthetic draft fixture".into(),
                address: "".into(),
                phone: "".into(),
            })?;
            db.save_draft(InvoiceInput {
                idempotency_key: "synthetic-update-draft".into(),
                party_id: "".into(),
                invoice_date: "2026-12-02".into(),
                due_date: None,
                notes: "Keep this draft".into(),
                lines: vec![],
                discount: DiscountInput {
                    kind: "AMOUNT".into(),
                    value: "0".into(),
                },
                received_paise: "0".into(),
                payment_method: "Cash".into(),
                editor_state: None,
            })?;
            Ok(())
        })
        .unwrap();
        assert!(prepare(&w, 0).err().unwrap().contains("draft"));
        w.with_backend(|db| {
            assert!(db.update_preview_has_draft()?);
            Ok(())
        })
        .unwrap();
        assert!(!fs::read_dir(d.path()).unwrap().any(|entry| entry
            .unwrap()
            .file_name()
            .to_string_lossy()
            .starts_with("XL-Billing-Update-")));
    }

    #[test]
    fn different_verified_release_cannot_reuse_consent() {
        let d = tempfile::tempdir().unwrap();
        let w = workspace(d.path());
        let s = OfferSession::new(w);
        let o = offer(&s);
        let c = s.consume(&o.id).unwrap();
        let other = crate::update_preflight::offer_session::tests::release();
        let bytes = include_bytes!("../../tests/fixtures/update_preflight/package.txt").to_vec();
        let downloaded = crate::update_preflight::download::verify_bytes(&other, bytes).unwrap();
        assert!(prepare_backup(&c, &downloaded).is_err());
    }
}

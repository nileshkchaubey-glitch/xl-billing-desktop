//! Synthetic Windows Settings preview only. No production server or installer.
use super::{
    download::verify_bytes,
    offer_session::{DisplayOffer, OfferSession},
    UpdatePreflight, UpdaterOffer,
};
use crate::{
    pdf_export::PdfExportState,
    workspace::{update_preview::prepare_backup, Workspace},
};
use semver::Version;
use std::sync::Arc;

pub(crate) struct OfferPreview {
    synthetic: bool,
    workspace: Arc<Workspace>,
    session: OfferSession,
}
impl OfferPreview {
    pub(crate) fn new(synthetic: bool, workspace: Arc<Workspace>) -> Self {
        Self {
            synthetic,
            session: OfferSession::new(workspace.clone()),
            workspace,
        }
    }
    fn require_original_synthetic(&self) -> Result<(), String> {
        if !self.synthetic || self.workspace.generation() != 0 {
            return Err("Update preview requires the original synthetic workspace.".into());
        }
        self.workspace.with_backend(|backend| {
            if !backend.has_process_ownership() {
                return Err("Update preview requires native workspace ownership.".into());
            }
            Ok(())
        })
    }
    pub(crate) fn check(&self) -> Result<DisplayOffer, String> {
        self.require_original_synthetic()?;
        let check = self.session.begin_check()?;
        let trust = UpdatePreflight::new(
            "https://updates.example.test",
            "spare-pc",
            include_str!("../../tests/fixtures/update_preflight/public.key"),
        )
        .map_err(|e| e.to_string())?;
        let installed =
            Version::parse(env!("CARGO_PKG_VERSION")).map_err(|_| "Invalid installed version")?;
        let release = trust
            .verify_release(
                &installed,
                11,
                include_bytes!("../../tests/fixtures/update_preflight/release.json"),
                include_str!("../../tests/fixtures/update_preflight/release.json.sig"),
                UpdaterOffer {
                    version: "0.1.14",
                    url: "https://updates.example.test/releases/0.1.14/XL-Billing-setup.exe",
                    signature: include_str!(
                        "../../tests/fixtures/update_preflight/package.txt.sig"
                    ),
                },
            )
            .map_err(|e| e.to_string())?;
        self.require_original_synthetic()?;
        self.session.publish(check, release)
    }
    pub(crate) fn confirm(&self, id: &str, pdf: &PdfExportState) -> Result<(), String> {
        self.require_original_synthetic()?;
        let consent = self.session.consume(id)?;
        if consent.generation() != 0 {
            return Err("Workspace changed; preview refused.".into());
        }
        let _jobs = self.workspace.update_jobs.reserve()?;
        let _pdf = pdf
            .reserve_update_preview()
            .ok_or("Finish PDF export before checking again.")?;
        consent.claim_download()?;
        let verified = verify_bytes(
            consent.release(),
            include_bytes!("../../tests/fixtures/update_preflight/package.txt").to_vec(),
        )
        .map_err(|e| e.to_string())?;
        let prepared = prepare_backup(&consent, &verified)?;
        prepared.revalidate()?;
        crate::workspace::recovery_reconciliation::reconcile_verified_copies(
            std::path::Path::new(&prepared.snapshot().directory),
            &prepared.snapshot().manifest,
            std::path::Path::new(&prepared.recovery().directory),
        )?;
        consent.ensure_current()?;
        Ok(())
    }
    pub(crate) fn dismiss(&self, id: &str) -> Result<(), String> {
        self.require_original_synthetic()?;
        self.session.dismiss(id)
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::Backend;
    fn fixture() -> (tempfile::TempDir, Arc<Workspace>, PdfExportState) {
        let d = tempfile::tempdir().unwrap();
        let w = Arc::new(Workspace::new(
            Backend::open_owned(d.path().join("fixture.sqlite3")).unwrap(),
            d.path().to_path_buf(),
        ));
        w.update_jobs.set_print_tracking(true);
        (d, w, PdfExportState::default())
    }
    #[test]
    fn refuses_non_synthetic_and_later_never_prepares() {
        let (d, w, pdf) = fixture();
        let denied = OfferPreview::new(false, w.clone());
        assert!(denied.check().is_err());
        assert!(denied.confirm("x", &pdf).is_err());
        assert!(denied.dismiss("x").is_err());
        let preview = OfferPreview::new(true, w);
        let offer = preview.check().unwrap();
        preview.dismiss(&offer.id).unwrap();
        assert!(preview.confirm(&offer.id, &pdf).is_err());
        assert!(!std::fs::read_dir(d.path()).unwrap().any(|e| e
            .unwrap()
            .file_name()
            .to_string_lossy()
            .starts_with("XL-Billing-Update-")));
    }
    #[test]
    fn pdf_reservation_blocks_and_consumes_offer_then_fresh_preview_works() {
        let (_d, w, pdf) = fixture();
        let preview = OfferPreview::new(true, w);
        let offer = preview.check().unwrap();
        let held = pdf.reserve_update_preview().unwrap();
        assert!(preview
            .confirm(&offer.id, &pdf)
            .unwrap_err()
            .contains("PDF"));
        drop(held);
        assert!(preview.confirm(&offer.id, &pdf).is_err());
        let offer = preview.check().unwrap();
        preview.confirm(&offer.id, &pdf).unwrap();
        assert!(preview.confirm(&offer.id, &pdf).is_err());
        assert!(pdf.reserve_update_preview().is_some());
    }
    #[test]
    fn pending_native_jobs_block_preview_and_release_after_refusal() {
        let (d, w, pdf) = fixture();
        let preview = OfferPreview::new(true, w.clone());
        let offer = preview.check().unwrap();
        let job = w.update_jobs.enter().unwrap();
        assert!(preview
            .confirm(&offer.id, &pdf)
            .unwrap_err()
            .contains("jobs"));
        assert!(!std::fs::read_dir(d.path()).unwrap().any(|e| e
            .unwrap()
            .file_name()
            .to_string_lossy()
            .starts_with("XL-Billing-Update-")));
        drop(job);
        assert!(preview.confirm(&offer.id, &pdf).is_err());
        let next = preview.check().unwrap();
        preview.confirm(&next.id, &pdf).unwrap();
        assert!(w.update_jobs.enter().is_ok());
    }

    #[test]
    fn renderer_work_blocks_before_backup_and_only_a_fresh_offer_can_retry() {
        use crate::workspace::update_jobs::Activity;
        let (d, w, pdf) = fixture();
        let preview = OfferPreview::new(true, w.clone());
        for (kind, message) in [
            (Activity::Editor, "invoice editor"),
            (Activity::InvoiceWork, "invoice or draft"),
            (Activity::Print, "printing or exporting"),
        ] {
            let first = w.update_jobs.begin_activity(kind).unwrap();
            let second = w.update_jobs.begin_activity(kind).unwrap();
            w.update_jobs.end_activity(first).unwrap();
            let offer = preview.check().unwrap();
            assert!(preview
                .confirm(&offer.id, &pdf)
                .unwrap_err()
                .contains(message));
            assert!(!std::fs::read_dir(d.path()).unwrap().any(|entry| entry
                .unwrap()
                .file_name()
                .to_string_lossy()
                .starts_with("XL-Billing-Update-")));
            w.update_jobs.end_activity(second).unwrap();
            assert!(preview.confirm(&offer.id, &pdf).is_err());
        }
        let offer = preview.check().unwrap();
        preview.confirm(&offer.id, &pdf).unwrap();
        assert!(w.update_jobs.begin_activity(Activity::Print).is_ok());
    }

    #[test]
    fn switched_workspace_is_refused_even_if_original_was_synthetic() {
        let (d, w, pdf) = fixture();
        let preview = OfferPreview::new(true, w.clone());
        let offer = preview.check().unwrap();
        let source = tempfile::tempdir().unwrap();
        let result = w
            .with_backend(|db| db.create_backup_in(source.path().to_string_lossy().into_owned()))
            .unwrap();
        let restored = w
            .with_backend(|db| {
                db.restore_backup_copy(
                    result.directory.clone(),
                    result.manifest.database_sha256.clone(),
                    true,
                )
            })
            .unwrap();
        use crate::workspace::process_ownership::ProcessLease;
        let directory = std::path::Path::new(&restored.directory);
        let database = directory.join(crate::application::backups::DATABASE_FILE);
        let destination_lease = ProcessLease::acquire(&database).unwrap();
        assert!(w.open_restored_copy(directory).is_err());
        assert_eq!(w.generation(), 0);
        assert!(ProcessLease::acquire(&d.path().join("fixture.sqlite3")).is_err());
        drop(destination_lease);
        w.open_restored_copy(directory).unwrap();
        assert_eq!(w.generation(), 1);
        assert!(ProcessLease::acquire(&database).is_err());
        assert!(ProcessLease::acquire(&d.path().join("fixture.sqlite3")).is_ok());
        assert!(preview.check().is_err());
        assert!(preview.confirm(&offer.id, &pdf).is_err());
    }
}

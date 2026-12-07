//! In-memory native consent bound to a workspace and an exact signed offer.
use super::VerifiedRelease;
use crate::workspace::Workspace;
use serde::Serialize;
use std::{
    sync::{
        atomic::{AtomicBool, Ordering},
        Arc, Mutex, MutexGuard,
    },
    time::{Duration, Instant},
};
use uuid::Uuid;

const LIFETIME: Duration = Duration::from_secs(300);
const REFRESH: &str = "Check for updates again to get a current offer.";

#[derive(Debug, Serialize)]
pub struct DisplayOffer {
    pub id: String,
    pub version: String,
}
struct Pending {
    id: Uuid,
    generation: u64,
    release: VerifiedRelease,
    expires: Instant,
}
#[derive(Default)]
struct State {
    checking: Option<(Uuid, u64)>,
    pending: Option<Pending>,
    active: bool,
}
pub struct OfferSession {
    workspace: Arc<Workspace>,
    state: Mutex<State>,
}
impl OfferSession {
    pub fn new(workspace: Arc<Workspace>) -> Self {
        Self {
            workspace,
            state: Mutex::new(State::default()),
        }
    }
    fn state(&self) -> Result<MutexGuard<'_, State>, String> {
        self.state
            .lock()
            .map_err(|_| "Update session unavailable".into())
    }
    pub fn begin_check(&self) -> Result<Uuid, String> {
        let mut state = self.state()?;
        if state.active {
            return Err("An update attempt is already active".into());
        }
        let id = Uuid::new_v4();
        state.pending = None;
        state.checking = Some((id, self.workspace.generation()));
        Ok(id)
    }
    pub fn publish(&self, id: Uuid, release: VerifiedRelease) -> Result<DisplayOffer, String> {
        let mut state = self.state()?;
        let generation = self.workspace.generation();
        if state.active || state.checking != Some((id, generation)) {
            return Err(REFRESH.into());
        }
        let display = DisplayOffer {
            id: id.to_string(),
            version: release.version().to_string(),
        };
        state.checking = None;
        state.pending = Some(Pending {
            id,
            generation,
            release,
            expires: Instant::now() + LIFETIME,
        });
        Ok(display)
    }
    fn take(state: &mut State, id: &str, generation: u64) -> Result<Pending, String> {
        if state.active
            || state
                .pending
                .as_ref()
                .is_none_or(|p| p.id.to_string() != id)
        {
            return Err(REFRESH.into());
        }
        state
            .pending
            .take()
            .filter(|p| p.generation == generation && Instant::now() < p.expires)
            .ok_or_else(|| REFRESH.into())
    }
    /// Update Now consumes the displayed offer exactly once.
    pub fn consume(&self, id: &str) -> Result<Consent<'_>, String> {
        let mut state = self.state()?;
        let pending = Self::take(&mut state, id, self.workspace.generation())?;
        state.active = true;
        Ok(Consent {
            session: self,
            pending,
            download_claimed: AtomicBool::new(false),
            preparation_claimed: AtomicBool::new(false),
        })
    }
    /// Later discards the offer; it never schedules work.
    pub fn dismiss(&self, id: &str) -> Result<(), String> {
        let mut state = self.state()?;
        Self::take(&mut state, id, self.workspace.generation()).map(drop)
    }
}
#[must_use]
pub struct Consent<'a> {
    session: &'a OfferSession,
    pending: Pending,
    download_claimed: AtomicBool,
    preparation_claimed: AtomicBool,
}
impl Consent<'_> {
    pub fn release(&self) -> &VerifiedRelease {
        &self.pending.release
    }
    pub fn ensure_current(&self) -> Result<(), String> {
        if self.session.workspace.generation() != self.pending.generation
            || Instant::now() >= self.pending.expires
        {
            return Err(REFRESH.into());
        }
        Ok(())
    }
    pub(crate) fn claim_download(&self) -> Result<(), String> {
        self.ensure_current()?;
        if self.download_claimed.swap(true, Ordering::AcqRel) {
            return Err(REFRESH.into());
        }
        Ok(())
    }
    pub(crate) fn claim_preparation(&self) -> Result<(), String> {
        self.ensure_current()?;
        if self.preparation_claimed.swap(true, Ordering::AcqRel) {
            return Err(REFRESH.into());
        }
        Ok(())
    }
    pub(crate) fn workspace(&self) -> &Workspace {
        &self.session.workspace
    }
    pub(crate) fn generation(&self) -> u64 {
        self.pending.generation
    }
    #[cfg(all(
        windows,
        feature = "desktop",
        feature = "test-support",
        target_arch = "x86_64"
    ))]
    pub(crate) fn id(&self) -> Uuid {
        self.pending.id
    }
}
impl Drop for Consent<'_> {
    fn drop(&mut self) {
        if let Ok(mut state) = self.session.state() {
            state.active = false;
        }
    }
}
#[cfg(test)]
pub(crate) mod tests {
    use super::*;
    use crate::{
        update_preflight::{UpdatePreflight, UpdaterOffer},
        Backend,
    };
    use semver::Version;
    pub(crate) fn release() -> VerifiedRelease {
        UpdatePreflight::new(
            "https://updates.example.test",
            "spare-pc",
            include_str!("../../tests/fixtures/update_preflight/public.key"),
        )
        .unwrap()
        .verify_release(
            &Version::new(0, 1, 13),
            11,
            include_bytes!("../../tests/fixtures/update_preflight/release.json"),
            include_str!("../../tests/fixtures/update_preflight/release.json.sig"),
            UpdaterOffer {
                version: "0.1.14",
                url: "https://updates.example.test/releases/0.1.14/XL-Billing-setup.exe",
                signature: include_str!("../../tests/fixtures/update_preflight/package.txt.sig"),
            },
        )
        .unwrap()
    }
    fn session() -> OfferSession {
        OfferSession::new(Arc::new(Workspace::new(
            Backend::open(":memory:").unwrap(),
            std::path::PathBuf::new(),
        )))
    }
    pub(crate) fn offer(s: &OfferSession) -> DisplayOffer {
        s.publish(s.begin_check().unwrap(), release()).unwrap()
    }
    #[test]
    fn exact_offer_is_consumed_once_and_blocks_parallel_attempt() {
        let s = session();
        let o = offer(&s);
        assert!(s.consume("wrong").is_err());
        let c = s.consume(&o.id).unwrap();
        assert_eq!(c.release().version(), &Version::new(0, 1, 14));
        assert!(s.begin_check().is_err());
        assert!(s.consume(&o.id).is_err());
        drop(c);
        assert!(s.consume(&o.id).is_err());
        assert!(s.begin_check().is_ok());
    }
    #[test]
    fn later_and_new_check_invalidate_previous_offer() {
        let s = session();
        let o = offer(&s);
        s.dismiss(&o.id).unwrap();
        assert!(s.consume(&o.id).is_err());
        let old = s.begin_check().unwrap();
        let new = s.begin_check().unwrap();
        assert!(s.publish(old, release()).is_err());
        let o = s.publish(new, release()).unwrap();
        s.begin_check().unwrap();
        assert!(s.consume(&o.id).is_err());
    }
    #[test]
    fn expired_or_wrong_generation_is_refused() {
        let s = session();
        let o = offer(&s);
        s.state().unwrap().pending.as_mut().unwrap().expires = Instant::now();
        assert!(s.consume(&o.id).is_err());
        let o = offer(&s);
        s.state().unwrap().pending.as_mut().unwrap().generation = 1;
        assert!(s.consume(&o.id).is_err());
        let o = offer(&s);
        let mut c = s.consume(&o.id).unwrap();
        c.pending.expires = Instant::now();
        assert!(c.ensure_current().is_err());
    }
    #[test]
    fn each_attempt_claim_is_single_use() {
        let s = session();
        let o = offer(&s);
        let c = s.consume(&o.id).unwrap();
        assert!(c.claim_download().is_ok());
        assert!(c.claim_download().is_err());
        assert!(c.claim_preparation().is_ok());
        assert!(c.claim_preparation().is_err());
    }

    #[test]
    fn concurrent_confirmations_cannot_both_succeed() {
        let s = session();
        let o = offer(&s);
        std::thread::scope(|scope| {
            let a = scope.spawn(|| s.consume(&o.id).is_ok());
            let b = scope.spawn(|| s.consume(&o.id).is_ok());
            assert_ne!(a.join().unwrap(), b.join().unwrap());
        });
    }
}

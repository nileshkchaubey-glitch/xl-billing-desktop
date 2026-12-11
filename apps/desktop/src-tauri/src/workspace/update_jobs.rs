//! Opt-in native job gate. No queued job may enter a reserved preview.
use std::{
    collections::HashMap,
    sync::{Arc, Mutex},
};

#[derive(Clone, Copy, PartialEq, serde::Deserialize)]
#[serde(rename_all = "camelCase")]
pub(crate) enum Activity {
    Editor,
    InvoiceWork,
    Print,
}

#[derive(Default)]
struct State {
    jobs: usize,
    print_jobs: usize,
    reserved: bool,
    print_tracking: bool,
    activities: HashMap<uuid::Uuid, Activity>,
}

#[derive(Clone, Default)]
pub(crate) struct JobGate(Arc<Mutex<State>>);

#[must_use]
pub(crate) struct JobLease {
    state: Arc<Mutex<State>>,
    kind: LeaseKind,
}

enum LeaseKind {
    Job,
    Print,
    Reservation,
    #[cfg(target_arch = "x86_64")]
    SealedReservation,
}

impl JobGate {
    pub(crate) fn set_print_tracking(&self, ready: bool) {
        if let Ok(mut state) = self.0.lock() {
            state.print_tracking = ready;
        }
    }

    pub(crate) fn begin_activity(&self, activity: Activity) -> Result<uuid::Uuid, String> {
        let mut state = self.0.lock().map_err(|_| "Native job state unavailable")?;
        if state.reserved {
            return Err("Wait for the update preview to finish.".into());
        }
        let id = uuid::Uuid::new_v4();
        state.activities.insert(id, activity);
        Ok(id)
    }

    pub(crate) fn end_activity(&self, id: uuid::Uuid) -> Result<(), String> {
        let mut state = self.0.lock().map_err(|_| "Native job state unavailable")?;
        state.activities.remove(&id);
        Ok(())
    }

    pub(crate) fn enter(&self) -> Result<JobLease, String> {
        self.enter_job(LeaseKind::Job)
    }

    pub(crate) fn enter_print(&self) -> Result<JobLease, String> {
        self.enter_job(LeaseKind::Print)
    }

    fn enter_job(&self, kind: LeaseKind) -> Result<JobLease, String> {
        let mut state = self.0.lock().map_err(|_| "Native job state unavailable")?;
        if state.reserved {
            return Err("Wait for the update preview to finish.".into());
        }
        let count = if matches!(kind, LeaseKind::Print) {
            &mut state.print_jobs
        } else {
            &mut state.jobs
        };
        *count = count.checked_add(1).ok_or("Native job limit reached")?;
        Ok(JobLease {
            state: self.0.clone(),
            kind,
        })
    }

    pub(crate) fn reserve(&self) -> Result<JobLease, String> {
        let mut state = self.0.lock().map_err(|_| "Native job state unavailable")?;
        if !state.print_tracking {
            return Err("Print tracking is unavailable. Reopen XL Billing to retry.".into());
        }
        for (kind, message) in [
            (
                Activity::Editor,
                "Finish and close the invoice editor first.",
            ),
            (
                Activity::InvoiceWork,
                "Wait for the invoice or draft to finish.",
            ),
            (
                Activity::Print,
                "Finish printing or exporting and close the preview.",
            ),
        ] {
            if state.activities.values().any(|active| *active == kind) {
                return Err(message.into());
            }
        }
        if state.print_jobs != 0 {
            return Err("Wait for printing or export to finish.".into());
        }
        if state.reserved || state.jobs != 0 {
            return Err(
                "Finish pending native billing or backup jobs before checking again.".into(),
            );
        }
        state.reserved = true;
        Ok(JobLease {
            state: self.0.clone(),
            kind: LeaseKind::Reservation,
        })
    }
}

impl Drop for JobLease {
    fn drop(&mut self) {
        if let Ok(mut state) = self.state.lock() {
            match self.kind {
                LeaseKind::Job => state.jobs -= 1,
                LeaseKind::Print => state.print_jobs -= 1,
                LeaseKind::Reservation => state.reserved = false,
                #[cfg(target_arch = "x86_64")]
                LeaseKind::SealedReservation => {}
            }
        }
    }
}

#[cfg(target_arch = "x86_64")]
impl JobLease {
    pub(super) fn retain_reservation(&mut self) {
        debug_assert!(matches!(self.kind, LeaseKind::Reservation));
        self.kind = LeaseKind::SealedReservation;
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn update_jobs_reservation_refuses_queued_and_running_work() {
        let gate = JobGate::default();
        assert!(gate.reserve().err().unwrap().contains("Print tracking"));
        gate.set_print_tracking(true);
        let queued = gate.enter().unwrap();
        let running = gate.enter().unwrap();
        assert!(gate.reserve().is_err());
        drop(queued);
        assert!(gate.reserve().is_err());
        drop(running);
        let reservation = gate.reserve().unwrap();
        assert!(gate.enter().is_err());
        assert!(gate.reserve().is_err());
        drop(reservation);
        assert!(gate.enter().is_ok());
    }

    #[test]
    fn update_jobs_owned_lease_survives_caller_and_releases_on_worker_exit() {
        let gate = JobGate::default();
        gate.set_print_tracking(true);
        let lease = gate.enter().unwrap();
        let (started, signal) = std::sync::mpsc::channel();
        let (finish, release) = std::sync::mpsc::channel();
        let worker = std::thread::spawn(move || {
            let _lease = lease;
            started.send(()).unwrap();
            release.recv().unwrap();
        });
        signal.recv().unwrap();
        assert!(gate.reserve().is_err());
        finish.send(()).unwrap();
        worker.join().unwrap();
        assert!(gate.reserve().is_ok());
    }

    #[test]
    fn preparation_and_renderer_admission_are_mutually_exclusive() {
        let gate = JobGate::default();
        gate.set_print_tracking(true);
        let reservation = gate.reserve().unwrap();
        let worker = gate.clone();
        std::thread::spawn(move || {
            for activity in [Activity::Editor, Activity::InvoiceWork, Activity::Print] {
                assert!(worker.begin_activity(activity).is_err());
            }
            assert!(worker.enter().is_err());
            assert!(worker.enter_print().is_err());
        })
        .join()
        .unwrap();
        drop(reservation);
        let id = gate.begin_activity(Activity::Editor).unwrap();
        assert!(gate.reserve().is_err());
        gate.end_activity(id).unwrap();
        let print = gate.enter_print().unwrap();
        assert!(gate.reserve().err().unwrap().contains("printing"));
        drop(print);
        assert!(gate.reserve().is_ok());
    }
}

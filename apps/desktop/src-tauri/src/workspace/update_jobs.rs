//! Opt-in native job gate. No queued job may enter a reserved preview.
use std::sync::{Arc, Mutex};

#[derive(Default)]
struct State {
    jobs: usize,
    reserved: bool,
}

#[derive(Default)]
pub(crate) struct JobGate(Arc<Mutex<State>>);

#[must_use]
pub(crate) struct JobLease {
    state: Arc<Mutex<State>>,
    exclusive: bool,
}

impl JobGate {
    pub(crate) fn enter(&self) -> Result<JobLease, String> {
        let mut state = self.0.lock().map_err(|_| "Native job state unavailable")?;
        if state.reserved {
            return Err("Update preview is busy. Retry after it finishes.".into());
        }
        state.jobs = state
            .jobs
            .checked_add(1)
            .ok_or("Native job limit reached")?;
        Ok(JobLease {
            state: self.0.clone(),
            exclusive: false,
        })
    }

    pub(crate) fn reserve(&self) -> Result<JobLease, String> {
        let mut state = self.0.lock().map_err(|_| "Native job state unavailable")?;
        if state.reserved || state.jobs != 0 {
            return Err(
                "Finish pending native billing or backup jobs before checking again.".into(),
            );
        }
        state.reserved = true;
        Ok(JobLease {
            state: self.0.clone(),
            exclusive: true,
        })
    }
}

impl Drop for JobLease {
    fn drop(&mut self) {
        if let Ok(mut state) = self.state.lock() {
            if self.exclusive {
                state.reserved = false;
            } else {
                state.jobs -= 1;
            }
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn update_jobs_reservation_refuses_queued_and_running_work() {
        let gate = JobGate::default();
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
}

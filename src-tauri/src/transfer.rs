use crate::messages::Message;
use crate::vault_state::Backend;
use serde::Serialize;
use std::sync::{
    atomic::{AtomicBool, AtomicU8, Ordering},
    Arc,
};
use std::time::{Duration, Instant};
use tauri::ipc::Channel;
use uuid::Uuid;

const RUNNING: u8 = 0;
const CANCELLED: u8 = 1;
const COMMITTING: u8 = 2;

pub(crate) struct Control {
    id: Uuid,
    connected: AtomicBool,
    state: AtomicU8,
}

impl Control {
    pub(crate) fn disconnect(&self) {
        self.connected.store(false, Ordering::Release);
    }

    fn cancel(&self, id: Uuid) -> bool {
        self.id == id
            && self.connected.load(Ordering::Acquire)
            && self
                .state
                .compare_exchange(RUNNING, CANCELLED, Ordering::AcqRel, Ordering::Acquire)
                .is_ok()
    }
}

#[tauri::command]
pub(crate) fn cancel_transfer(
    id: Uuid,
    state: tauri::State<'_, Arc<std::sync::Mutex<Backend>>>,
) -> Result<bool, Message> {
    let app = state.lock().map_err(|_| Message::VaultUnavailable)?;
    Ok(app
        .active_transfer
        .upgrade()
        .is_some_and(|job| job.cancel(id)))
}

#[derive(Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct TransferProgress {
    cancel_id: Option<Uuid>,
    phase: &'static str,
    name: Option<String>,
    completed: u64,
    total: Option<u64>,
}

pub(super) struct Progress {
    channel: Option<Channel<TransferProgress>>,
    value: TransferProgress,
    last: Option<Instant>,
    interval: Duration,
    control: Arc<Control>,
}

impl Progress {
    pub(super) fn new(channel: Option<Channel<TransferProgress>>) -> Self {
        Self {
            channel,
            value: TransferProgress {
                cancel_id: None,
                phase: "",
                name: None,
                completed: 0,
                total: None,
            },
            last: None,
            interval: Duration::from_millis(120),
            control: Arc::new(Control {
                id: Uuid::new_v4(),
                connected: AtomicBool::new(true),
                state: AtomicU8::new(RUNNING),
            }),
        }
    }

    pub(super) fn stage(&mut self, phase: &'static str, name: Option<&str>, total: Option<u64>) {
        let finishing = matches!(
            phase,
            "finishingBackup" | "finishingImport" | "finishingRestore" | "trashingOriginals"
        );
        self.value = TransferProgress {
            cancel_id: matches!(
                phase,
                "preparingImport"
                    | "encrypting"
                    | "verifyingImport"
                    | "preparingRestore"
                    | "restoringFile"
            )
            .then_some(self.control.id),
            phase,
            name: name.map(str::to_owned),
            completed: 0,
            total,
        };
        self.publish(finishing);
    }

    pub(super) fn checkpoint(&self) -> Result<(), Message> {
        if self.control.state.load(Ordering::Acquire) == CANCELLED {
            return Err(Message::TransferCancelled);
        }
        Ok(())
    }

    // Cancellation and publication must be mutually exclusive even if the UI
    // still shows progress from before the final chunk.
    pub(super) fn begin_commit(&mut self, phase: &'static str) -> Result<(), Message> {
        self.control
            .state
            .compare_exchange(RUNNING, COMMITTING, Ordering::AcqRel, Ordering::Acquire)
            .map_err(|_| Message::TransferCancelled)?;
        self.stage(phase, None, None);
        Ok(())
    }

    pub(super) fn advance(&mut self, bytes: u64) -> Result<(), Message> {
        self.value.completed = self.value.completed.saturating_add(bytes);
        self.publish(false);
        self.checkpoint()
    }

    #[cfg(test)]
    pub(super) fn cancel_during(phase: &'static str) -> Self {
        let mut progress = Self::new(None);
        progress.interval = Duration::ZERO;
        let control = progress.control.clone();
        progress.channel = Some(Channel::new(move |body| {
            let tauri::ipc::InvokeResponseBody::Json(json) = body else {
                panic!()
            };
            let value: serde_json::Value = serde_json::from_str(&json).unwrap();
            if value["phase"] == phase && value["completed"].as_u64().unwrap() > 0 {
                assert!(control.cancel(serde_json::from_value(value["cancelId"].clone()).unwrap()));
            }
            Ok(())
        }));
        progress
    }

    fn publish(&mut self, force: bool) {
        if !self.control.connected.load(Ordering::Acquire) {
            return;
        }
        let Some(channel) = &self.channel else { return };
        let now = Instant::now();
        if !force
            && self
                .last
                .is_some_and(|last| now.duration_since(last) < self.interval)
        {
            return;
        }
        self.last = Some(now);
        let _ = channel.send(self.value.clone());
    }
}

// A confirmed operation may finish after focus lock. Only the worker retains a
// zeroizing key. The weak reservation expires on every exit path, including panic.
pub(super) struct Job {
    pub repository: std::path::PathBuf,
    pub key: zeroize::Zeroizing<[u8; 32]>,
    pub progress: Progress,
}

impl Backend {
    pub(crate) fn ensure_idle(&self) -> Result<(), Message> {
        if self.active_transfer.strong_count() != 0 {
            return Err(if self.key.is_some() {
                Message::OperationBusy
            } else {
                Message::TransferLocked
            });
        }
        Ok(())
    }
}

impl Job {
    pub(super) fn begin(
        app: &mut Backend,
        channel: Option<Channel<TransferProgress>>,
    ) -> Result<Self, Message> {
        app.ensure_idle()?;
        let key = app.key.clone().ok_or(Message::VaultNotUnlocked)?;
        let progress = Progress::new(channel);
        app.active_transfer = Arc::downgrade(&progress.control);
        Ok(Self {
            repository: app.repository.clone(),
            key,
            progress,
        })
    }

    // The caller still holds the backend mutex while applying the result.
    // A revoked session must never receive an index, paths, or raw errors.
    pub(super) fn finish<T>(
        self,
        app: &mut Backend,
        result: Result<T, Message>,
        success: Message,
        notify: impl FnOnce(&Message),
    ) -> Result<T, Message> {
        if !self.progress.control.connected.load(Ordering::Acquire) {
            let status = match result {
                Ok(_) => success,
                Err(Message::TransferCancelled) => Message::TransferCancelled,
                Err(_) => Message::BackgroundTransferFailed,
            };
            app.status = Some(status.clone());
            notify(&status);
            return Err(Message::VaultLocked);
        }
        result
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn cancellation_is_bound_to_one_connected_job_and_excludes_publication() {
        let mut progress = Progress::new(None);
        let id = progress.control.id;
        assert!(progress.control.cancel(id));
        assert!(!progress.control.cancel(id));
        progress.control.disconnect();
        assert_eq!(
            progress.begin_commit("finishingImport"),
            Err(Message::TransferCancelled)
        );

        let mut next = Progress::new(None);
        assert!(!next.control.cancel(id));
        next.begin_commit("finishingRestore").unwrap();
        assert!(next.value.cancel_id.is_none());
        assert!(!next.control.cancel(next.control.id));
        assert_eq!(next.checkpoint(), Ok(()));

        let locked = Progress::new(None);
        locked.control.disconnect();
        assert!(!locked.control.cancel(locked.control.id));
        assert_eq!(locked.checkpoint(), Ok(()));
    }
}

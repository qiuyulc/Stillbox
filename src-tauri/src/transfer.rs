use crate::messages::Message;
use crate::vault_state::Backend;
use serde::Serialize;
use std::sync::{
    atomic::{AtomicBool, Ordering},
    Arc,
};
use std::time::{Duration, Instant};
use tauri::ipc::Channel;

#[derive(Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct TransferProgress {
    phase: &'static str,
    name: Option<String>,
    completed: u64,
    total: Option<u64>,
}

pub(super) struct Progress {
    channel: Option<Channel<TransferProgress>>,
    value: TransferProgress,
    last: Option<Instant>,
    connected: Arc<AtomicBool>,
}

impl Progress {
    pub(super) fn new(channel: Option<Channel<TransferProgress>>) -> Self {
        Self {
            channel,
            value: TransferProgress {
                phase: "",
                name: None,
                completed: 0,
                total: None,
            },
            last: None,
            connected: Arc::new(AtomicBool::new(true)),
        }
    }

    pub(super) fn stage(&mut self, phase: &'static str, name: Option<&str>, total: Option<u64>) {
        let finishing = matches!(
            phase,
            "finishingBackup" | "finishingImport" | "finishingRestore" | "trashingOriginals"
        );
        self.value = TransferProgress {
            phase,
            name: name.map(str::to_owned),
            completed: 0,
            total,
        };
        self.publish(finishing);
    }

    pub(super) fn advance(&mut self, bytes: u64) {
        self.value.completed = self.value.completed.saturating_add(bytes);
        self.publish(false);
    }

    fn publish(&mut self, force: bool) {
        if !self.connected.load(Ordering::Acquire) {
            return;
        }
        let Some(channel) = &self.channel else { return };
        let now = Instant::now();
        if !force
            && self
                .last
                .is_some_and(|last| now.duration_since(last) < Duration::from_millis(120))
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
        app.active_transfer = Arc::downgrade(&progress.connected);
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
        if !self.progress.connected.load(Ordering::Acquire) {
            let status = if result.is_ok() {
                success
            } else {
                Message::BackgroundTransferFailed
            };
            app.status = Some(status.clone());
            notify(&status);
            return Err(Message::VaultLocked);
        }
        result
    }
}

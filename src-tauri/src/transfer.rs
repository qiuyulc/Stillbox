use serde::Serialize;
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
}

impl Progress {
    pub(super) fn new(channel: Option<Channel<TransferProgress>>) -> Self {
        Self { channel, value: TransferProgress { phase: "", name: None, completed: 0, total: None }, last: None }
    }

    pub(super) fn stage(&mut self, phase: &'static str, name: Option<&str>, total: Option<u64>) {
        let finishing = matches!(phase, "finishingBackup" | "finishingImport" | "finishingRestore" | "trashingOriginals");
        self.value = TransferProgress { phase, name: name.map(str::to_owned), completed: 0, total };
        self.publish(finishing);
    }

    pub(super) fn advance(&mut self, bytes: u64) {
        self.value.completed = self.value.completed.saturating_add(bytes);
        self.publish(false);
    }

    fn publish(&mut self, force: bool) {
        let Some(channel) = &self.channel else { return };
        let now = Instant::now();
        if !force && self.last.is_some_and(|last| now.duration_since(last) < Duration::from_millis(120)) {
            return;
        }
        self.last = Some(now);
        let _ = channel.send(self.value.clone());
    }
}

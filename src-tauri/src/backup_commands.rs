use crate::messages::Message;
use crate::{transfer, vault_backup, vault_state::Backend};
use std::{
    path::PathBuf,
    sync::{Arc, Mutex},
};
use tauri::{Emitter, Manager};

#[tauri::command]
pub(crate) async fn backup_vault(
    parent: PathBuf,
    expected_repository: PathBuf,
    on_progress: tauri::ipc::Channel<transfer::TransferProgress>,
    handle: tauri::AppHandle,
) -> Result<PathBuf, Message> {
    let shared = handle.state::<Arc<Mutex<Backend>>>().inner().clone();
    tauri::async_runtime::spawn_blocking(move || {
        let mut app = shared.lock().map_err(|_| Message::VaultUnavailable)?;
        if app.repository != expected_repository {
            return Err(Message::BackupRepositoryChanged);
        }
        let mut job = transfer::Job::begin(&mut app, Some(on_progress))?;
        drop(app);
        let result = vault_backup::create(&job.repository, &parent, &job.key, &mut job.progress);
        let mut app = shared.lock().map_err(|_| Message::VaultUnavailable)?;
        job.finish(&mut app, result, Message::BackgroundBackupCompleted, |message| {
            let _ = handle.emit_to("main", "vault-transfer-ended", message);
        })
    })
    .await
    .map_err(|_| Message::BackupFailed)?
}

#[tauri::command]
pub(crate) async fn restore_vault_backup(
    source: PathBuf,
    parent: PathBuf,
    on_progress: tauri::ipc::Channel<transfer::TransferProgress>,
) -> Result<PathBuf, Message> {
    tauri::async_runtime::spawn_blocking(move || {
        vault_backup::restore(
            &source,
            &parent,
            &mut transfer::Progress::new(Some(on_progress)),
        )
    })
    .await
    .map_err(|_| Message::BackupRestoreFailed)?
}

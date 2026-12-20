use crate::{transfer, vault_backup, vault_state::Backend};
use std::{
    path::PathBuf,
    sync::{Arc, Mutex},
};
use tauri::State;

#[tauri::command]
pub(crate) async fn backup_vault(
    parent: PathBuf,
    expected_repository: PathBuf,
    on_progress: tauri::ipc::Channel<transfer::TransferProgress>,
    state: State<'_, Arc<Mutex<Backend>>>,
) -> Result<PathBuf, String> {
    let shared = state.inner().clone();
    tauri::async_runtime::spawn_blocking(move || {
        let app = shared.lock().map_err(|_| "保险箱状态不可用".to_string())?;
        if app.repository != expected_repository {
            return Err("当前仓库已切换，请重新选择备份位置".into());
        }
        let key = app
            .key
            .as_ref()
            .ok_or_else(|| "保险箱尚未解锁".to_string())?;
        vault_backup::create(
            &app.repository,
            &parent,
            key,
            &mut transfer::Progress::new(Some(on_progress)),
        )
    })
    .await
    .map_err(|_| "未能完成保险箱备份".to_string())?
}

#[tauri::command]
pub(crate) async fn restore_vault_backup(
    source: PathBuf,
    parent: PathBuf,
    on_progress: tauri::ipc::Channel<transfer::TransferProgress>,
) -> Result<PathBuf, String> {
    tauri::async_runtime::spawn_blocking(move || {
        vault_backup::restore(
            &source,
            &parent,
            &mut transfer::Progress::new(Some(on_progress)),
        )
    })
    .await
    .map_err(|_| "未能从备份创建新仓库".to_string())?
}

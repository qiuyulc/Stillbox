use crate::{
    file_operations, preview_formats,
    repositories::is_alias,
    transfer,
    vault_state::{
        belongs_to_private, collect_descendant_ids, subtree_ids, Backend, PreviewResult, UiState,
        VaultEntry, VaultIndex, PRIVATE_PARENT,
    },
    vault_storage::{load_index, lock_metadata, save_index},
};
use chrono::Local;
use std::{
    collections::HashSet,
    fs, io,
    path::{Path, PathBuf},
    sync::{Arc, Mutex},
};
use tauri::State;
use uuid::Uuid;

#[tauri::command]
pub(crate) async fn import_paths(
    paths: Vec<String>,
    parent: Option<String>,
    move_originals: Option<bool>,
    expected_repository: Option<PathBuf>,
    expected_private_view: Option<bool>,
    on_progress: tauri::ipc::Channel<transfer::TransferProgress>,
    state: State<'_, Arc<Mutex<Backend>>>,
) -> Result<UiState, String> {
    let state = state.inner().clone();
    tauri::async_runtime::spawn_blocking(move || {
        let mut app = state.lock().map_err(|_| "保险箱状态不可用".to_string())?;
        if expected_repository
            .as_ref()
            .is_some_and(|path| path != &app.repository)
        {
            return Err("当前仓库已切换，请重新选择要锁入的项目".into());
        }
        if expected_private_view.is_some_and(|view| view != app.private_view) {
            return Err("当前目录视图已切换，请重新选择要锁入的项目".into());
        }
        let parent = app.resolve_directory(parent)?;
        let key = app
            .key
            .as_ref()
            .ok_or_else(|| "保险箱尚未解锁".to_string())?;
        if paths.is_empty() {
            return Ok(app.snapshot());
        }
        let move_originals = move_originals.unwrap_or(false);
        let report = file_operations::import_copies(
            &app.repository,
            &paths,
            parent,
            key,
            move_originals,
            &mut transfer::Progress::new(Some(on_progress)),
        )
        .map_err(|e| format!("锁入失败，原件未被移动或删除：{e}"))?;
        app.index = Some(report.index);
        app.clear_messages();
        app.status = if move_originals {
            format!(
                "已锁入 {} 项，{} 项原件已移到废纸篓",
                paths.len(),
                report.moved
            )
        } else {
            format!("已锁入 {} 项，原件仍保留在原位置", paths.len())
        };
        if !report.skipped.is_empty() {
            let summary = report
                .skipped
                .iter()
                .take(3)
                .cloned()
                .collect::<Vec<_>>()
                .join("；");
            app.error = format!(
                "加密副本已保存，但有 {} 项原件未确认移入废纸篓。{summary}",
                report.skipped.len()
            );
        }
        Ok(app.snapshot())
    })
    .await
    .map_err(|_| "无法完成锁入；原件未被移动或删除".to_string())?
}

#[tauri::command]
pub(crate) fn create_folder(
    name: String,
    parent: Option<String>,
    state: State<'_, Arc<Mutex<Backend>>>,
) -> Result<UiState, String> {
    let mut app = state.lock().unwrap();
    let parent = app.resolve_directory(parent)?;
    app.clear_messages();
    let clean = name.trim();
    if clean.is_empty() {
        return Err("请输入文件夹名称".into());
    }
    let _guard = lock_metadata(&app.repository)?;
    let mut index = load_index(
        &app.repository,
        app.key
            .as_ref()
            .ok_or_else(|| "请先解锁保险箱".to_string())?,
    )?;
    if parent.as_deref().is_some_and(|id| {
        id != PRIVATE_PARENT
            && !index.entries.iter().any(|entry| {
                entry.id == id
                    && entry.is_dir
                    && belongs_to_private(&index, entry) == Some(app.private_view)
            })
    }) {
        return Err("目标文件夹不在当前目录视图".into());
    }
    if index
        .entries
        .iter()
        .any(|e| e.parent == parent && e.name == clean)
    {
        return Err("当前目录已有同名项目".into());
    }
    index.entries.push(VaultEntry {
        id: Uuid::new_v4().to_string(),
        name: clean.to_string(),
        parent,
        is_dir: true,
        size: 0,
        created_at: Local::now().to_rfc3339(),
        storage_name: None,
    });
    save_index(
        &app.repository,
        &index,
        app.key
            .as_ref()
            .ok_or_else(|| "请先解锁保险箱".to_string())?,
    )?;
    app.index = Some(index);
    app.status = "文件夹已创建".into();
    Ok(app.snapshot())
}

#[tauri::command]
pub(crate) async fn rename_entry(
    id: String,
    name: String,
    expected_name: String,
    expected_repository: PathBuf,
    expected_private_view: bool,
    state: State<'_, Arc<Mutex<Backend>>>,
) -> Result<UiState, String> {
    let state = state.inner().clone();
    tauri::async_runtime::spawn_blocking(move || {
        let mut app = state.lock().map_err(|_| "保险箱状态不可用".to_string())?;
        if app.repository != expected_repository || app.private_view != expected_private_view {
            return Err("目录视图或仓库已切换，请重新选择要重命名的项目".into());
        }
        rename_scoped_entry(&mut app, &id, &name, &expected_name, save_index)
    })
    .await
    .map_err(|_| "未能完成重命名，请重试".to_string())?
}

fn rename_scoped_entry(
    app: &mut Backend,
    id: &str,
    name: &str,
    expected_name: &str,
    commit: impl FnOnce(&Path, &VaultIndex, &[u8; 32]) -> Result<(), String>,
) -> Result<UiState, String> {
    let key = app
        .key
        .as_ref()
        .ok_or_else(|| "请先解锁保险箱".to_string())?;
    let name = name.trim();
    if name.is_empty() {
        return Err("请输入新名称".into());
    }
    if matches!(name, "." | "..")
        || name.ends_with('.')
        || name.chars().any(|ch| {
            ch.is_control() || matches!(ch, '/' | '\\' | ':' | '*' | '?' | '"' | '<' | '>' | '|')
        })
    {
        return Err("名称包含不支持的字符".into());
    }

    let _guard = lock_metadata(&app.repository)?;
    let mut index = load_index(&app.repository, key)?;
    let position = index
        .entries
        .iter()
        .position(|entry| {
            entry.id == id
                && id != PRIVATE_PARENT
                && belongs_to_private(&index, entry) == Some(app.private_view)
        })
        .ok_or_else(|| "项目不存在".to_string())?;
    let entry = &index.entries[position];
    if entry.name != expected_name {
        return Err("项目名称已变化，请重新打开重命名窗口".into());
    }
    if entry.name != name {
        if index
            .entries
            .iter()
            .any(|other| other.id != id && other.parent == entry.parent && other.name == name)
        {
            return Err("当前目录已有同名项目".into());
        }
        index.entries[position].name = name.to_owned();
        // Renaming changes the encrypted index only, not the stored payload or entry identity.
        commit(&app.repository, &index, key)?;
        app.http_tokens.retain(|_, entry_id| entry_id != id);
        app.video_chunks.remove(id);
    }
    app.index = Some(index);
    app.clear_messages();
    app.status = "已重命名".into();
    Ok(app.snapshot())
}

#[cfg(test)]
mod rename_tests;

#[tauri::command]
pub(crate) fn move_entry(
    id: String,
    target_parent: Option<String>,
    state: State<'_, Arc<Mutex<Backend>>>,
) -> Result<UiState, String> {
    let mut app = state.lock().unwrap();
    app.clear_messages();
    let key = app
        .key
        .as_ref()
        .ok_or_else(|| "请先解锁保险箱".to_string())?;
    let _guard = lock_metadata(&app.repository)?;
    let mut index = load_index(&app.repository, key)?;
    let source = index
        .entries
        .iter()
        .find(|entry| {
            entry.id == id
                && id != PRIVATE_PARENT
                && belongs_to_private(&index, entry) == Some(app.private_view)
        })
        .ok_or_else(|| "项目不存在".to_string())?
        .clone();
    let target_parent = app.resolve_directory(target_parent)?;
    if let Some(ref parent) = target_parent {
        if parent != PRIVATE_PARENT
            && !index.entries.iter().any(|entry| {
                &entry.id == parent
                    && entry.is_dir
                    && belongs_to_private(&index, entry) == Some(app.private_view)
            })
        {
            return Err("目标文件夹不在当前目录视图".into());
        }
        if collect_descendant_ids(&index, &source.id).contains(parent) {
            return Err("不能移动到自身或其子文件夹".into());
        }
    }
    if index
        .entries
        .iter()
        .any(|e| e.id != id && e.parent == target_parent && e.name == source.name)
    {
        return Err("目标文件夹已有同名项目".into());
    }
    if let Some(item) = index.entries.iter_mut().find(|e| e.id == id) {
        item.parent = target_parent;
    }
    save_index(
        &app.repository,
        &index,
        app.key
            .as_ref()
            .ok_or_else(|| "请先解锁保险箱".to_string())?,
    )?;
    app.index = Some(index);
    app.status = "项目已移动".into();
    Ok(app.snapshot())
}

#[tauri::command]
pub(crate) async fn move_entries(
    ids: Vec<String>,
    target_parent: Option<String>,
    expected_repository: PathBuf,
    expected_private_view: bool,
    expected_source_parent: Option<String>,
    state: State<'_, Arc<Mutex<Backend>>>,
) -> Result<UiState, String> {
    let state = state.inner().clone();
    tauri::async_runtime::spawn_blocking(move || {
        let mut app = state.lock().map_err(|_| "保险箱状态不可用".to_string())?;
        check_batch_context(&app, &expected_repository, expected_private_view)?;
        move_selected_entries(&mut app, &ids, expected_source_parent, target_parent, save_index)
    })
    .await
    .map_err(|_| "未能确认移动结果，请重新查看文件列表".to_string())?
}

fn check_batch_context(app: &Backend, repository: &Path, private_view: bool) -> Result<(), String> {
    if app.repository != repository || app.private_view != private_view {
        return Err("目录视图或仓库已切换，请重新选择项目".into());
    }
    Ok(())
}

fn batch_directory(
    app: &Backend,
    index: &VaultIndex,
    directory: Option<String>,
) -> Result<Option<String>, String> {
    let resolved = app.resolve_directory(directory)?;
    if let Some(ref id) = resolved {
        if id != PRIVATE_PARENT && !index.entries.iter().any(|entry| {
            entry.id == *id && entry.is_dir
                && belongs_to_private(index, entry) == Some(app.private_view)
        }) {
            return Err("文件夹已变更，请重新选择项目".into());
        }
    }
    Ok(resolved)
}

fn selected_roots<'a>(
    index: &'a VaultIndex,
    ids: &[String],
    source_parent: &Option<String>,
    private_view: bool,
) -> Result<Vec<&'a VaultEntry>, String> {
    let requested: HashSet<_> = ids.iter().map(String::as_str).collect();
    if requested.is_empty() || requested.len() != ids.len() || requested.contains(PRIVATE_PARENT) {
        return Err("请选择有效且不重复的项目".into());
    }
    let mut roots = Vec::with_capacity(requested.len());
    let mut found = HashSet::with_capacity(requested.len());
    for entry in &index.entries {
        if requested.contains(entry.id.as_str()) {
            if entry.parent != *source_parent
                || belongs_to_private(index, entry) != Some(private_view)
                || !found.insert(entry.id.as_str())
            {
                return Err("所选项目已变更或不在当前文件夹，请重新选择".into());
            }
            roots.push(entry);
        }
    }
    if roots.len() != requested.len() {
        return Err("所选项目已变更或不在当前文件夹，请重新选择".into());
    }
    Ok(roots)
}

fn selected_subtrees(index: &VaultIndex, roots: &[&VaultEntry]) -> HashSet<String> {
    let mut children = std::collections::HashMap::<&str, Vec<&str>>::new();
    for entry in &index.entries {
        if let Some(parent) = entry.parent.as_deref() {
            children.entry(parent).or_default().push(&entry.id);
        }
    }
    let mut affected = HashSet::new();
    let mut pending: Vec<&str> = roots.iter().map(|entry| entry.id.as_str()).collect();
    while let Some(id) = pending.pop() {
        if affected.insert(id.to_owned()) {
            if let Some(branch) = children.get(id) {
                pending.extend(branch);
            }
        }
    }
    affected
}

fn move_selected_entries(
    app: &mut Backend,
    ids: &[String],
    source_parent: Option<String>,
    target_parent: Option<String>,
    commit: impl FnOnce(&Path, &VaultIndex, &[u8; 32]) -> Result<(), String>,
) -> Result<UiState, String> {
    let key = app.key.as_ref().ok_or_else(|| "请先解锁保险箱".to_string())?;
    let _guard = lock_metadata(&app.repository)?;
    let mut index = load_index(&app.repository, key)?;
    let source_parent = batch_directory(app, &index, source_parent)?;
    let target_parent = batch_directory(app, &index, target_parent)?;
    let roots = selected_roots(&index, ids, &source_parent, app.private_view)?;
    if target_parent == source_parent {
        return Err("请选择其他目标文件夹".into());
    }

    let affected = selected_subtrees(&index, &roots);
    if target_parent.as_ref().is_some_and(|id| affected.contains(id)) {
        return Err("不能移动到自身或其子文件夹".into());
    }
    let mut occupied: HashSet<_> = index.entries.iter()
        .filter(|entry| entry.parent == target_parent)
        .map(|entry| entry.name.as_str())
        .collect();
    for entry in roots {
        if !occupied.insert(&entry.name) {
            return Err(format!("目标文件夹已有同名项目：{}", entry.name));
        }
    }

    let requested: HashSet<_> = ids.iter().map(String::as_str).collect();
    for entry in &mut index.entries {
        if requested.contains(entry.id.as_str()) {
            entry.parent = target_parent.clone();
        }
    }
    commit(&app.repository, &index, key)?;
    app.index = Some(index);
    revoke_entry_previews(app, &affected);
    app.clear_messages();
    app.status = format!("已移动 {} 项", ids.len());
    Ok(app.snapshot())
}

#[tauri::command]
pub(crate) async fn set_entry_private(
    id: String,
    private: bool,
    expected_repository: PathBuf,
    expected_ids: Option<Vec<String>>,
    state: State<'_, Arc<Mutex<Backend>>>,
) -> Result<UiState, String> {
    let state = state.inner().clone();
    tauri::async_runtime::spawn_blocking(move || {
        let mut app = state.lock().map_err(|_| "保险箱状态不可用".to_string())?;
        if app.repository != expected_repository {
            return Err("当前仓库已切换，请重新选择要移动的项目".into());
        }
        change_entry_visibility(&mut app, &id, private, expected_ids.as_deref())
    })
    .await
    .map_err(|_| "无法移动项目".to_string())?
}

fn change_entry_visibility(
    app: &mut Backend,
    id: &str,
    private: bool,
    expected_ids: Option<&[String]>,
) -> Result<UiState, String> {
    let key = app
        .key
        .as_ref()
        .ok_or_else(|| "请先解锁保险箱".to_string())?;
    if app.private_view == private || id == PRIVATE_PARENT {
        return Err("请从项目当前所在的目录视图操作".into());
    }
    let _guard = lock_metadata(&app.repository)?;
    let mut index = load_index(&app.repository, key)?;
    let position = index
        .entries
        .iter()
        .position(|entry| {
            entry.id == id && belongs_to_private(&index, entry) == Some(app.private_view)
        })
        .ok_or_else(|| "当前目录里找不到这个项目".to_string())?;
    let entry = &index.entries[position];
    let is_dir = entry.is_dir;
    let target_parent = private.then(|| PRIVATE_PARENT.to_string());
    if index
        .entries
        .iter()
        .any(|other| other.parent == target_parent && other.name == entry.name)
    {
        return Err(if private {
            "私密目录已有同名项目，未移动"
        } else {
            "全部文件已有同名项目，未移动"
        }
        .into());
    }
    let affected: HashSet<String> = if is_dir {
        let subtree = subtree_ids(&index, id);
        let confirmed = expected_ids
            .ok_or_else(|| "请先确认移动整个文件夹".to_string())?
            .iter()
            .map(String::as_str)
            .collect::<HashSet<_>>();
        if subtree != confirmed {
            return Err("文件夹内容已变更，请取消后重新确认".into());
        }
        subtree.into_iter().map(str::to_owned).collect()
    } else {
        HashSet::from([id.to_string()])
    };
    // Descendants inherit the view from this parent; keep all of their links and files intact.
    index.entries[position].parent = target_parent;
    save_index(&app.repository, &index, key)?;
    app.index = Some(index);
    app.http_tokens
        .retain(|_, entry_id| !affected.contains(entry_id));
    app.video_chunks
        .retain(|entry_id, _| !affected.contains(entry_id));
    app.clear_messages();
    app.status = match (is_dir, private) {
        (true, true) => "文件夹已移入私密目录",
        (true, false) => "文件夹已移回全部文件",
        (false, true) => "文件已加入私密目录",
        (false, false) => "文件已移回全部文件",
    }
    .into();
    Ok(app.snapshot())
}

#[tauri::command]
pub(crate) fn preview(
    id: String,
    state: State<'_, Arc<Mutex<Backend>>>,
) -> Result<PreviewResult, String> {
    let app = state.lock().map_err(|_| "保险箱状态不可用".to_string())?;
    preview_formats::preview(&app, &id)
}

#[tauri::command]
pub(crate) async fn export_entry(
    id: String,
    target: PathBuf,
    expected_repository: PathBuf,
    expected_private_view: bool,
    on_progress: tauri::ipc::Channel<transfer::TransferProgress>,
    state: State<'_, Arc<Mutex<Backend>>>,
) -> Result<UiState, String> {
    let state = state.inner().clone();
    tauri::async_runtime::spawn_blocking(move || {
        let mut app = state.lock().map_err(|_| "保险箱状态不可用".to_string())?;
        if app.repository != expected_repository || app.private_view != expected_private_view {
            return Err("目录视图或仓库已切换，请重新选择要恢复的项目".into());
        }
        let key = app
            .key
            .as_ref()
            .ok_or_else(|| "保险箱尚未解锁".to_string())?;
        let index = app
            .index
            .as_ref()
            .ok_or_else(|| "索引尚未加载".to_string())?;
        let entry = app
            .scoped_entry(&id)
            .ok_or_else(|| "项目不存在".to_string())?;
        file_operations::restore_reporting(
            &app.repository,
            index,
            entry,
            &target,
            key,
            &mut transfer::Progress::new(Some(on_progress)),
        )?;
        app.clear_messages();
        app.status = "已恢复到明文位置，请注意目标目录的访问权限".into();
        Ok(app.snapshot())
    })
    .await
    .map_err(|_| "无法完成恢复".to_string())?
}

#[tauri::command]
pub(crate) async fn delete_entry(
    id: String,
    expected_repository: PathBuf,
    expected_ids: Vec<String>,
    state: State<'_, Arc<Mutex<Backend>>>,
) -> Result<UiState, String> {
    let state = state.inner().clone();
    tauri::async_runtime::spawn_blocking(move || {
        let mut app = state.lock().map_err(|_| "保险箱状态不可用".to_string())?;
        if app.repository != expected_repository {
            return Err("当前仓库已切换，请重新选择要删除的项目".into());
        }
        delete_confirmed_entry(&mut app, &id, &expected_ids, save_index)
    })
    .await
    .map_err(|_| "未能确认删除结果，请重新查看文件列表".to_string())?
}

#[tauri::command]
pub(crate) async fn delete_entries(
    ids: Vec<String>,
    expected_ids: Vec<String>,
    expected_repository: PathBuf,
    expected_private_view: bool,
    expected_source_parent: Option<String>,
    state: State<'_, Arc<Mutex<Backend>>>,
) -> Result<UiState, String> {
    let state = state.inner().clone();
    tauri::async_runtime::spawn_blocking(move || {
        let mut app = state.lock().map_err(|_| "保险箱状态不可用".to_string())?;
        check_batch_context(&app, &expected_repository, expected_private_view)?;
        delete_selected_entries(&mut app, &ids, &expected_ids, expected_source_parent, save_index)
    })
    .await
    .map_err(|_| "未能确认删除结果，请重新查看文件列表".to_string())?
}

fn delete_selected_entries(
    app: &mut Backend,
    ids: &[String],
    expected_ids: &[String],
    source_parent: Option<String>,
    commit: impl FnOnce(&Path, &VaultIndex, &[u8; 32]) -> Result<(), String>,
) -> Result<UiState, String> {
    let key = app.key.as_ref().ok_or_else(|| "请先解锁保险箱".to_string())?;
    let _guard = lock_metadata(&app.repository)?;
    let index = load_index(&app.repository, key)?;
    let source_parent = batch_directory(app, &index, source_parent)?;
    let roots = selected_roots(&index, ids, &source_parent, app.private_view)?;
    let affected = selected_subtrees(&index, &roots);
    if affected.len() != expected_ids.len()
        || expected_ids.iter().collect::<HashSet<_>>().len() != expected_ids.len()
        || !expected_ids.iter().all(|id| affected.contains(id))
    {
        return Err("要删除的内容已变化，请取消后重新确认".into());
    }
    commit_confirmed_deletion(app, index, affected, commit)
}

fn revoke_entry_previews(app: &mut Backend, ids: &HashSet<String>) {
    app.http_tokens.retain(|_, entry_id| !ids.contains(entry_id));
    app.video_chunks.retain(|entry_id, _| !ids.contains(entry_id));
}

fn delete_confirmed_entry(
    app: &mut Backend,
    id: &str,
    expected_ids: &[String],
    commit: impl FnOnce(&Path, &VaultIndex, &[u8; 32]) -> Result<(), String>,
) -> Result<UiState, String> {
    let key = app
        .key
        .as_ref()
        .ok_or_else(|| "请先解锁保险箱".to_string())?;
    let _guard = lock_metadata(&app.repository)?;
    let index = load_index(&app.repository, key)?;
    let entry = index
        .entries
        .iter()
        .find(|entry| {
            entry.id == id
                && id != PRIVATE_PARENT
                && belongs_to_private(&index, entry) == Some(app.private_view)
        })
        .ok_or_else(|| "当前目录里没有这个项目".to_string())?;
    let ids = collect_descendant_ids(&index, &entry.id)
        .into_iter()
        .collect::<HashSet<_>>();
    let confirmed = expected_ids
        .iter()
        .map(String::as_str)
        .collect::<HashSet<_>>();
    if ids.len() != confirmed.len() || !ids.iter().all(|id| confirmed.contains(id.as_str())) {
        return Err("要删除的内容已变化。请取消，重新解锁后再确认".into());
    }

    commit_confirmed_deletion(app, index, ids, commit)
}

fn commit_confirmed_deletion(
    app: &mut Backend,
    mut index: VaultIndex,
    ids: HashSet<String>,
    commit: impl FnOnce(&Path, &VaultIndex, &[u8; 32]) -> Result<(), String>,
) -> Result<UiState, String> {
    let key = app.key.as_ref().ok_or_else(|| "请先解锁保险箱".to_string())?;
    let mut retired = HashSet::new();
    index.entries.retain(|entry| {
        if ids.contains(&entry.id) {
            if let Some(storage) = &entry.storage_name {
                retired.insert(storage.clone());
            }
            false
        } else {
            true
        }
    });
    for entry in &index.entries {
        if let Some(storage) = &entry.storage_name {
            retired.remove(storage);
        }
    }
    // Do not touch the encrypted payload until the updated index is committed.
    commit(&app.repository, &index, key)?;
    app.index = Some(index);
    revoke_entry_previews(app, &ids);

    let data = app.repository.join("data");
    let data_ok = fs::symlink_metadata(&data).is_ok_and(|meta| meta.is_dir() && !is_alias(&meta));
    let failures = retired
        .iter()
        .filter(|storage| !data_ok || remove_encrypted_blob(&data, storage).is_err())
        .count();
    crate::vault_storage::sync_directory(&data);
    app.clear_messages();
    app.status = if ids.len() == 1 {
        "已删除 1 项".into()
    } else {
        format!("已删除 {} 项", ids.len())
    };
    if failures > 0 {
        app.error = format!("已从文件列表移除，但有 {failures} 个加密数据文件未能清理。");
    }
    Ok(app.snapshot())
}

fn remove_encrypted_blob(data: &Path, storage: &str) -> io::Result<()> {
    let id = Uuid::parse_str(storage)
        .map_err(|_| io::Error::new(io::ErrorKind::InvalidData, "无效的存储编号"))?;
    if id.to_string() != storage {
        return Err(io::Error::new(io::ErrorKind::InvalidData, "无效的存储编号"));
    }
    let path = data.join(storage);
    match fs::symlink_metadata(&path) {
        Ok(metadata) if metadata.is_file() && !is_alias(&metadata) => match fs::remove_file(path) {
            Err(error) if error.kind() == io::ErrorKind::NotFound => Ok(()),
            result => result,
        },
        Ok(_) => Err(io::Error::new(
            io::ErrorKind::InvalidData,
            "存储项目不是普通文件",
        )),
        Err(error) if error.kind() == io::ErrorKind::NotFound => Ok(()),
        Err(error) => Err(error),
    }
}

#[cfg(test)]
mod deletion_tests;

#[cfg(test)]
mod private_directory_tests;

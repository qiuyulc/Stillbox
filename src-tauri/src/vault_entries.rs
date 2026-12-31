use crate::messages::Message;
use crate::{
    file_operations, preview_formats, vault_tree,
    repositories::is_alias,
    transfer,
    vault_state::{
        belongs_to_private, subtree_ids, Backend, PreviewResult, UiState,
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
use tauri::{Emitter, Manager, State};
use uuid::Uuid;

fn cancelled(app: &mut Backend) -> UiState {
    app.status = Some(Message::TransferCancelled);
    app.snapshot()
}

#[tauri::command]
pub(crate) async fn import_paths(
    paths: Vec<String>,
    parent: Option<String>,
    move_originals: Option<bool>,
    expected_repository: Option<PathBuf>,
    expected_private_view: Option<bool>,
    on_progress: tauri::ipc::Channel<transfer::TransferProgress>,
    handle: tauri::AppHandle,
) -> Result<UiState, Message> {
    let state = handle.state::<Arc<Mutex<Backend>>>().inner().clone();
    tauri::async_runtime::spawn_blocking(move || {
        let mut app = state.lock().map_err(|_| Message::VaultUnavailable)?;
        if expected_repository
            .as_ref()
            .is_some_and(|path| path != &app.repository)
        {
            return Err(Message::ImportRepositoryChanged);
        }
        if expected_private_view.is_some_and(|view| view != app.private_view) {
            return Err(Message::ImportViewChanged);
        }
        let parent = app.resolve_directory(parent)?;
        if paths.is_empty() {
            return Ok(app.snapshot());
        }
        let move_originals = move_originals.unwrap_or(false);
        let mut job = transfer::Job::begin(&mut app, Some(on_progress))?;
        drop(app);
        let result = file_operations::import_copies(
            &job.repository, &paths, parent, &job.key, move_originals, &mut job.progress,
        ).map_err(|e| match e {
            Message::TransferCancelled => e,
            reason => Message::ImportFailed { reason: Box::new(reason) },
        });
        let status = if result.as_ref().is_ok_and(|report| !report.skipped.is_empty()) {
            Message::BackgroundImportWarning
        } else {
            Message::BackgroundImportCompleted
        };
        let mut app = state.lock().map_err(|_| Message::VaultUnavailable)?;
        let report = match job.finish(&mut app, result, status, |message| {
            let _ = handle.emit_to("main", "vault-transfer-ended", message);
        }) {
            Err(Message::TransferCancelled) => return Ok(cancelled(&mut app)),
            other => other?,
        };
        app.index = Some(report.index);
        app.clear_messages();
        app.status = Some(if move_originals {
            Message::ImportMoved { count: paths.len(), moved: report.moved }
        } else {
            Message::ImportKept { count: paths.len() }
        });
        if !report.skipped.is_empty() {
            app.error = Some(Message::ImportWarnings {
                count: report.skipped.len(),
                items: report.skipped.into_iter().take(3).collect(),
            });
        }
        Ok(app.snapshot())
    })
    .await
    .map_err(|_| Message::ImportInterrupted)?
}

fn validate_entry_name(name: &str) -> Result<(), Message> {
    file_operations::check_restore_name(name).map_err(|_| Message::InvalidName)?;
    if name.ends_with('.')
        || name.chars().any(|ch| {
            ch.is_control() || matches!(ch, '/' | '\\' | ':' | '*' | '?' | '"' | '<' | '>' | '|')
        })
    {
        return Err(Message::InvalidName);
    }

    Ok(())
}

#[tauri::command]
pub(crate) fn create_folder(
    name: String,
    parent: Option<String>,
    state: State<'_, Arc<Mutex<Backend>>>,
) -> Result<UiState, Message> {
    let mut app = state.lock().unwrap();
    app.ensure_idle()?;
    let parent = app.resolve_directory(parent)?;
    app.clear_messages();
    let clean = name.trim();
    if clean.is_empty() {
        return Err(Message::FolderNameRequired);
    }
    validate_entry_name(clean)?;
    let _guard = lock_metadata(&app.repository)?;
    let mut index = load_index(
        &app.repository,
        app.key
            .as_ref()
            .ok_or(Message::UnlockRequired)?,
    )?;
    vault_tree::child_depth(&index, parent.as_deref())?;
    if parent.as_deref().is_some_and(|id| {
        id != PRIVATE_PARENT
            && !index.entries.iter().any(|entry| {
                entry.id == id
                    && entry.is_dir
                    && belongs_to_private(&index, entry) == Some(app.private_view)
            })
    }) {
        return Err(Message::DestinationOutsideView);
    }
    if index
        .entries
        .iter()
        .any(|e| e.parent == parent && e.name == clean)
    {
        return Err(Message::DuplicateName);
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
            .ok_or(Message::UnlockRequired)?,
    )?;
    app.index = Some(index);
    app.status = Some(Message::FolderCreated);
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
) -> Result<UiState, Message> {
    let state = state.inner().clone();
    tauri::async_runtime::spawn_blocking(move || {
        let mut app = state.lock().map_err(|_| Message::VaultUnavailable)?;
        app.ensure_idle()?;
        if app.repository != expected_repository || app.private_view != expected_private_view {
            return Err(Message::RenameContextChanged);
        }
        rename_scoped_entry(&mut app, &id, &name, &expected_name, save_index)
    })
    .await
    .map_err(|_| Message::RenameFailed)?
}

fn rename_scoped_entry(
    app: &mut Backend,
    id: &str,
    name: &str,
    expected_name: &str,
    commit: impl FnOnce(&Path, &VaultIndex, &[u8; 32]) -> Result<(), Message>,
) -> Result<UiState, Message> {
    let key = app
        .key
        .as_ref()
        .ok_or(Message::UnlockRequired)?;
    let name = name.trim();
    if name.is_empty() {
        return Err(Message::NewNameRequired);
    }
    validate_entry_name(name)?;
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
        .ok_or(Message::EntryNotFound)?;
    let entry = &index.entries[position];
    if entry.name != expected_name {
        return Err(Message::NameChanged);
    }
    if entry.name != name {
        if index
            .entries
            .iter()
            .any(|other| other.id != id && other.parent == entry.parent && other.name == name)
        {
            return Err(Message::DuplicateName);
        }
        index.entries[position].name = name.to_owned();
        // Renaming changes the encrypted index only, not the stored payload or entry identity.
        commit(&app.repository, &index, key)?;
        app.http_tokens.retain(|_, entry_id| entry_id != id);
        app.video_chunks.remove(id);
    }
    app.index = Some(index);
    app.clear_messages();
    app.status = Some(Message::Renamed);
    Ok(app.snapshot())
}

#[cfg(test)]
mod rename_tests;

#[tauri::command]
pub(crate) fn move_entry(
    id: String,
    target_parent: Option<String>,
    state: State<'_, Arc<Mutex<Backend>>>,
) -> Result<UiState, Message> {
    let mut app = state.lock().unwrap();
    app.ensure_idle()?;
    app.clear_messages();
    let key = app
        .key
        .as_ref()
        .ok_or(Message::UnlockRequired)?;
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
        .ok_or(Message::EntryNotFound)?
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
            return Err(Message::DestinationOutsideView);
        }
    }
    let affected = vault_tree::move_set(&index, [source.id.as_str()], target_parent.as_deref())?;
    if index
        .entries
        .iter()
        .any(|e| e.id != id && e.parent == target_parent && e.name == source.name)
    {
        return Err(Message::MoveConflict);
    }
    if let Some(item) = index.entries.iter_mut().find(|e| e.id == id) {
        item.parent = target_parent;
    }
    save_index(
        &app.repository,
        &index,
        app.key
            .as_ref()
            .ok_or(Message::UnlockRequired)?,
    )?;
    app.index = Some(index);
    revoke_entry_previews(&mut app, &affected);
    app.status = Some(Message::Moved);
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
) -> Result<UiState, Message> {
    let state = state.inner().clone();
    tauri::async_runtime::spawn_blocking(move || {
        let mut app = state.lock().map_err(|_| Message::VaultUnavailable)?;
        app.ensure_idle()?;
        check_batch_context(&app, &expected_repository, expected_private_view)?;
        move_selected_entries(&mut app, &ids, expected_source_parent, target_parent, save_index)
    })
    .await
    .map_err(|_| Message::MoveUnconfirmed)?
}

fn check_batch_context(app: &Backend, repository: &Path, private_view: bool) -> Result<(), Message> {
    if app.repository != repository || app.private_view != private_view {
        return Err(Message::SelectionContextChanged);
    }
    Ok(())
}

fn batch_directory(
    app: &Backend,
    index: &VaultIndex,
    directory: Option<String>,
) -> Result<Option<String>, Message> {
    let resolved = app.resolve_directory(directory)?;
    if let Some(ref id) = resolved {
        if id != PRIVATE_PARENT && !index.entries.iter().any(|entry| {
            entry.id == *id && entry.is_dir
                && belongs_to_private(index, entry) == Some(app.private_view)
        }) {
            return Err(Message::FolderChanged);
        }
    }
    Ok(resolved)
}

fn selected_roots<'a>(
    index: &'a VaultIndex,
    ids: &[String],
    source_parent: &Option<String>,
) -> Result<Vec<&'a VaultEntry>, Message> {
    let requested: HashSet<_> = ids.iter().map(String::as_str).collect();
    if requested.is_empty() || requested.len() != ids.len() || requested.contains(PRIVATE_PARENT) {
        return Err(Message::InvalidSelection);
    }
    let mut roots = Vec::with_capacity(requested.len());
    let mut found = HashSet::with_capacity(requested.len());
    for entry in &index.entries {
        if requested.contains(entry.id.as_str()) {
            // batch_directory already validated the shared parent and its view.
            if entry.parent != *source_parent
                || !found.insert(entry.id.as_str())
            {
                return Err(Message::SelectionChanged);
            }
            roots.push(entry);
        }
    }
    if roots.len() != requested.len() {
        return Err(Message::SelectionChanged);
    }
    Ok(roots)
}

fn move_selected_entries(
    app: &mut Backend,
    ids: &[String],
    source_parent: Option<String>,
    target_parent: Option<String>,
    commit: impl FnOnce(&Path, &VaultIndex, &[u8; 32]) -> Result<(), Message>,
) -> Result<UiState, Message> {
    let key = app.key.as_ref().ok_or(Message::UnlockRequired)?;
    let _guard = lock_metadata(&app.repository)?;
    let mut index = load_index(&app.repository, key)?;
    let source_parent = batch_directory(app, &index, source_parent)?;
    let target_parent = batch_directory(app, &index, target_parent)?;
    let roots = selected_roots(&index, ids, &source_parent)?;
    if target_parent == source_parent {
        return Err(Message::DifferentDestinationRequired);
    }

    let affected = vault_tree::move_set(
        &index, roots.iter().map(|entry| entry.id.as_str()), target_parent.as_deref(),
    )?;
    let mut occupied: HashSet<_> = index.entries.iter()
        .filter(|entry| entry.parent == target_parent)
        .map(|entry| entry.name.as_str())
        .collect();
    for entry in roots {
        if !occupied.insert(&entry.name) {
            return Err(Message::MoveNameConflict { name: entry.name.clone() });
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
    app.status = Some(Message::EntriesMoved { count: ids.len() });
    Ok(app.snapshot())
}

#[tauri::command]
pub(crate) async fn set_entry_private(
    id: String,
    private: bool,
    expected_repository: PathBuf,
    expected_ids: Option<Vec<String>>,
    state: State<'_, Arc<Mutex<Backend>>>,
) -> Result<UiState, Message> {
    let state = state.inner().clone();
    tauri::async_runtime::spawn_blocking(move || {
        let mut app = state.lock().map_err(|_| Message::VaultUnavailable)?;
        app.ensure_idle()?;
        if app.repository != expected_repository {
            return Err(Message::MoveRepositoryChanged);
        }
        change_entry_visibility(&mut app, &id, private, expected_ids.as_deref())
    })
    .await
    .map_err(|_| Message::MoveFailed)?
}

fn change_entry_visibility(
    app: &mut Backend,
    id: &str,
    private: bool,
    expected_ids: Option<&[String]>,
) -> Result<UiState, Message> {
    let key = app
        .key
        .as_ref()
        .ok_or(Message::UnlockRequired)?;
    if app.private_view == private || id == PRIVATE_PARENT {
        return Err(Message::WrongView);
    }
    let _guard = lock_metadata(&app.repository)?;
    let mut index = load_index(&app.repository, key)?;
    let position = index
        .entries
        .iter()
        .position(|entry| {
            entry.id == id && belongs_to_private(&index, entry) == Some(app.private_view)
        })
        .ok_or(Message::EntryOutsideView)?;
    let entry = &index.entries[position];
    let is_dir = entry.is_dir;
    let target_parent = private.then(|| PRIVATE_PARENT.to_string());
    if index
        .entries
        .iter()
        .any(|other| other.parent == target_parent && other.name == entry.name)
    {
        return Err(if private {
            Message::PrivateConflict
        } else {
            Message::PublicConflict
        });
    }
    let affected: HashSet<String> = if is_dir {
        let subtree = subtree_ids(&index, id);
        let confirmed = expected_ids
            .ok_or(Message::FolderConfirmationRequired)?
            .iter()
            .map(String::as_str)
            .collect::<HashSet<_>>();
        if subtree != confirmed {
            return Err(Message::FolderContentsChanged);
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
    app.status = Some(match (is_dir, private) {
        (true, true) => Message::FolderMadePrivate,
        (true, false) => Message::FolderMadePublic,
        (false, true) => Message::FileMadePrivate,
        (false, false) => Message::FileMadePublic,
    });
    Ok(app.snapshot())
}

#[tauri::command]
pub(crate) fn preview(
    id: String,
    state: State<'_, Arc<Mutex<Backend>>>,
) -> Result<PreviewResult, Message> {
    let app = state.lock().map_err(|_| Message::VaultUnavailable)?;
    preview_formats::preview(&app, &id)
}

#[tauri::command]
pub(crate) async fn export_entry(
    id: String,
    target: PathBuf,
    expected_repository: PathBuf,
    expected_private_view: bool,
    on_progress: tauri::ipc::Channel<transfer::TransferProgress>,
    handle: tauri::AppHandle,
) -> Result<UiState, Message> {
    let state = handle.state::<Arc<Mutex<Backend>>>().inner().clone();
    tauri::async_runtime::spawn_blocking(move || {
        let mut app = state.lock().map_err(|_| Message::VaultUnavailable)?;
        if app.repository != expected_repository || app.private_view != expected_private_view {
            return Err(Message::ExportContextChanged);
        }
        let entry = app.scoped_entry(&id).ok_or(Message::EntryNotFound)?.clone();
        // A single file needs no directory index. Copy only the selected tree.
        let mut index = VaultIndex::default();
        if entry.is_dir {
            let source = app.index.as_ref().ok_or(Message::IndexUnavailable)?;
            let ids = subtree_ids(source, &id);
            index.entries = source.entries.iter().filter(|e| ids.contains(e.id.as_str())).cloned().collect();
        }
        let mut job = transfer::Job::begin(&mut app, Some(on_progress))?;
        drop(app);
        let result = file_operations::restore_reporting(
            &job.repository, &index, &entry, &target, &job.key, &mut job.progress,
        );
        let mut app = state.lock().map_err(|_| Message::VaultUnavailable)?;
        match job.finish(&mut app, result, Message::BackgroundExportCompleted, |message| {
            let _ = handle.emit_to("main", "vault-transfer-ended", message);
        }) {
            Err(Message::TransferCancelled) => return Ok(cancelled(&mut app)),
            other => other?,
        }
        app.clear_messages();
        app.status = Some(Message::ExportCompleted);
        Ok(app.snapshot())
    })
    .await
    .map_err(|_| Message::ExportFailed)?
}

#[tauri::command]
pub(crate) async fn delete_entry(
    id: String,
    expected_repository: PathBuf,
    expected_ids: Vec<String>,
    state: State<'_, Arc<Mutex<Backend>>>,
) -> Result<UiState, Message> {
    let state = state.inner().clone();
    tauri::async_runtime::spawn_blocking(move || {
        let mut app = state.lock().map_err(|_| Message::VaultUnavailable)?;
        app.ensure_idle()?;
        if app.repository != expected_repository {
            return Err(Message::DeleteRepositoryChanged);
        }
        delete_confirmed_entry(&mut app, &id, &expected_ids, save_index)
    })
    .await
    .map_err(|_| Message::DeleteUnconfirmed)?
}

#[tauri::command]
pub(crate) async fn delete_entries(
    ids: Vec<String>,
    expected_ids: Vec<String>,
    expected_repository: PathBuf,
    expected_private_view: bool,
    expected_source_parent: Option<String>,
    state: State<'_, Arc<Mutex<Backend>>>,
) -> Result<UiState, Message> {
    let state = state.inner().clone();
    tauri::async_runtime::spawn_blocking(move || {
        let mut app = state.lock().map_err(|_| Message::VaultUnavailable)?;
        app.ensure_idle()?;
        check_batch_context(&app, &expected_repository, expected_private_view)?;
        delete_selected_entries(&mut app, &ids, &expected_ids, expected_source_parent, save_index)
    })
    .await
    .map_err(|_| Message::DeleteUnconfirmed)?
}

fn delete_selected_entries(
    app: &mut Backend,
    ids: &[String],
    expected_ids: &[String],
    source_parent: Option<String>,
    commit: impl FnOnce(&Path, &VaultIndex, &[u8; 32]) -> Result<(), Message>,
) -> Result<UiState, Message> {
    let key = app.key.as_ref().ok_or(Message::UnlockRequired)?;
    let _guard = lock_metadata(&app.repository)?;
    let index = load_index(&app.repository, key)?;
    let source_parent = batch_directory(app, &index, source_parent)?;
    let roots = selected_roots(&index, ids, &source_parent)?;
    let affected: HashSet<String> = vault_tree::descendants(
        &index, roots.iter().map(|entry| entry.id.as_str()),
    ).0.into_iter().map(str::to_owned).collect();
    if affected.len() != expected_ids.len()
        || expected_ids.iter().collect::<HashSet<_>>().len() != expected_ids.len()
        || !expected_ids.iter().all(|id| affected.contains(id))
    {
        return Err(Message::DeleteSelectionChanged);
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
    commit: impl FnOnce(&Path, &VaultIndex, &[u8; 32]) -> Result<(), Message>,
) -> Result<UiState, Message> {
    let key = app
        .key
        .as_ref()
        .ok_or(Message::UnlockRequired)?;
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
        .ok_or(Message::DeleteEntryMissing)?;
    let ids = subtree_ids(&index, &entry.id)
        .into_iter().map(str::to_owned)
        .collect::<HashSet<_>>();
    let confirmed = expected_ids
        .iter()
        .map(String::as_str)
        .collect::<HashSet<_>>();
    if ids.len() != confirmed.len() || !ids.iter().all(|id| confirmed.contains(id.as_str())) {
        return Err(Message::DeleteConfirmationChanged);
    }

    commit_confirmed_deletion(app, index, ids, commit)
}

fn commit_confirmed_deletion(
    app: &mut Backend,
    mut index: VaultIndex,
    ids: HashSet<String>,
    commit: impl FnOnce(&Path, &VaultIndex, &[u8; 32]) -> Result<(), Message>,
) -> Result<UiState, Message> {
    let key = app.key.as_ref().ok_or(Message::UnlockRequired)?;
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
    app.status = Some(Message::EntriesDeleted { count: ids.len() });
    if failures > 0 {
        app.error = Some(Message::CleanupFailed { count: failures });
    }
    Ok(app.snapshot())
}

fn remove_encrypted_blob(data: &Path, storage: &str) -> io::Result<()> {
    let id = Uuid::parse_str(storage)
        .map_err(|_| io::Error::new(io::ErrorKind::InvalidData, "Invalid storage identifier"))?;
    if id.to_string() != storage {
        return Err(io::Error::new(io::ErrorKind::InvalidData, "Invalid storage identifier"));
    }
    let path = data.join(storage);
    match fs::symlink_metadata(&path) {
        Ok(metadata) if metadata.is_file() && !is_alias(&metadata) => match fs::remove_file(path) {
            Err(error) if error.kind() == io::ErrorKind::NotFound => Ok(()),
            result => result,
        },
        Ok(_) => Err(io::Error::new(
            io::ErrorKind::InvalidData,
            "Storage entry is not a regular file",
        )),
        Err(error) if error.kind() == io::ErrorKind::NotFound => Ok(()),
        Err(error) => Err(error),
    }
}

#[cfg(test)]
mod deletion_tests;

#[cfg(test)]
mod private_directory_tests;

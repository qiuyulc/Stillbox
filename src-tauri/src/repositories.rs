use crate::{
    dialogs::file_dialog_title,
    file_operations::move_to_system_trash, focus_lock, vault_backup,
    vault_state::{Backend, UiState},
    vault_storage::{atomic_write, lock_metadata, read_meta, INDEX_MAGIC},
};
use rfd::AsyncFileDialog;
use serde::{Deserialize, Serialize};
use std::{
    fs,
    io::{self, Read},
    path::{Path, PathBuf},
    sync::{Arc, Mutex},
    time::{Duration, Instant},
};
use tauri::State;

#[derive(Debug, Clone, Serialize, Deserialize)]
struct AppConfig {
    repository: PathBuf,
    #[serde(default)]
    recent_repositories: Option<Vec<PathBuf>>,
}

#[derive(Debug, Serialize)]
pub(crate) struct RecentRepository {
    path: String,
    available: bool,
}

#[derive(Serialize)]
pub(crate) struct RepositoryScan {
    root: String,
    repositories: Vec<String>,
    partial: bool,
    inaccessible: usize,
}

const RECENT_REPOSITORY_LIMIT: usize = 10;
const REPOSITORY_SCAN_DEPTH: usize = 16;
const REPOSITORY_SCAN_ENTRIES: usize = 80_000;
const REPOSITORY_SCAN_MATCHES: usize = 128;
const REPOSITORY_SCAN_TIME: Duration = Duration::from_secs(8);

#[tauri::command]
pub(crate) async fn choose_repository(
    relocate_from: Option<PathBuf>,
    locale: Option<String>,
    state: State<'_, Arc<Mutex<Backend>>>,
    focus: State<'_, focus_lock::FocusLock>,
    window: tauri::WebviewWindow,
) -> Result<Option<UiState>, String> {
    let title = if relocate_from.is_some() {
        file_dialog_title(
            locale.as_deref(),
            "重新定位已有仓库",
            "Relocate Existing Vault",
        )
    } else {
        file_dialog_title(
            locale.as_deref(),
            "选择保险箱仓库目录",
            "Choose Vault Folder",
        )
    };
    let directory = {
        let _dialog = focus.file_dialog();
        AsyncFileDialog::new()
            .set_parent(&window)
            .set_title(title)
            .pick_folder()
            .await
    };
    let Some(directory) = directory else {
        return Ok(None);
    };
    let path = directory.path().to_path_buf();
    let state = state.inner().clone();
    tauri::async_runtime::spawn_blocking(move || {
        switch_repository(
            &state,
            path,
            relocate_from.is_some(),
            relocate_from.as_deref(),
        )
        .map(Some)
    })
    .await
    .map_err(|_| "无法切换仓库".to_string())?
}

#[tauri::command]
pub(crate) async fn open_existing_repository(
    path: PathBuf,
    state: State<'_, Arc<Mutex<Backend>>>,
) -> Result<UiState, String> {
    let state = state.inner().clone();
    tauri::async_runtime::spawn_blocking(move || switch_repository(&state, path, true, None))
        .await
        .map_err(|_| "无法切换仓库".to_string())?
}

fn switch_repository(
    state: &Arc<Mutex<Backend>>,
    path: PathBuf,
    existing_only: bool,
    relocate_from: Option<&Path>,
) -> Result<UiState, String> {
    let mut app = state.lock().map_err(|_| "保险箱状态不可用".to_string())?;
    let path =
        fs::canonicalize(path).map_err(|_| "仓库目录不可用，请确认磁盘已连接".to_string())?;
    if !path.is_dir() {
        return Err("请选择一个仓库目录".into());
    }
    if vault_backup::is_archive(&path) {
        return Err("这是备份，请使用「从备份恢复」。".into());
    }
    let markers = has_repository_markers(&path);
    let meta = if markers {
        Some(read_meta(&path).map_err(|_| "仓库元数据无法读取，请检查完整性和权限".to_string())?)
    } else if existing_only
        || path
            .join("vault.meta")
            .try_exists()
            .map_err(|e| e.to_string())?
        || path
            .join("index.dat")
            .try_exists()
            .map_err(|e| e.to_string())?
    {
        return Err(
            "没有找到完整的 Stillbox 仓库，请选择包含 vault.meta 和 index.dat 的目录".into(),
        );
    } else {
        None
    };
    let same =
        app.repository == path || fs::canonicalize(&app.repository).ok().as_ref() == Some(&path);
    if let Some(previous) = relocate_from {
        update_repository_config(&config_path(), &path, true, Some(previous))?;
    }
    if same && app.key.is_some() {
        return Ok(app.snapshot());
    }
    app.locked();
    app.clear_messages();
    app.repository = path;
    app.meta = meta;
    app.status = "已切换仓库".into();
    // Location choices are stored locally; only initialized repositories enter recents.
    if relocate_from.is_none() {
        persist_config(&app.repository, app.meta.is_some());
    }
    Ok(app.snapshot())
}

#[tauri::command]
pub(crate) async fn list_recent_repositories() -> Result<Vec<RecentRepository>, String> {
    tauri::async_runtime::spawn_blocking(|| read_recent_repositories(&config_path()))
        .await
        .map_err(|_| "无法读取最近使用的仓库".to_string())
}

fn read_recent_repositories(path: &Path) -> Vec<RecentRepository> {
    let Some(config) = load_config_at(path) else {
        return Vec::new();
    };
    config
        .recent_paths()
        .iter()
        .filter_map(|path| {
            path.to_str().map(|value| RecentRepository {
                path: value.to_owned(),
                available: has_repository_markers(path),
            })
        })
        .take(RECENT_REPOSITORY_LIMIT)
        .collect()
}

#[tauri::command]
pub(crate) async fn forget_recent_repository(
    path: PathBuf,
    state: State<'_, Arc<Mutex<Backend>>>,
) -> Result<Vec<RecentRepository>, String> {
    let state = state.inner().clone();
    tauri::async_runtime::spawn_blocking(move || {
        let config_file = config_path();
        {
            let app = state.lock().map_err(|_| "保险箱状态不可用".to_string())?;
            update_repository_config(&config_file, &app.repository, false, Some(&path))?;
        }
        Ok(read_recent_repositories(&config_file))
    })
    .await
    .map_err(|_| "无法移除最近使用记录".to_string())?
}

#[derive(Serialize)]
pub(crate) struct TrashRepositoryResult {
    state: Option<UiState>,
    moved: bool,
    warning: Option<String>,
}

#[tauri::command]
pub(crate) async fn trash_repository(
    path: PathBuf,
    expected_repository: PathBuf,
    state: State<'_, Arc<Mutex<Backend>>>,
) -> Result<TrashRepositoryResult, String> {
    if !cfg!(target_os = "macos") {
        return Err("此平台尚不支持在 Stillbox 内移走整个仓库。".into());
    }
    let shared = state.inner().clone();
    tauri::async_runtime::spawn_blocking(move || {
        let mut app = shared.lock().map_err(|_| "保险箱状态不可用".to_string())?;
        trash_selected_repository(
            &mut app, &path, &expected_repository, &config_path(),
            &default_repository(), move_to_system_trash,
        )
    })
    .await
    .map_err(|_| "无法确认仓库是否已移到废纸篓，请先检查原位置。".to_string())?
}

fn validate_trashable_repository(path: &Path) -> Result<(), String> {
    let invalid = || "只能移走独立的 Stillbox 仓库文件夹；不会移动备份或包含其他文件的目录。".to_string();
    let metadata = fs::symlink_metadata(path).map_err(|_| invalid())?;
    if !metadata.is_dir() || is_alias(&metadata)
        || path.parent().is_none_or(|parent| {
            fs::metadata(parent).map_or(true, |p| !same_volume(&p, &metadata))
        })
        || path.canonicalize().as_deref().ok() != Some(path)
        || vault_backup::is_archive(path)
        || !has_repository_markers(path)
    {
        return Err(invalid());
    }
    read_meta(path).map_err(|_| invalid())?;
    let mut magic = [0; INDEX_MAGIC.len()];
    fs::File::open(path.join("index.dat")).and_then(|mut f| f.read_exact(&mut magic)).map_err(|_| invalid())?;
    if &magic != INDEX_MAGIC { return Err(invalid()); }
    for child in fs::read_dir(path).map_err(|_| invalid())? {
        let child = child.map_err(|_| invalid())?;
        let info = fs::symlink_metadata(child.path()).map_err(|_| invalid())?;
        let name = child.file_name();
        if !same_volume(&metadata, &info) || is_alias(&info) { return Err(invalid()); }
        match name.to_str() {
            Some("data") if info.is_dir() => {}
            Some("vault.meta" | "index.dat" | ".vault-meta.lock" | ".DS_Store") if info.is_file() => {}
            _ => return Err(invalid()),
        }
    }
    let data = path.join("data");
    let data_info = fs::symlink_metadata(&data).map_err(|_| invalid())?;
    if !data_info.is_dir() || is_alias(&data_info) || !same_volume(&metadata, &data_info) { return Err(invalid()); }
    for child in fs::read_dir(data).map_err(|_| invalid())? {
        let child = child.map_err(|_| invalid())?;
        let info = fs::symlink_metadata(child.path()).map_err(|_| invalid())?;
        let name = child.file_name();
        if !info.is_file() || is_alias(&info) || !same_volume(&data_info, &info)
            || !name.to_str().is_some_and(|name| {
                name == ".DS_Store" || uuid::Uuid::parse_str(name).is_ok_and(|id| id.to_string() == name)
            })
        {
            return Err(invalid());
        }
    }
    Ok(())
}

fn trash_selected_repository(
    app: &mut Backend,
    path: &Path,
    expected_repository: &Path,
    config: &Path,
    default: &Path,
    move_to_trash: impl FnOnce(&Path) -> Result<(), ()>,
) -> Result<TrashRepositoryResult, String> {
    if app.repository != expected_repository {
        return Err("当前仓库已切换，请重新确认要移走的仓库。".into());
    }
    let current = app.repository.canonicalize().as_deref().ok() == Some(path);
    if !current && !load_config_at(config).is_some_and(|c| c.recent_paths().iter().any(|p| p == path)) {
        return Err("只能移走当前仓库或最近使用的仓库。".into());
    }
    validate_trashable_repository(path)?;
    // Serialize against another instance's metadata writes; do not follow an unvalidated lock link.
    let _guard = lock_metadata(path)?;
    validate_trashable_repository(path)?;
    let next_setup = if current {
        if default == path || matches!(fs::symlink_metadata(default), Err(e) if e.kind() == io::ErrorKind::NotFound) {
            default.to_owned()
        } else {
            default.with_file_name(format!("Stillbox-{}", uuid::Uuid::new_v4()))
        }
    } else {
        app.repository.clone()
    };
    if current {
        app.locked();
        app.clear_messages();
    }
    if move_to_trash(path).is_err() {
        return Ok(TrashRepositoryResult {
            state: current.then(|| app.snapshot()),
            moved: false,
            warning: Some("无法将仓库移到废纸篓。请检查磁盘权限和废纸篓是否可用。".into()),
        });
    }
    if current {
        app.repository = next_setup;
        app.meta = None;
    }
    let warning = update_repository_config(config, &app.repository, false, Some(path)).err()
        .map(|_| "仓库已移到废纸篓，但无法更新最近使用记录。".into());
    Ok(TrashRepositoryResult {
        state: current.then(|| app.snapshot()),
        moved: true,
        warning,
    })
}

#[tauri::command]
pub(crate) async fn find_repositories(
    locale: Option<String>,
    focus: State<'_, focus_lock::FocusLock>,
    window: tauri::WebviewWindow,
) -> Result<Option<RepositoryScan>, String> {
    let directory = {
        let _dialog = focus.file_dialog();
        AsyncFileDialog::new()
            .set_parent(&window)
            .set_title(file_dialog_title(
                locale.as_deref(),
                "选择要查找 Stillbox 仓库的目录",
                "Choose Where to Search for Stillbox Vaults",
            ))
            .pick_folder()
            .await
    };
    let Some(directory) = directory else {
        return Ok(None);
    };
    let root = directory.path().to_path_buf();
    tauri::async_runtime::spawn_blocking(move || {
        scan_repositories(
            &root,
            REPOSITORY_SCAN_DEPTH,
            REPOSITORY_SCAN_ENTRIES,
            REPOSITORY_SCAN_MATCHES,
            REPOSITORY_SCAN_TIME,
        )
        .map(Some)
    })
    .await
    .map_err(|_| "无法完成查找".to_string())?
}

pub(crate) fn same_volume(root: &fs::Metadata, child: &fs::Metadata) -> bool {
    #[cfg(unix)]
    {
        use std::os::unix::fs::MetadataExt;
        root.dev() == child.dev()
    }
    #[cfg(not(unix))]
    {
        let _ = (root, child);
        true
    }
}

pub(crate) fn is_alias(metadata: &fs::Metadata) -> bool {
    if metadata.file_type().is_symlink() {
        return true;
    }
    #[cfg(windows)]
    {
        use std::os::windows::fs::MetadataExt;
        // Do not follow junctions or mounted directories on Windows.
        metadata.file_attributes() & 0x400 != 0
    }
    #[cfg(not(windows))]
    false
}

pub(crate) fn has_repository_markers(path: &Path) -> bool {
    ["vault.meta", "index.dat"].iter().all(|file| {
        fs::symlink_metadata(path.join(file))
            .is_ok_and(|metadata| metadata.is_file() && !is_alias(&metadata))
    })
}

fn scan_repositories(
    root: &Path,
    depth_limit: usize,
    entry_limit: usize,
    match_limit: usize,
    time_limit: Duration,
) -> Result<RepositoryScan, String> {
    let root = fs::canonicalize(root).map_err(|_| "无法读取选中的目录".to_string())?;
    let root_metadata = fs::metadata(&root).map_err(|_| "无法读取选中的目录".to_string())?;
    let root_children =
        fs::read_dir(&root).map_err(|_| "无法读取选中的目录，请检查访问权限".to_string())?;
    let mut result = RepositoryScan {
        root: root.to_string_lossy().into_owned(),
        repositories: Vec::new(),
        partial: false,
        inaccessible: 0,
    };
    if has_repository_markers(&root) && !vault_backup::is_archive(&root) {
        if let Some(path) = root.to_str() {
            result.repositories.push(path.to_owned());
        }
    }
    let start = Instant::now();
    let mut examined = 0;
    let mut stack = vec![(0, root_children)];
    while let Some((depth, children)) = stack.last_mut() {
        let child_depth = *depth + 1;
        let Some(next) = children.next() else {
            stack.pop();
            continue;
        };
        if start.elapsed() >= time_limit
            || examined >= entry_limit
            || result.repositories.len() >= match_limit
        {
            result.partial = true;
            break;
        }
        examined += 1;
        let entry = match next {
            Ok(entry) => entry,
            Err(_) => {
                result.inaccessible += 1;
                continue;
            }
        };
        match entry.file_type() {
            Ok(kind) if !kind.is_dir() => continue,
            Err(_) => {
                result.inaccessible += 1;
                continue;
            }
            _ => {}
        }
        let child = entry.path();
        let metadata = match fs::symlink_metadata(&child) {
            Ok(metadata) => metadata,
            Err(_) => {
                result.inaccessible += 1;
                continue;
            }
        };
        if !metadata.is_dir() || is_alias(&metadata) || !same_volume(&root_metadata, &metadata) {
            continue;
        }
        if child_depth > depth_limit {
            result.partial = true;
            continue;
        }
        if vault_backup::is_archive(&child) {
            continue;
        }
        if has_repository_markers(&child) {
            if let Some(path) = child.to_str() {
                result.repositories.push(path.to_owned());
            }
        }
        match fs::read_dir(child) {
            Ok(children) => stack.push((child_depth, children)),
            Err(_) => result.inaccessible += 1,
        }
    }
    result.repositories.sort();
    result.repositories.dedup();
    Ok(result)
}

fn default_repository() -> PathBuf {
    dirs::home_dir()
        .unwrap_or_else(|| PathBuf::from("."))
        .join("SecretVault")
}
pub(crate) fn config_path() -> PathBuf {
    dirs::config_dir()
        .unwrap_or_else(|| PathBuf::from("."))
        .join("secret_vault")
        .join("config.json")
}
pub(crate) fn startup_repository() -> PathBuf {
    load_config()
        .map(|c| c.repository)
        .unwrap_or_else(default_repository)
}
fn load_config() -> Option<AppConfig> {
    load_config_at(&config_path())
}
fn load_config_at(path: &Path) -> Option<AppConfig> {
    serde_json::from_slice(&fs::read(path).ok()?).ok()
}

impl AppConfig {
    fn recent_paths(self) -> Vec<PathBuf> {
        // Backfill only legacy configs; an explicitly emptied list stays empty.
        self.recent_repositories.unwrap_or_else(|| {
            if has_repository_markers(&self.repository) {
                vec![self.repository]
            } else {
                Vec::new()
            }
        })
    }
}

fn remember_repository(recent: &mut Vec<PathBuf>, path: &Path) {
    recent.retain(|previous| previous != path);
    recent.insert(0, path.to_path_buf());
    recent.truncate(RECENT_REPOSITORY_LIMIT);
}

pub(crate) fn persist_config(repository: &Path, remember: bool) {
    let _ = update_repository_config(&config_path(), repository, remember, None);
}

fn update_repository_config(
    path: &Path,
    repository: &Path,
    remember: bool,
    forget: Option<&Path>,
) -> Result<(), String> {
    let mut recent = load_config_at(path)
        .map(AppConfig::recent_paths)
        .unwrap_or_default();
    if let Some(previous) = forget {
        recent.retain(|path| path != previous);
    }
    if remember {
        let canonical = fs::canonicalize(repository).unwrap_or_else(|_| repository.to_path_buf());
        recent.retain(|previous| previous != repository);
        remember_repository(&mut recent, &canonical);
    }
    let config = AppConfig {
        repository: repository.to_path_buf(),
        recent_repositories: Some(recent),
    };
    if let Some(parent) = path.parent() {
        fs::create_dir_all(parent).map_err(|_| "无法保存最近使用记录".to_string())?;
    }
    let bytes =
        serde_json::to_vec_pretty(&config).map_err(|_| "无法保存最近使用记录".to_string())?;
    atomic_write(path, &bytes).map_err(|_| "无法保存最近使用记录".to_string())
}

#[cfg(test)]
mod repository_tests;

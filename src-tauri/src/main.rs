#![cfg_attr(not(debug_assertions), windows_subsystem = "windows")]

use argon2::{Algorithm, Argon2, Block, Params, Version};
use bip39::Mnemonic;
use base64::{engine::general_purpose::STANDARD as BASE64, Engine};
use chacha20poly1305::{aead::{Aead, KeyInit}, Key, XChaCha20Poly1305, XNonce};
use chrono::Local;
use rand::{rngs::OsRng, RngCore};
use rfd::{AsyncFileDialog, FileDialog};
use serde::{Deserialize, Serialize};
use std::{time::{Duration, Instant}, collections::HashMap, fs::{self, File, OpenOptions}, io::{self, BufReader, BufWriter, Read, Write, Seek, SeekFrom}, path::{Path, PathBuf}, sync::{Arc, Mutex}, net::{TcpListener, TcpStream}};
use tauri::State;
use uuid::Uuid;
use zeroize::{Zeroize, Zeroizing};

mod file_operations;

const CHUNK_SIZE: usize = 1024 * 1024;
const FILE_MAGIC: &[u8; 8] = b"SVLT1\0\0\0";
const INDEX_MAGIC: &[u8; 8] = b"SVIX1\0\0\0";

fn fill_random(buffer: &mut [u8]) { let mut rng = OsRng; rng.fill_bytes(buffer); }

#[derive(Debug, Clone, Serialize, Deserialize)]
struct AppConfig {
    repository: PathBuf,
    #[serde(default)]
    recent_repositories: Vec<PathBuf>,
}

#[derive(Serialize)]
struct RepositoryScan {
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
#[derive(Debug, Clone, Serialize, Deserialize)] struct VaultMeta { version: u32, password_salt: Vec<u8>, recovery_salt: Vec<u8>, password_nonce: Vec<u8>, recovery_nonce: Vec<u8>, wrapped_dek_password: Vec<u8>, wrapped_dek_recovery: Vec<u8>, created_at: String }
#[derive(Debug, Clone, Serialize, Deserialize)] struct VaultEntry { id: String, name: String, parent: Option<String>, is_dir: bool, size: u64, created_at: String, storage_name: Option<String> }
#[derive(Debug, Clone, Serialize, Deserialize, Default)] struct VaultIndex { entries: Vec<VaultEntry> }

struct Backend { repository: PathBuf, meta: Option<VaultMeta>, key: Option<Zeroizing<[u8; 32]>>, index: Option<VaultIndex>, status: String, error: String, recovery_code: Option<RecoveryPhrase>, video_chunks: HashMap<String, ChunkOffsets>, http_tokens: HashMap<String,String> }
impl Backend {
    fn new() -> Self {
        let repository = load_config().map(|c| c.repository).unwrap_or_else(default_repository);
        let meta = read_meta(&repository).ok();
        Self { repository, meta, key: None, index: None, status: String::new(), error: String::new(), recovery_code: None, video_chunks: HashMap::new(), http_tokens: HashMap::new() }
    }
    fn clear_messages(&mut self) { self.status.clear(); self.error.clear(); }
    fn locked(&mut self) { if let Some(key) = self.key.as_mut() { key.zeroize(); } self.key = None; self.index = None; self.recovery_code = None; self.http_tokens.clear(); self.video_chunks.clear(); }
    fn snapshot(&self) -> UiState {
        let unlocked = self.key.is_some();
        UiState { screen: if unlocked { "vault".into() } else if self.recovery_code.is_some() { "recovery".into() } else if self.meta.is_some() { "login".into() } else { "setup".into() }, repository: self.repository.display().to_string(), unlocked, entries: self.index.as_ref().map(|i| i.entries.clone()).unwrap_or_default(), recovery_code: self.recovery_code.as_ref().map(|phrase| phrase.0.to_string()), status: self.status.clone(), error: self.error.clone() }
    }
    fn refresh_meta(&mut self) { self.meta = read_meta(&self.repository).ok(); }
    fn save_index(&self) -> Result<(), String> { save_index(&self.repository, self.index.as_ref().ok_or_else(|| "索引尚未加载".to_string())?, self.key.as_ref().ok_or_else(|| "保险箱尚未解锁".to_string())?) }
}

#[derive(Debug, Serialize)] struct UiState { screen: String, repository: String, unlocked: bool, entries: Vec<VaultEntry>, recovery_code: Option<String>, status: String, error: String }
// Kept only in memory and serialized to the requesting window once after rotation.
struct RecoveryPhrase(Zeroizing<String>);
impl Serialize for RecoveryPhrase {
    fn serialize<S: serde::Serializer>(&self, serializer: S) -> Result<S::Ok, S::Error> {
        serializer.serialize_str(self.0.as_str())
    }
}

#[derive(Debug, Serialize)] struct PreviewResult { kind: String, content: String, name: String }
#[derive(Debug, Deserialize)] struct PasswordInput { password: String, confirm: String }
#[derive(Debug, Deserialize)] struct RecoverInput { recovery: String, password: String, confirm: String }
#[derive(Debug, Deserialize)] struct ChangePasswordInput { current: String, password: String, confirm: String }

#[tauri::command] fn get_state(state: State<'_, Arc<Mutex<Backend>>>) -> UiState { state.lock().unwrap().snapshot() }

#[tauri::command]
async fn choose_repository(state: State<'_, Arc<Mutex<Backend>>>) -> Result<Option<UiState>, String> {
    let Some(directory) = AsyncFileDialog::new().set_title("选择保险箱仓库目录").pick_folder().await else {
        return Ok(None);
    };
    let path = directory.path().to_path_buf();
    let state = state.inner().clone();
    tauri::async_runtime::spawn_blocking(move || switch_repository(&state, path, false).map(Some))
        .await.map_err(|_| "无法切换仓库".to_string())?
}

#[tauri::command]
async fn open_existing_repository(path: PathBuf, state: State<'_, Arc<Mutex<Backend>>>) -> Result<UiState, String> {
    let state = state.inner().clone();
    tauri::async_runtime::spawn_blocking(move || switch_repository(&state, path, true))
        .await.map_err(|_| "无法切换仓库".to_string())?
}

fn switch_repository(state: &Arc<Mutex<Backend>>, path: PathBuf, existing_only: bool) -> Result<UiState, String> {
    let path = fs::canonicalize(path).map_err(|_| "仓库目录不可用，请确认磁盘已连接".to_string())?;
    if !path.is_dir() { return Err("请选择一个仓库目录".into()); }
    let markers = has_repository_markers(&path);
    let meta = if markers {
        Some(read_meta(&path).map_err(|_| "仓库元数据无法读取，请检查完整性和权限".to_string())?)
    } else if existing_only || path.join("vault.meta").try_exists().map_err(|e| e.to_string())?
        || path.join("index.dat").try_exists().map_err(|e| e.to_string())? {
        return Err("没有找到完整的 Stillbox 仓库，请选择包含 vault.meta 和 index.dat 的目录".into());
    } else {
        None
    };
    let mut app = state.lock().map_err(|_| "保险箱状态不可用".to_string())?;
    let same = app.repository == path || fs::canonicalize(&app.repository).ok().as_ref() == Some(&path);
    if same && app.key.is_some() { return Ok(app.snapshot()); }
    app.locked();
    app.clear_messages();
    app.repository = path;
    app.meta = meta;
    app.status = "已切换仓库".into();
    // Location choices are stored locally; only initialized repositories enter recents.
    persist_config(&app.repository, app.meta.is_some());
    Ok(app.snapshot())
}

#[tauri::command]
async fn list_recent_repositories() -> Result<Vec<String>, String> {
    tauri::async_runtime::spawn_blocking(read_recent_repositories)
        .await.map_err(|_| "无法读取最近使用的仓库".to_string())
}

fn read_recent_repositories() -> Vec<String> {
    let Some(config) = load_config() else { return Vec::new(); };
    let mut paths = config.recent_repositories;
    // Backfill the single path from older installations, without walking its tree.
    if paths.is_empty() && has_repository_markers(&config.repository) {
        remember_repository(&mut paths, &config.repository);
    }
    paths.iter().filter_map(|path| path.to_str().map(str::to_owned))
        .take(RECENT_REPOSITORY_LIMIT).collect()
}

#[tauri::command]
async fn find_repositories() -> Result<Option<RepositoryScan>, String> {
    let Some(directory) = AsyncFileDialog::new().set_title("选择要查找 Stillbox 仓库的目录").pick_folder().await else {
        return Ok(None);
    };
    let root = directory.path().to_path_buf();
    tauri::async_runtime::spawn_blocking(move || {
        scan_repositories(&root, REPOSITORY_SCAN_DEPTH, REPOSITORY_SCAN_ENTRIES,
            REPOSITORY_SCAN_MATCHES, REPOSITORY_SCAN_TIME).map(Some)
    }).await.map_err(|_| "无法完成查找".to_string())?
}

fn same_volume(root: &fs::Metadata, child: &fs::Metadata) -> bool {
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

fn is_alias(metadata: &fs::Metadata) -> bool {
    if metadata.file_type().is_symlink() { return true; }
    #[cfg(windows)]
    {
        use std::os::windows::fs::MetadataExt;
        // Do not follow junctions or mounted directories on Windows.
        metadata.file_attributes() & 0x400 != 0
    }
    #[cfg(not(windows))]
    false
}

fn has_repository_markers(path: &Path) -> bool {
    ["vault.meta", "index.dat"].iter().all(|file|
        fs::symlink_metadata(path.join(file)).is_ok_and(|metadata| metadata.is_file() && !is_alias(&metadata)))
}

fn scan_repositories(root: &Path, depth_limit: usize, entry_limit: usize,
    match_limit: usize, time_limit: Duration) -> Result<RepositoryScan, String> {
    let root = fs::canonicalize(root).map_err(|_| "无法读取选中的目录".to_string())?;
    let root_metadata = fs::metadata(&root).map_err(|_| "无法读取选中的目录".to_string())?;
    let root_children = fs::read_dir(&root).map_err(|_| "无法读取选中的目录，请检查访问权限".to_string())?;
    let mut result = RepositoryScan { root: root.to_string_lossy().into_owned(),
        repositories: Vec::new(), partial: false, inaccessible: 0 };
    if has_repository_markers(&root) {
        if let Some(path) = root.to_str() { result.repositories.push(path.to_owned()); }
    }
    let start = Instant::now();
    let mut examined = 0;
    let mut stack = vec![(0, root_children)];
    while let Some((depth, children)) = stack.last_mut() {
        let child_depth = *depth + 1;
        let Some(next) = children.next() else { stack.pop(); continue; };
        if start.elapsed() >= time_limit || examined >= entry_limit || result.repositories.len() >= match_limit {
            result.partial = true;
            break;
        }
        examined += 1;
        let entry = match next { Ok(entry) => entry, Err(_) => { result.inaccessible += 1; continue; } };
        match entry.file_type() {
            Ok(kind) if !kind.is_dir() => continue,
            Err(_) => { result.inaccessible += 1; continue; }
            _ => {}
        }
        let child = entry.path();
        let metadata = match fs::symlink_metadata(&child) {
            Ok(metadata) => metadata,
            Err(_) => { result.inaccessible += 1; continue; }
        };
        if !metadata.is_dir() || is_alias(&metadata) || !same_volume(&root_metadata, &metadata) { continue; }
        if child_depth > depth_limit { result.partial = true; continue; }
        if has_repository_markers(&child) {
            if let Some(path) = child.to_str() { result.repositories.push(path.to_owned()); }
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

#[tauri::command]
async fn initialize_vault(input: PasswordInput, state: State<'_, Arc<Mutex<Backend>>>) -> Result<UiState, String> {
    let mut app = state.lock().unwrap(); app.clear_messages();
    if input.password.chars().count() < 10 { return Err("登录密码至少需要 10 个字符".into()); }
    if input.password != input.confirm { return Err("两次输入的登录密码不一致".into()); }
    fs::create_dir_all(app.repository.join("data")).map_err(|e| format!("无法创建仓库目录：{e}"))?;
    let mut dek = Zeroizing::new([0u8; 32]); fill_random(&mut *dek);
    let _guard = lock_metadata(&app.repository)?;
    if app.repository.join("vault.meta").try_exists().map_err(|e| e.to_string())? {
        return Err("该目录已有保险箱，请重新选择仓库或解锁现有保险箱".into());
    }
    let recovery = generate_recovery_code()?;
    let mut password_salt = vec![0u8; 16]; let mut recovery_salt = vec![0u8; 16]; fill_random(&mut password_salt); fill_random(&mut recovery_salt);
    let password_key = derive_key(&input.password, &password_salt)?; let recovery_key = derive_key(recovery.0.as_str(), &recovery_salt)?;
    let (password_nonce, wrapped_dek_password) = wrap_dek(&dek, &password_key)?; let (recovery_nonce, wrapped_dek_recovery) = wrap_dek(&dek, &recovery_key)?;
    let meta = VaultMeta { version: 1, password_salt, recovery_salt, password_nonce: password_nonce.to_vec(), recovery_nonce: recovery_nonce.to_vec(), wrapped_dek_password, wrapped_dek_recovery, created_at: Local::now().to_rfc3339() };
    save_index(&app.repository, &VaultIndex::default(), &dek)?; write_meta(&app.repository, &meta)?; persist_config(&app.repository, true);
    app.meta = Some(meta); app.recovery_code = Some(recovery); app.status = "保险箱已创建。请先保存恢复码，再进入保险箱。".into(); Ok(app.snapshot())
}

#[tauri::command]
fn finish_setup(state: State<'_, Arc<Mutex<Backend>>>) -> Result<UiState, String> {
    let mut app = state.lock().unwrap(); let code = app.recovery_code.as_ref().ok_or_else(|| "恢复码已失效，请重新创建保险箱".to_string())?; let meta = read_meta(&app.repository)?;
    let dek = open_dek(code.0.as_str(), &meta, true)?; let index = load_index(&app.repository, &dek)?; app.meta = Some(meta); app.key = Some(dek); app.index = Some(index); app.recovery_code = None; app.status = "保险箱已解锁".into(); Ok(app.snapshot())
}

#[tauri::command]
async fn unlock(input: String, state: State<'_, Arc<Mutex<Backend>>>) -> Result<UiState, String> {
    eprintln!("unlock command received, password length: {}", input.chars().count());
    let mut app = state.lock().unwrap(); app.clear_messages(); let meta = read_meta(&app.repository).map_err(|_| "无法读取当前仓库元数据".to_string())?;
    let dek = open_dek(&input, &meta, false).map_err(|e| format!("解锁失败：{e}"))?; let index = load_index(&app.repository, &dek).map_err(|e| format!("解锁失败：{e}"))?;
    app.meta = Some(meta); app.key = Some(dek); app.index = Some(index); persist_config(&app.repository, true); app.status = "已安全解锁。文件内容只在需要时解密到内存。".into(); Ok(app.snapshot())
}

#[tauri::command]
async fn recover_password(input: RecoverInput, state: State<'_, Arc<Mutex<Backend>>>) -> Result<UiState, String> {
    let RecoverInput { recovery, password, confirm } = input;
    let recovery = Zeroizing::new(recovery);
    let password = Zeroizing::new(password);
    let confirm = Zeroizing::new(confirm);
    let mut app = state.lock().unwrap();
    if password.chars().count() < 10 { return Err("新密码至少需要 10 个字符".into()); }
    if *password != *confirm { return Err("两次输入的新密码不一致".into()); }
    let _guard = lock_metadata(&app.repository)?;
    // Re-read after locking so a second window cannot use a stale recovery wrapper.
    let meta = read_meta(&app.repository)?;
    let mut normalized = Zeroizing::new(String::with_capacity(recovery.len()));
    for word in recovery.split_whitespace() {
        if !normalized.is_empty() { normalized.push(' '); }
        normalized.push_str(word);
    }
    let dek = open_dek(&normalized, &meta, true)
        .map_err(|_| "恢复码错误或仓库已损坏".to_string())?;
    app.meta = Some(rewrap_password(&app.repository, meta, &dek, &password)?);
    app.clear_messages();
    app.status = "密码已重置，请使用新密码登录".into();
    Ok(app.snapshot())
}

#[tauri::command]
async fn change_password(input: ChangePasswordInput, state: State<'_, Arc<Mutex<Backend>>>) -> Result<UiState, String> {
    let ChangePasswordInput { current, password, confirm } = input;
    let current = Zeroizing::new(current);
    let password = Zeroizing::new(password);
    let confirm = Zeroizing::new(confirm);
    let mut app = state.lock().unwrap();
    if password.chars().count() < 10 { return Err("新密码至少需要 10 个字符".into()); }
    if *password != *confirm { return Err("两次输入的新密码不一致".into()); }
    let active_dek = app.key.as_ref().ok_or_else(|| "保险箱尚未解锁".to_string())?;
    let _guard = lock_metadata(&app.repository)?;
    let meta = read_meta(&app.repository)?;
    let checked_dek = open_dek(&current, &meta, false).map_err(|_| "当前密码错误".to_string())?;
    if *active_dek.as_ref() != *checked_dek.as_ref() {
        return Err("仓库已发生变化，请锁定后重新解锁".into());
    }
    app.meta = Some(rewrap_password(&app.repository, meta, active_dek, &password)?);
    app.clear_messages();
    app.status = "登录密码已更新".into();
    Ok(app.snapshot())
}

#[tauri::command]
async fn regenerate_recovery_key(state: State<'_, Arc<Mutex<Backend>>>) -> Result<RecoveryPhrase, String> {
    let state = state.inner().clone();
    tauri::async_runtime::spawn_blocking(move || {
        let mut app = state.lock().map_err(|_| "保险箱状态不可用".to_string())?;
        rotate_recovery(&mut app)
    }).await.map_err(|_| "无法完成助记词重置".to_string())?
}

fn rotate_recovery(app: &mut Backend) -> Result<RecoveryPhrase, String> {
    let dek = app.key.as_ref().ok_or_else(|| "请先解锁保险箱".to_string())?;
    let _guard = lock_metadata(&app.repository)?;
    let mut meta = read_meta(&app.repository)?;
    if app.meta.as_ref().map(|active| &active.created_at) != Some(&meta.created_at) {
        return Err("仓库已发生变化，请锁定后重新解锁".into());
    }
    let phrase = generate_recovery_code()?;
    let mut salt = vec![0u8; 16];
    OsRng.try_fill_bytes(&mut salt).map_err(|_| "无法获取安全随机数".to_string())?;
    let (nonce, wrapped) = {
        let temporary_key = derive_key(phrase.0.as_str(), &salt)?;
        wrap_dek(dek, &temporary_key)?
    }; // The temporary wrapping key is zeroized before touching disk.
    meta.recovery_salt = salt;
    meta.recovery_nonce = nonce.to_vec();
    meta.wrapped_dek_recovery = wrapped;
    write_meta(&app.repository, &meta)?;
    app.meta = Some(meta);
    Ok(phrase)
}

#[tauri::command]
fn lock(state: State<'_, Arc<Mutex<Backend>>>) -> UiState { let mut app = state.lock().unwrap(); app.locked(); app.clear_messages(); app.status = "保险箱已锁定，内存中的密钥和预览已清除".into(); app.refresh_meta(); app.snapshot() }

#[tauri::command]
fn pick_files() -> Vec<String> { FileDialog::new().set_title("选择要锁入的文件").pick_files().unwrap_or_default().into_iter().map(|p| p.display().to_string()).collect() }
#[tauri::command]
fn pick_folder() -> Option<String> { FileDialog::new().set_title("选择要锁入的文件夹").pick_folder().map(|p| p.display().to_string()) }
#[tauri::command]
fn pick_export_file(name: String) -> Option<String> { FileDialog::new().set_title("选择恢复位置").set_file_name(name).save_file().map(|p| p.display().to_string()) }
#[tauri::command]
fn pick_export_folder() -> Option<String> { FileDialog::new().set_title("选择恢复目录").pick_folder().map(|p| p.display().to_string()) }

#[tauri::command]
async fn import_paths(paths: Vec<String>, parent: Option<String>, move_originals: Option<bool>, expected_repository: Option<PathBuf>, state: State<'_, Arc<Mutex<Backend>>>) -> Result<UiState, String> {
    let state = state.inner().clone();
    tauri::async_runtime::spawn_blocking(move || {
        let mut app = state.lock().map_err(|_| "保险箱状态不可用".to_string())?;
        if expected_repository.as_ref().is_some_and(|path| path != &app.repository) {
            return Err("当前仓库已切换，请重新选择要锁入的项目".into());
        }
        let key = app.key.as_ref().ok_or_else(|| "保险箱尚未解锁".to_string())?;
        if paths.is_empty() { return Ok(app.snapshot()); }
        let move_originals = move_originals.unwrap_or(false);
        let report = file_operations::import_copies(&app.repository, &paths, parent, key, move_originals)
            .map_err(|e| format!("锁入失败，原件未被移动或删除：{e}"))?;
        app.index = Some(report.index);
        app.clear_messages();
        app.status = if move_originals {
            format!("已锁入 {} 项，{} 项原件已移到废纸篓", paths.len(), report.moved)
        } else {
            format!("已锁入 {} 项，原件仍保留在原位置", paths.len())
        };
        if !report.skipped.is_empty() {
            let summary = report.skipped.iter().take(3).cloned().collect::<Vec<_>>().join("；");
            app.error = format!("加密副本已保存，但有 {} 项原件未确认移入废纸篓。{summary}", report.skipped.len());
        }
        Ok(app.snapshot())
    }).await.map_err(|_| "无法完成锁入；原件未被移动或删除".to_string())?
}

#[tauri::command]
fn create_folder(name: String, parent: Option<String>, state: State<'_, Arc<Mutex<Backend>>>) -> Result<UiState, String> {
    let mut app = state.lock().unwrap(); app.clear_messages(); let clean = name.trim(); if clean.is_empty() { return Err("请输入文件夹名称".into()); } let mut index = app.index.clone().ok_or_else(|| "索引尚未加载".to_string())?;
    if index.entries.iter().any(|e| e.parent == parent && e.name == clean) { return Err("当前目录已有同名项目".into()); }
    index.entries.push(VaultEntry { id: Uuid::new_v4().to_string(), name: clean.to_string(), parent, is_dir: true, size: 0, created_at: Local::now().to_rfc3339(), storage_name: None }); app.index = Some(index); app.save_index()?; app.status = "文件夹已创建".into(); Ok(app.snapshot())
}

#[tauri::command]
fn move_entry(id: String, target_parent: Option<String>, state: State<'_, Arc<Mutex<Backend>>>) -> Result<UiState, String> {
    let mut app = state.lock().unwrap(); app.clear_messages();
    let mut index = app.index.clone().ok_or_else(|| "索引尚未加载".to_string())?;
    let source = index.entries.iter().find(|e| e.id == id).cloned().ok_or_else(|| "项目不存在".to_string())?;
    if target_parent.as_deref() == Some(id.as_str()) { return Err("不能移动到自身".into()); }
    if let Some(ref parent) = target_parent {
        let folder = index.entries.iter().find(|e| e.id == *parent).ok_or_else(|| "目标文件夹不存在".to_string())?;
        if !folder.is_dir { return Err("目标必须是文件夹".into()); }
        if collect_descendant_ids(&index, &source.id).contains(parent) { return Err("不能移动到自身或其子文件夹".into()); }
    }
    if index.entries.iter().any(|e| e.id != id && e.parent == target_parent && e.name == source.name) { return Err("目标文件夹已有同名项目".into()); }
    if let Some(item) = index.entries.iter_mut().find(|e| e.id == id) { item.parent = target_parent; }
    app.index = Some(index); app.save_index()?; app.status = "项目已移动".into(); Ok(app.snapshot())
}

#[tauri::command]
fn preview(id: String, state: State<'_, Arc<Mutex<Backend>>>) -> Result<PreviewResult, String> {
    let app = state.lock().unwrap(); let entry = app.index.as_ref().and_then(|i| i.entries.iter().find(|e| e.id == id)).cloned().ok_or_else(|| "项目不存在".to_string())?; if entry.is_dir { return Ok(PreviewResult { kind: "folder".into(), content: String::new(), name: entry.name }); }
    if is_video_name(&entry.name) { return Ok(PreviewResult { kind: "video".into(), content: "".into(), name: entry.name }); }
    let key = app.key.as_ref().ok_or_else(|| "保险箱尚未解锁".to_string())?; let storage = entry.storage_name.as_ref().ok_or_else(|| "存储映射缺失".to_string())?; let bytes = decrypt_file_to_memory(&app.repository.join("data").join(storage), key, 16 * 1024 * 1024)?;
    if is_text_name(&entry.name) { Ok(PreviewResult { kind: "text".into(), content: String::from_utf8_lossy(&bytes).to_string(), name: entry.name }) } else if is_image_name(&entry.name) { let mime = if entry.name.to_ascii_lowercase().ends_with("png") { "image/png" } else if entry.name.to_ascii_lowercase().ends_with("webp") { "image/webp" } else if entry.name.to_ascii_lowercase().ends_with("avif") { "image/avif" } else { "image/jpeg" }; Ok(PreviewResult { kind: "image".into(), content: format!("data:{mime};base64,{}", BASE64.encode(bytes)), name: entry.name }) } else { Ok(PreviewResult { kind: "message".into(), content: format!("此文件类型暂不提供预览（{}）", format_size(entry.size)), name: entry.name }) }
}

#[tauri::command]
async fn export_entry(id: String, target: PathBuf, state: State<'_, Arc<Mutex<Backend>>>) -> Result<UiState, String> {
    let state = state.inner().clone();
    tauri::async_runtime::spawn_blocking(move || {
        let mut app = state.lock().map_err(|_| "保险箱状态不可用".to_string())?;
        let key = app.key.as_ref().ok_or_else(|| "保险箱尚未解锁".to_string())?;
        let index = app.index.as_ref().ok_or_else(|| "索引尚未加载".to_string())?;
        let entry = index.entries.iter().find(|entry| entry.id == id).ok_or_else(|| "项目不存在".to_string())?;
        file_operations::restore(&app.repository, index, entry, &target, key)?;
        app.clear_messages();
        app.status = "已恢复到明文位置，请注意目标目录的访问权限".into();
        Ok(app.snapshot())
    }).await.map_err(|_| "无法完成恢复".to_string())?
}

#[tauri::command]
fn delete_entry(id: String, state: State<'_, Arc<Mutex<Backend>>>) -> Result<UiState, String> {
    let mut app = state.lock().unwrap(); app.clear_messages(); let mut index = app.index.clone().ok_or_else(|| "索引尚未加载".to_string())?; let entry = index.entries.iter().find(|e| e.id == id).cloned().ok_or_else(|| "项目不存在".to_string())?; let ids = collect_descendant_ids(&index, &entry.id);
    for remove_id in ids.iter().rev() { if let Some(item) = index.entries.iter().find(|e| &e.id == remove_id) { if let Some(storage) = &item.storage_name { let _ = secure_delete_file(&app.repository.join("data").join(storage)); } } } index.entries.retain(|e| !ids.contains(&e.id)); app.index = Some(index); app.save_index()?; app.status = "已删除选中项目及其内容".into(); Ok(app.snapshot())
}

fn rewrap_password(repository: &Path, mut meta: VaultMeta, dek: &[u8; 32], password: &str) -> Result<VaultMeta, String> {
    let mut salt = vec![0u8; 16];
    fill_random(&mut salt);
    let (nonce, wrapped) = {
        let key = derive_key(password, &salt)?;
        wrap_dek(dek, &key)?
    };
    meta.password_salt = salt;
    meta.password_nonce = nonce.to_vec();
    meta.wrapped_dek_password = wrapped;
    write_meta(repository, &meta)?;
    Ok(meta)
}

fn default_repository() -> PathBuf { dirs::home_dir().unwrap_or_else(|| PathBuf::from(".")).join("SecretVault") }
fn config_path() -> PathBuf { dirs::config_dir().unwrap_or_else(|| PathBuf::from(".")).join("secret_vault").join("config.json") }
fn load_config() -> Option<AppConfig> { serde_json::from_slice(&fs::read(config_path()).ok()?).ok() }
fn remember_repository(recent: &mut Vec<PathBuf>, path: &Path) {
    recent.retain(|previous| previous != path);
    recent.insert(0, path.to_path_buf());
    recent.truncate(RECENT_REPOSITORY_LIMIT);
}

fn persist_config(repository: &Path, remember: bool) {
    let path = config_path();
    let mut recent = Vec::new();
    if let Some(config) = load_config() {
        recent = config.recent_repositories;
        if recent.is_empty() && has_repository_markers(&config.repository) {
            remember_repository(&mut recent, &config.repository);
        }
    }
    if remember {
        let canonical = fs::canonicalize(repository).unwrap_or_else(|_| repository.to_path_buf());
        recent.retain(|previous| previous != repository);
        remember_repository(&mut recent, &canonical);
    }
    let config = AppConfig { repository: repository.to_path_buf(), recent_repositories: recent };
    if let Some(parent) = path.parent() {
        if fs::create_dir_all(parent).is_err() { return; }
    }
    if let Ok(bytes) = serde_json::to_vec_pretty(&config) {
        let _ = atomic_write(&path, &bytes);
    }
}
fn derive_key(password: &str, salt: &[u8]) -> Result<Zeroizing<[u8; 32]>, String> {
    let params = Params::new(64 * 1024, 3, 1, Some(32)).map_err(|e| e.to_string())?;
    let mut scratch = Zeroizing::new(vec![Block::default(); params.block_count()]);
    let argon = Argon2::new(Algorithm::Argon2id, Version::V0x13, params);
    let mut key = Zeroizing::new([0u8; 32]);
    argon.hash_password_into_with_memory(password.as_bytes(), salt, &mut *key, &mut *scratch)
        .map_err(|e| e.to_string())?;
    Ok(key)
}
fn wrap_dek(dek: &[u8; 32], key: &[u8; 32]) -> Result<([u8; 24], Vec<u8>), String> { let mut nonce = [0u8; 24]; fill_random(&mut nonce); let cipher = XChaCha20Poly1305::new(Key::from_slice(key)); Ok((nonce, cipher.encrypt(XNonce::from_slice(&nonce), &dek[..]).map_err(|e| e.to_string())?)) }
fn open_dek(secret: &str, meta: &VaultMeta, recovery: bool) -> Result<Zeroizing<[u8; 32]>, String> { let (salt, nonce, wrapped) = if recovery { (&meta.recovery_salt, &meta.recovery_nonce, &meta.wrapped_dek_recovery) } else { (&meta.password_salt, &meta.password_nonce, &meta.wrapped_dek_password) }; if nonce.len() != 24 { return Err("无效的随机数长度".into()); } let credential = if recovery { secret.trim() } else { secret }; let key = derive_key(credential, salt)?; let cipher = XChaCha20Poly1305::new(Key::from_slice(&*key)); let mut plain = cipher.decrypt(XNonce::from_slice(nonce), wrapped.as_ref()).map_err(|_| "凭据校验失败".to_string())?; if plain.len() != 32 { plain.zeroize(); return Err("DEK 长度无效".into()); } let mut dek = Zeroizing::new([0u8; 32]); dek.copy_from_slice(&plain); plain.zeroize(); Ok(dek) }
fn lock_metadata(repo: &Path) -> Result<File, String> {
    // Lock a stable sidecar, not the file inode which gets replaced on commit.
    let guard = OpenOptions::new().create(true).read(true).write(true).truncate(false)
        .open(repo.join(".vault-meta.lock")).map_err(|e| e.to_string())?;
    guard.lock().map_err(|e| e.to_string())?;
    Ok(guard)
}

fn write_meta(repo: &Path, meta: &VaultMeta) -> Result<(), String> {
    let bytes = serde_json::to_vec_pretty(meta).map_err(|e| e.to_string())?;
    atomic_write(&repo.join("vault.meta"), &bytes)
}

fn atomic_write(path: &Path, bytes: &[u8]) -> Result<(), String> {
    let repo = path.parent().ok_or_else(|| "无效的保存路径".to_string())?;
    let tmp = repo.join(format!(".stillbox-write-{}.tmp", Uuid::new_v4()));
    let mut options = OpenOptions::new();
    options.write(true).create_new(true);
    #[cfg(unix)]
    {
        use std::os::unix::fs::OpenOptionsExt;
        options.mode(0o600);
    }
    let mut file = options.open(&tmp).map_err(|e| e.to_string())?;
    let result = (|| -> io::Result<()> {
        file.write_all(bytes)?;
        file.sync_all()?;
        drop(file);
        fs::rename(&tmp, path)
    })();
    if let Err(error) = result {
        let _ = fs::remove_file(&tmp);
        return Err(format!("无法保存：{error}"));
    }
    // Rename is the commit point. Never report an ordinary failure after it:
    // the calling window must still receive the now-active phrase.
    file_operations::sync_directory(repo);
    Ok(())
}
fn read_meta(repo: &Path) -> Result<VaultMeta, String> { serde_json::from_slice(&fs::read(repo.join("vault.meta")).map_err(|e| e.to_string())?).map_err(|e| e.to_string()) }
fn encrypt_blob(data: &[u8], key: &[u8; 32], magic: &[u8; 8]) -> Result<Vec<u8>, String> { let mut nonce = [0u8; 24]; fill_random(&mut nonce); let cipher = XChaCha20Poly1305::new(Key::from_slice(key)); let ciphertext = cipher.encrypt(XNonce::from_slice(&nonce), data).map_err(|e| e.to_string())?; let mut out = Vec::with_capacity(40 + ciphertext.len()); out.extend_from_slice(magic); out.extend_from_slice(&nonce); out.extend_from_slice(&(data.len() as u64).to_le_bytes()); out.extend_from_slice(&ciphertext); Ok(out) }
fn decrypt_blob(data: &[u8], key: &[u8; 32], magic: &[u8; 8]) -> Result<Vec<u8>, String> { if data.len() < 40 || &data[..8] != magic { return Err("加密索引格式无效".into()); } let expected = u64::from_le_bytes(data[32..40].try_into().unwrap()) as usize; let cipher = XChaCha20Poly1305::new(Key::from_slice(key)); let plain = cipher.decrypt(XNonce::from_slice(&data[8..32]), &data[40..]).map_err(|_| "索引认证失败或密钥错误".to_string())?; if plain.len() != expected { return Err("索引长度校验失败".into()); } Ok(plain) }
fn save_index(repo: &Path, index: &VaultIndex, key: &[u8; 32]) -> Result<(), String> { atomic_write(&repo.join("index.dat"), &encrypt_blob(&serde_json::to_vec(index).map_err(|e| e.to_string())?, key, INDEX_MAGIC)?) }
fn load_index(repo: &Path, key: &[u8; 32]) -> Result<VaultIndex, String> { let mut plain = decrypt_blob(&fs::read(repo.join("index.dat")).map_err(|e| e.to_string())?, key, INDEX_MAGIC)?; let out = serde_json::from_slice(&plain).map_err(|e| e.to_string()); plain.zeroize(); out }


fn encrypt_file(source: &Path, target: &Path, key: &[u8; 32]) -> Result<u64, String> { let mut reader = BufReader::new(File::open(source).map_err(|e| e.to_string())?); let mut writer = BufWriter::new(File::create(target).map_err(|e| e.to_string())?); writer.write_all(FILE_MAGIC).map_err(|e| e.to_string())?; let cipher = XChaCha20Poly1305::new(Key::from_slice(key)); let mut buffer = Zeroizing::new(vec![0u8; CHUNK_SIZE]); let mut total = 0; loop { let n = reader.read(&mut buffer).map_err(|e| e.to_string())?; if n == 0 { break; } let mut nonce = [0u8; 24]; fill_random(&mut nonce); let encrypted = cipher.encrypt(XNonce::from_slice(&nonce), &buffer[..n]).map_err(|e| e.to_string())?; writer.write_all(&(n as u32).to_le_bytes()).map_err(|e| e.to_string())?; writer.write_all(&nonce).map_err(|e| e.to_string())?; writer.write_all(&(encrypted.len() as u32).to_le_bytes()).map_err(|e| e.to_string())?; writer.write_all(&encrypted).map_err(|e| e.to_string())?; total += n as u64; } writer.flush().map_err(|e| e.to_string())?; writer.into_inner().map_err(|e| e.to_string())?.sync_all().map_err(|e| e.to_string())?; Ok(total) }
fn decrypt_file_to_memory(source: &Path, key: &[u8; 32], max_size: usize) -> Result<Vec<u8>, String> { let mut reader = BufReader::new(File::open(source).map_err(|e| e.to_string())?); let mut magic = [0u8; 8]; reader.read_exact(&mut magic).map_err(|e| e.to_string())?; if &magic != FILE_MAGIC { return Err("文件格式无效".into()); } let cipher = XChaCha20Poly1305::new(Key::from_slice(key)); let mut output = Vec::new(); loop { let mut len = [0u8; 4]; match reader.read_exact(&mut len) { Ok(()) => {}, Err(e) if e.kind() == io::ErrorKind::UnexpectedEof => break, Err(e) => return Err(e.to_string()) }; let plain_len = u32::from_le_bytes(len) as usize; let mut nonce = [0u8; 24]; reader.read_exact(&mut nonce).map_err(|e| e.to_string())?; reader.read_exact(&mut len).map_err(|e| e.to_string())?; let cipher_len = u32::from_le_bytes(len) as usize; if plain_len > CHUNK_SIZE || cipher_len < plain_len || cipher_len > CHUNK_SIZE + 16 { return Err("文件块长度非法".into()); } let encrypted = { let mut b = vec![0u8; cipher_len]; reader.read_exact(&mut b).map_err(|e| e.to_string())?; b }; let plain = cipher.decrypt(XNonce::from_slice(&nonce), encrypted.as_ref()).map_err(|_| "文件认证失败或密钥错误".to_string())?; if plain.len() != plain_len || output.len().saturating_add(plain.len()) > max_size { return Err("文件过大或文件块校验失败".into()); } output.extend_from_slice(&plain); } Ok(output) }

fn secure_delete_file(path: &Path) -> Result<(), String> { if !path.is_file() { return Ok(()); } let len = fs::metadata(path).map_err(|e| e.to_string())?.len(); let mut file = OpenOptions::new().write(true).open(path).map_err(|e| e.to_string())?; let mut remaining = len; let mut buffer = vec![0u8; 1024 * 1024]; while remaining > 0 { fill_random(&mut buffer); let n = remaining.min(buffer.len() as u64) as usize; file.write_all(&buffer[..n]).map_err(|e| e.to_string())?; remaining -= n as u64; } file.sync_all().map_err(|e| e.to_string())?; drop(file); fs::remove_file(path).map_err(|e| e.to_string()) }
fn collect_descendant_ids(index: &VaultIndex, root: &str) -> Vec<String> { let mut ids = vec![root.to_string()]; let mut changed = true; while changed { changed = false; for e in &index.entries { if let Some(parent) = &e.parent { if ids.contains(parent) && !ids.contains(&e.id) { ids.push(e.id.clone()); changed = true; } } } } ids }
fn generate_recovery_code() -> Result<RecoveryPhrase, String> {
    let mut entropy = Zeroizing::new([0u8; 16]);
    OsRng.try_fill_bytes(&mut *entropy).map_err(|_| "无法获取安全随机数".to_string())?;
    let mnemonic = Mnemonic::from_entropy(&*entropy).map_err(|_| "无法生成恢复助记词".to_string())?;
    Ok(RecoveryPhrase(Zeroizing::new(mnemonic.to_string())))
}
fn is_text_name(name: &str) -> bool { matches!(Path::new(name).extension().and_then(|s| s.to_str()).map(|s| s.to_ascii_lowercase()).as_deref(), Some("txt"|"md"|"json"|"rs"|"log"|"toml"|"yaml"|"yml"|"xml"|"csv"|"html"|"css"|"js"|"ts"|"jsx"|"tsx"|"sql"|"ini"|"conf")) }
fn is_video_name(name: &str) -> bool { matches!(Path::new(name).extension().and_then(|s| s.to_str()).map(|s| s.to_ascii_lowercase()).as_deref(), Some("mp4"|"webm")) }

fn is_image_name(name: &str) -> bool { matches!(Path::new(name).extension().and_then(|s| s.to_str()).map(|s| s.to_ascii_lowercase()).as_deref(), Some("png"|"jpg"|"jpeg"|"webp"|"avif")) }
fn format_size(size: u64) -> String { if size < 1024 { format!("{size} B") } else if size < 1024*1024 { format!("{:.1} KB", size as f64/1024.0) } else if size < 1024*1024*1024 { format!("{:.1} MB", size as f64/1024.0/1024.0) } else { format!("{:.1} GB", size as f64/1024.0/1024.0/1024.0) } }


const VIDEO_TIMEOUT: std::time::Duration = std::time::Duration::from_secs(5);
type ChunkOffsets = Arc<Vec<(u64, u64, u32)>>;

fn video_meta(app: &Backend, id: &str) -> Option<(u64, &'static str, PathBuf)> {
    if app.key.is_none() { return None; }
    let entry = app.index.as_ref()?.entries.iter().find(|e| e.id == id && !e.is_dir)?;
    let ext = Path::new(&entry.name).extension()?.to_str()?;
    let mime = if ext.eq_ignore_ascii_case("mp4") { "video/mp4" }
        else if ext.eq_ignore_ascii_case("webm") { "video/webm" } else { return None };
    let storage = Uuid::parse_str(entry.storage_name.as_ref()?).ok()?.to_string();
    Some((entry.size, mime, app.repository.join("data").join(storage)))
}

fn video_range(value: &str, total: u64) -> Option<(u64, u64)> {
    let (unit, range) = value.split_once('=')?;
    if !unit.eq_ignore_ascii_case("bytes") || total == 0 { return None; }
    let (a,b) = range.split_once('-')?;
    let parse = |s: &str| s.bytes().all(|v| v.is_ascii_digit()).then(|| s.parse::<u64>().ok()).flatten();
    if a.is_empty() {
        let n = parse(b)?;
        return (n > 0).then(|| (total.saturating_sub(n), total - 1));
    }
    let start = parse(a)?;
    let end = if b.is_empty() { total - 1 } else { parse(b)?.min(total - 1) };
    (start <= end).then_some((start, end))
}

fn video_offsets(file: &mut File, total: u64) -> io::Result<ChunkOffsets> {
    let invalid = || io::Error::new(io::ErrorKind::InvalidData, "invalid video storage");
    let len = file.metadata()?.len();
    let mut magic = [0; 8];
    file.read_exact(&mut magic)?;
    if &magic != FILE_MAGIC { return Err(invalid()); }
    let mut chunks = Vec::new();
    let (mut position, mut plain) = (8u64, 0u64);
    let mut header = [0; 32];
    while position < len {
        file.read_exact(&mut header)?;
        let n = u32::from_le_bytes(header[..4].try_into().unwrap());
        let cipher_len = u32::from_le_bytes(header[28..].try_into().unwrap());
        if n == 0 || n as usize > CHUNK_SIZE || cipher_len != n + 16 { return Err(invalid()); }
        chunks.push((position,plain,n));
        plain = plain.checked_add(n as u64).filter(|p| *p <= total).ok_or_else(invalid)?;
        position = position.checked_add(32 + cipher_len as u64).filter(|p| *p <= len).ok_or_else(invalid)?;
        file.seek(SeekFrom::Start(position))?;
    }
    if plain != total { return Err(invalid()); }
    Ok(Arc::new(chunks))
}

fn video_reply(stream: &mut TcpStream, status: &str, headers: &str, size: u64) -> io::Result<()> {
    write!(stream, "HTTP/1.1 {status}\r\nConnection: close\r\nCache-Control: no-store\r\nContent-Length: {size}\r\n{headers}\r\n")
}

fn serve_http_video(mut stream: TcpStream, state: &Arc<Mutex<Backend>>, id: &str, token: &str, port: u16) -> io::Result<()> {
    use std::io::BufRead;
    stream.set_nonblocking(false)?;
    stream.set_read_timeout(Some(VIDEO_TIMEOUT))?;
    stream.set_write_timeout(Some(VIDEO_TIMEOUT))?;
    let started = std::time::Instant::now();
    let mut head = Vec::new();
    let mut reader = BufReader::new(&stream).take(8192);
    while !head.ends_with(b"\r\n\r\n") {
        if started.elapsed() >= VIDEO_TIMEOUT || reader.read_until(b'\n', &mut head)? == 0 { break; }
    }
    let mut headers = [httparse::EMPTY_HEADER; 32];
    let mut req = httparse::Request::new(&mut headers);
    if !matches!(req.parse(&head), Ok(httparse::Status::Complete(_))) {
        return video_reply(&mut stream,"400 Bad Request","",0);
    }
    let method = req.method.unwrap_or_default();
    if !matches!(method,"GET"|"HEAD") {
        return video_reply(&mut stream,"405 Method Not Allowed","Allow: GET, HEAD\r\n",0);
    }
    let expected = format!("/video/{id}?token={token}");
    let host = format!("127.0.0.1:{port}");
    let request_host = req.headers.iter().find(|h| h.name.eq_ignore_ascii_case("host")).map(|h| h.value);
    if req.path != Some(expected.as_str()) || request_host != Some(host.as_bytes()) {
        return video_reply(&mut stream,"403 Forbidden","",0);
    }
    let (total,mime,path) = {
        let app = state.lock().unwrap();
        if app.http_tokens.get(token).map(String::as_str) != Some(id) {
            return video_reply(&mut stream,"403 Forbidden","",0);
        }
        match video_meta(&app,id) {
            Some(meta) => meta,
            None => return video_reply(&mut stream,"404 Not Found","",0),
        }
    };
    let range = req.headers.iter().find(|h| h.name.eq_ignore_ascii_case("range"));
    let (start,end,partial) = match range {
        Some(h) => match std::str::from_utf8(h.value).ok().and_then(|v| video_range(v,total)) {
            Some((a,b)) => (a,b,true),
            None => return video_reply(&mut stream,"416 Range Not Satisfiable",&format!("Content-Range: bytes */{total}\r\nAccept-Ranges: bytes\r\n"),0),
        },
        None => (0,total.saturating_sub(1),false),
    };
    let mut response = format!("Content-Type: {mime}\r\nAccept-Ranges: bytes\r\nX-Content-Type-Options: nosniff\r\n");
    if partial { response.push_str(&format!("Content-Range: bytes {start}-{end}/{total}\r\n")); }
    let status = if partial { "206 Partial Content" } else { "200 OK" };
    let size = if partial { end-start+1 } else { total };
    if method == "HEAD" || size == 0 { return video_reply(&mut stream,status,&response,size); }

    let mut file = File::open(path)?;
    let cached = state.lock().unwrap().video_chunks.get(id).cloned();
    let offsets = if let Some(offsets) = cached { offsets } else {
        let offsets = video_offsets(&mut file,total)?;
        let mut app = state.lock().unwrap();
        if app.http_tokens.get(token).map(String::as_str) != Some(id) {
            return video_reply(&mut stream,"403 Forbidden","",0);
        }
        if app.video_chunks.len() >= 8 { app.video_chunks.clear(); }
        app.video_chunks.insert(id.to_owned(),offsets.clone());
        offsets
    };
    video_reply(&mut stream,status,&response,size)?;
    let first = offsets.partition_point(|&(_, offset, n)| offset + u64::from(n) <= start);
    for &(position,offset,n) in &offsets[first..] {
        if offset > end { break; }
        file.seek(SeekFrom::Start(position))?;
        let mut header = [0u8; 32];
        file.read_exact(&mut header)?;
        let cipher_len = u32::from_le_bytes(header[28..].try_into().unwrap());
        if u32::from_le_bytes(header[..4].try_into().unwrap()) != n || cipher_len != n + 16 {
            return Err(io::Error::new(io::ErrorKind::InvalidData,"invalid video chunk"));
        }
        let mut encrypted = vec![0;cipher_len as usize];
        file.read_exact(&mut encrypted)?;
        let plain = {
            let app = state.lock().unwrap();
            if app.http_tokens.get(token).map(String::as_str) != Some(id) { return Ok(()); }
            let Some(key) = app.key.as_ref() else { return Ok(()) };
            let cipher = XChaCha20Poly1305::new(Key::from_slice(&**key));
            Zeroizing::new(cipher.decrypt(XNonce::from_slice(&header[4..28]), encrypted.as_ref())
                .map_err(|_|io::Error::new(io::ErrorKind::InvalidData,"video authentication failed"))?)
        };
        let from = start.saturating_sub(offset) as usize;
        let to = (end.min(offset+u64::from(n)-1)-offset+1) as usize;
        if state.lock().unwrap().http_tokens.get(token).map(String::as_str) != Some(id) { return Ok(()); }
        stream.write_all(&plain[from..to])?;
    }
    Ok(())
}

fn start_video(id: String, shared: &Arc<Mutex<Backend>>) -> Result<String, String> {
    let listener = TcpListener::bind("127.0.0.1:0").map_err(|e| e.to_string())?;
    listener.set_nonblocking(true).map_err(|e| e.to_string())?;
    let port = listener.local_addr().map_err(|e| e.to_string())?.port();
    let mut random = [0;24];
    fill_random(&mut random);
    let token = base64::engine::general_purpose::URL_SAFE_NO_PAD.encode(random);
    {
        let mut app = shared.lock().unwrap();
        if video_meta(&app,&id).is_none() { return Err("视频不存在或保险箱未解锁".into()); }
        if app.http_tokens.len() >= 4 { return Err("请关闭其他正在预览的视频".into()); }
        app.http_tokens.insert(token.clone(),id.clone());
    }
    let url = format!("http://127.0.0.1:{port}/video/{id}?token={token}");
    let state = Arc::downgrade(shared);
    std::thread::spawn(move || {
        use std::sync::atomic::{AtomicUsize,Ordering};
        let workers = Arc::new(AtomicUsize::new(0));
        let mut last = std::time::Instant::now();
        loop {
            let Some(state) = state.upgrade() else { break };
            if !state.lock().unwrap().http_tokens.contains_key(&token) { break; }
            if workers.load(Ordering::Relaxed) == 0 && last.elapsed().as_secs() >= 600 {
                state.lock().unwrap().http_tokens.remove(&token);
                break;
            }
            match listener.accept() {
                Ok((stream,_)) => {
                    last = std::time::Instant::now();
                    if workers.load(Ordering::Relaxed) >= 4 { continue; }
                    workers.fetch_add(1,Ordering::Relaxed);
                    let (id,token,workers) = (id.clone(),token.clone(),workers.clone());
                    std::thread::spawn(move || {
                        let _ = serve_http_video(stream,&state,&id,&token,port);
                        workers.fetch_sub(1,Ordering::Relaxed);
                    });
                }
                Err(e) if e.kind() == io::ErrorKind::WouldBlock => std::thread::sleep(std::time::Duration::from_millis(5)),
                Err(_) => { state.lock().unwrap().http_tokens.remove(&token); break; }
            }
        }
    });
    Ok(url)
}

#[tauri::command]
fn get_video_url(id: String, state: State<'_, Arc<Mutex<Backend>>>) -> Result<String,String> {
    start_video(id,state.inner())
}

#[tauri::command]
fn close_video_url(url: String, state: State<'_, Arc<Mutex<Backend>>>) {
    if let Some((_,token)) = url.rsplit_once("?token=") {
        state.lock().unwrap().http_tokens.remove(token);
    }
}

fn main() {
    tauri::Builder::default().manage(Arc::new(Mutex::new(Backend::new())))
        .invoke_handler(tauri::generate_handler![get_state, choose_repository, list_recent_repositories, find_repositories, open_existing_repository, initialize_vault, finish_setup, unlock, recover_password, change_password, regenerate_recovery_key, lock, pick_files, pick_folder, pick_export_file, pick_export_folder, import_paths, create_folder, move_entry, preview, export_entry, delete_entry, get_video_url, close_video_url])
        .run(tauri::generate_context!()).expect("启动 Stillbox 失败");
}

#[cfg(test)]
mod repository_tests {
    use super::*;

    struct TempTree(PathBuf);
    impl TempTree {
        fn new() -> Self {
            let path = std::env::temp_dir().join(format!("stillbox-scan-{}", Uuid::new_v4()));
            fs::create_dir(&path).unwrap();
            Self(path)
        }
    }
    impl Drop for TempTree {
        fn drop(&mut self) { let _ = fs::remove_dir_all(&self.0); }
    }

    fn mark(path: &Path) {
        fs::create_dir_all(path).unwrap();
        // Deliberately not real vault content: discovery checks names and types only.
        fs::write(path.join("vault.meta"), b"marker only").unwrap();
        fs::write(path.join("index.dat"), b"marker only").unwrap();
    }

    #[test]
    fn includes_selected_folder_and_nested_vaults_but_not_single_marker_dirs() {
        let tree = TempTree::new();
        let nested = tree.0.join("文稿").join("资料");
        let incomplete = tree.0.join("不完整");
        mark(&tree.0);
        mark(&nested);
        fs::create_dir(&incomplete).unwrap();
        fs::write(incomplete.join("vault.meta"), b"x").unwrap();
        let result = scan_repositories(&tree.0, 5, 200, 10, Duration::from_secs(2)).unwrap();
        let root = fs::canonicalize(&tree.0).unwrap();
        assert_eq!(result.repositories, vec![root.display().to_string(), root.join("文稿").join("资料").display().to_string()]);
        assert!(!result.partial);
    }

    #[cfg(unix)]
    #[test]
    fn skips_aliases_to_vaults_and_linked_marker_files() {
        let tree = TempTree::new();
        let external = TempTree::new();
        mark(&external.0);
        std::os::unix::fs::symlink(&external.0, tree.0.join("alias")).unwrap();
        let mixed = tree.0.join("mixed");
        fs::create_dir(&mixed).unwrap();
        std::os::unix::fs::symlink(external.0.join("vault.meta"), mixed.join("vault.meta")).unwrap();
        fs::write(mixed.join("index.dat"), b"x").unwrap();
        let result = scan_repositories(&tree.0, 5, 100, 10, Duration::from_secs(2)).unwrap();
        assert!(result.repositories.is_empty());
        assert!(!result.partial);
    }

    #[test]
    fn reports_partial_results_for_traversal_limits() {
        let tree = TempTree::new();
        mark(&tree.0.join("one").join("two"));
        let result = scan_repositories(&tree.0, 1, 50, 10, Duration::from_secs(2)).unwrap();
        assert!(result.repositories.is_empty());
        assert!(result.partial);
        let result = scan_repositories(&tree.0, 8, 0, 10, Duration::from_secs(2)).unwrap();
        assert!(result.partial);
    }

    #[test]
    fn reads_legacy_config_and_keeps_recent_paths_unique_and_bounded() {
        let config: AppConfig = serde_json::from_str(r#"{"repository":"/old"}"#).unwrap();
        assert!(config.recent_repositories.is_empty());
        let mut recent = Vec::new();
        for n in 0..12 {
            remember_repository(&mut recent, &PathBuf::from(format!("vault{n}")));
        }
        remember_repository(&mut recent, Path::new("vault5"));
        assert_eq!(recent.len(), RECENT_REPOSITORY_LIMIT);
        assert_eq!(recent[0], PathBuf::from("vault5"));
        assert_eq!(recent.iter().filter(|path| path.as_path() == Path::new("vault5")).count(), 1);
    }
}

#[cfg(test)]
mod recovery_tests {
    use super::*;

    const PASSWORD: &str = "fixture password only";
    const OLD_CODE: &str = "amber candle cedar cloud coral dawn dove earth feather maple mint pearl";

    struct Fixture(PathBuf);
    impl Drop for Fixture {
        fn drop(&mut self) { let _ = fs::remove_dir_all(&self.0); }
    }

    fn fixture() -> (Fixture, Backend) {
        let repo = std::env::temp_dir().join(format!("secretvault-recovery-{}",Uuid::new_v4()));
        fs::create_dir_all(repo.join("data")).unwrap();
        let cleanup = Fixture(repo.clone());
        let dek = Zeroizing::new([23u8; 32]);
        let password_salt = vec![31u8; 16];
        let recovery_salt = vec![61u8; 16];
        let (password_nonce, wrapped_dek_password) = wrap_dek(&dek, &derive_key(PASSWORD, &password_salt).unwrap()).unwrap();
        let (recovery_nonce, wrapped_dek_recovery) = wrap_dek(&dek, &derive_key(OLD_CODE, &recovery_salt).unwrap()).unwrap();
        let meta = VaultMeta { version: 1, password_salt, recovery_salt, password_nonce: password_nonce.to_vec(),
            recovery_nonce: recovery_nonce.to_vec(), wrapped_dek_password, wrapped_dek_recovery, created_at: "recovery test fixture".into() };
        let index = VaultIndex::default();
        save_index(&repo, &index, &dek).unwrap();
        write_meta(&repo, &meta).unwrap();
        let sample = repo.join("test-input");
        fs::write(&sample, b"test payload").unwrap();
        encrypt_file(&sample, &repo.join("data").join("fixture"), &dek).unwrap();
        let app = Backend { repository: repo, meta: Some(meta), key: Some(dek), index: Some(index),
            status: String::new(), error: String::new(), recovery_code: None,
            video_chunks: HashMap::new(), http_tokens: HashMap::new() };
        (cleanup, app)
    }

    #[test]
    fn rotation_replaces_only_recovery_wrapper_and_invalidates_old_phrase() {
        let (_cleanup, mut app) = fixture();
        let repo = app.repository.clone();
        let original = read_meta(&repo).unwrap();
        assert!(open_dek(OLD_CODE, &original, true).is_ok());
        let index_before = fs::read(repo.join("index.dat")).unwrap();
        let blob = repo.join("data").join("fixture");
        let blob_before = fs::read(&blob).unwrap();

        let phrase = rotate_recovery(&mut app).unwrap();
        assert_eq!(Mnemonic::parse(phrase.0.as_str()).unwrap().word_count(), 12);
        let persisted = read_meta(&repo).unwrap();
        assert_eq!(persisted.version, original.version);
        assert_eq!(persisted.created_at, original.created_at);
        assert_eq!(persisted.password_nonce, original.password_nonce);
        assert_eq!(persisted.password_salt, original.password_salt);
        assert_eq!(persisted.wrapped_dek_password, original.wrapped_dek_password);
        assert_ne!(persisted.recovery_salt, original.recovery_salt);
        assert_ne!(persisted.recovery_nonce, original.recovery_nonce);
        assert_ne!(persisted.wrapped_dek_recovery, original.wrapped_dek_recovery);
        assert_eq!(&*open_dek(PASSWORD, &persisted, false).unwrap(), &**app.key.as_ref().unwrap());
        assert_eq!(&*open_dek(phrase.0.as_str(), &persisted, true).unwrap(), &**app.key.as_ref().unwrap());
        assert!(open_dek(OLD_CODE, &persisted, true).is_err());
        assert!(app.snapshot().recovery_code.is_none());
        assert_eq!(index_before, fs::read(repo.join("index.dat")).unwrap());
        assert_eq!(blob_before, fs::read(blob).unwrap());
    }

    #[test]
    fn locked_vault_cannot_rotate_or_modify_metadata() {
        let (_cleanup, mut app) = fixture();
        let path = app.repository.join("vault.meta");
        let before = fs::read(&path).unwrap();
        app.locked();
        assert!(rotate_recovery(&mut app).is_err());
        assert_eq!(fs::read(path).unwrap(), before);
    }

    #[test]
    fn rotation_does_not_overwrite_a_more_recent_password_wrapper() {
        let (_cleanup, mut app) = fixture();
        let new_password = "fixture newer password";
        let latest = {
            let _guard = lock_metadata(&app.repository).unwrap();
            let disk = read_meta(&app.repository).unwrap();
            rewrap_password(&app.repository, disk, app.key.as_ref().unwrap(), new_password).unwrap()
        };
        // app.meta still contains the older password wrapper.
        let _phrase = rotate_recovery(&mut app).unwrap();
        let persisted = read_meta(&app.repository).unwrap();
        assert_eq!(persisted.wrapped_dek_password, latest.wrapped_dek_password);
        assert!(open_dek(new_password, &persisted, false).is_ok());
    }

    #[test]
    fn a_failed_atomic_replace_cleans_the_temp_file() {
        let (_cleanup, app) = fixture();
        let other = app.repository.join("blocked");
        let destination = other.join("vault.meta");
        fs::create_dir_all(&destination).unwrap();
        fs::write(destination.join("sentinel"), b"untouched").unwrap();
        assert!(write_meta(&other, app.meta.as_ref().unwrap()).is_err());
        assert_eq!(fs::read(destination.join("sentinel")).unwrap(), b"untouched");
        assert_eq!(fs::read_dir(&other).unwrap().count(), 1);
    }
}

#[cfg(test)]
mod video_tests {
    use super::*;
    fn request(url: &str, method: &str, range: Option<&str>) -> (String,Vec<u8>) {
        let (host,path) = url.strip_prefix("http://").unwrap().split_once('/').unwrap();
        let mut socket = TcpStream::connect(host).unwrap();
        socket.set_read_timeout(Some(VIDEO_TIMEOUT)).unwrap();
        write!(socket,"{method} /{path} HTTP/1.1\r\nHost: {host}\r\n").unwrap();
        if let Some(range) = range { write!(socket,"rAnGe: {range}\r\n").unwrap(); }
        socket.write_all(b"\r\n").unwrap();
        let mut data = Vec::new();
        socket.read_to_end(&mut data).unwrap();
        let i = data.windows(4).position(|w|w==b"\r\n\r\n").unwrap()+4;
        (String::from_utf8(data[..i].to_owned()).unwrap(),data[i..].to_owned())
    }
    #[test]
    fn loopback_head_seek_full_and_lock() {
        let repo = std::env::temp_dir().join(Uuid::new_v4().to_string());
        fs::create_dir_all(repo.join("data")).unwrap();
        struct Cleanup(PathBuf);
        impl Drop for Cleanup { fn drop(&mut self) { let _ = fs::remove_dir_all(&self.0); } }
        let _cleanup = Cleanup(repo.clone());
        let id = Uuid::new_v4().to_string();
        let storage = Uuid::new_v4().to_string();
        let source = repo.join("sample.bin");
        let expected: Vec<u8> = (0..(17*CHUNK_SIZE+23)).map(|n|(n%251) as u8).collect();
        fs::write(&source,&expected).unwrap();
        let key = Zeroizing::new([42u8;32]);
        let size = encrypt_file(&source,&repo.join("data").join(&storage),&key).unwrap();
        let app = Backend { repository: repo, meta: None, key: Some(key), index: Some(VaultIndex { entries: vec![VaultEntry { id:id.clone(), name:"sample.webm".into(), parent:None, is_dir:false, size, created_at:String::new(), storage_name:Some(storage) }] }), status:String::new(), error:String::new(), recovery_code:None, video_chunks:HashMap::new(),http_tokens:HashMap::new() };
        let state = Arc::new(Mutex::new(app));
        let url = start_video(id.clone(),&state).unwrap();
        let (headers,body) = request(&url,"HEAD",None);
        assert!(headers.starts_with("HTTP/1.1 200"));
        assert!(headers.contains("Content-Type: video/webm"));
        assert!(headers.contains(&format!("Content-Length: {size}\r\n")));
        assert!(body.is_empty());
        assert!(state.lock().unwrap().video_chunks.is_empty());
        let start=CHUNK_SIZE-2;
        let end=CHUNK_SIZE+3;
        let (headers,body)=request(&url,"GET",Some(&format!("bytes={start}-{end}")));
        assert!(headers.starts_with("HTTP/1.1 206"));
        assert!(headers.contains(&format!("Content-Range: bytes {start}-{end}/{size}\r\n")));
        assert_eq!(body,&expected[start..=end]);
        let (headers,body)=request(&url,"GET",Some("bytes=-13"));
        assert!(headers.starts_with("HTTP/1.1 206"));
        assert_eq!(body,&expected[expected.len()-13..]);
        let (headers,body)=request(&url,"GET",Some(&format!("bytes={size}-")));
        assert!(headers.starts_with("HTTP/1.1 416"));
        assert!(headers.contains(&format!("Content-Range: bytes */{size}\r\n")));
        assert!(body.is_empty());
        let (headers,body)=request(&url,"GET",None);
        assert!(headers.starts_with("HTTP/1.1 200"));
        assert_eq!(body.len(),expected.len(),"full response truncated");
        assert!(body==expected,"full response differs");
        state.lock().unwrap().locked();
        let endpoint = url.strip_prefix("http://").unwrap().split('/').next().unwrap();
        for _ in 0..100 {
            if TcpStream::connect(endpoint).is_err() { return; }
            std::thread::sleep(std::time::Duration::from_millis(5));
        }
        panic!("listener still open after locking");
    }
}

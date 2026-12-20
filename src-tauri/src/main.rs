#![cfg_attr(not(debug_assertions), windows_subsystem = "windows")]

use argon2::{Algorithm, Argon2, Params, Version};
use base64::{engine::general_purpose::STANDARD as BASE64, Engine};
use chacha20poly1305::{aead::{Aead, KeyInit}, Key, XChaCha20Poly1305, XNonce};
use chrono::Local;
use rand::{seq::SliceRandom, RngCore};
use rfd::FileDialog;
use serde::{Deserialize, Serialize};
use std::{fs::{self, File, OpenOptions}, io::{self, BufReader, BufWriter, Read, Write}, path::{Path, PathBuf}, sync::Mutex};
use tauri::State;
use uuid::Uuid;
use zeroize::{Zeroize, Zeroizing};

const CHUNK_SIZE: usize = 1024 * 1024;
const FILE_MAGIC: &[u8; 8] = b"SVLT1\0\0\0";
const INDEX_MAGIC: &[u8; 8] = b"SVIX1\0\0\0";

#[derive(Debug, Clone, Serialize, Deserialize)] struct AppConfig { repository: PathBuf }
#[derive(Debug, Clone, Serialize, Deserialize)] struct VaultMeta { version: u32, password_salt: Vec<u8>, recovery_salt: Vec<u8>, password_nonce: Vec<u8>, recovery_nonce: Vec<u8>, wrapped_dek_password: Vec<u8>, wrapped_dek_recovery: Vec<u8>, created_at: String }
#[derive(Debug, Clone, Serialize, Deserialize)] struct VaultEntry { id: String, name: String, parent: Option<String>, is_dir: bool, size: u64, created_at: String, storage_name: Option<String> }
#[derive(Debug, Clone, Serialize, Deserialize, Default)] struct VaultIndex { entries: Vec<VaultEntry> }

struct Backend { repository: PathBuf, meta: Option<VaultMeta>, key: Option<Zeroizing<[u8; 32]>>, index: Option<VaultIndex>, status: String, error: String, recovery_code: Option<String> }
impl Backend {
    fn new() -> Self {
        let repository = load_config().map(|c| c.repository).unwrap_or_else(default_repository);
        let meta = read_meta(&repository).ok();
        Self { repository, meta, key: None, index: None, status: String::new(), error: String::new(), recovery_code: None }
    }
    fn clear_messages(&mut self) { self.status.clear(); self.error.clear(); }
    fn locked(&mut self) { if let Some(key) = self.key.as_mut() { key.zeroize(); } self.key = None; self.index = None; self.recovery_code = None; }
    fn snapshot(&self) -> UiState {
        let unlocked = self.key.is_some();
        UiState { screen: if unlocked { "vault".into() } else if self.recovery_code.is_some() { "recovery".into() } else if self.meta.is_some() { "login".into() } else { "setup".into() }, repository: self.repository.display().to_string(), unlocked, entries: self.index.as_ref().map(|i| i.entries.clone()).unwrap_or_default(), recovery_code: self.recovery_code.clone(), status: self.status.clone(), error: self.error.clone() }
    }
    fn refresh_meta(&mut self) { self.meta = read_meta(&self.repository).ok(); }
    fn save_index(&self) -> Result<(), String> { save_index(&self.repository, self.index.as_ref().ok_or_else(|| "索引尚未加载".to_string())?, self.key.as_ref().ok_or_else(|| "保险箱尚未解锁".to_string())?) }
}

#[derive(Debug, Serialize)] struct UiState { screen: String, repository: String, unlocked: bool, entries: Vec<VaultEntry>, recovery_code: Option<String>, status: String, error: String }
#[derive(Debug, Serialize)] struct PreviewResult { kind: String, content: String, name: String }
#[derive(Debug, Deserialize)] struct PasswordInput { password: String, confirm: String }
#[derive(Debug, Deserialize)] struct RecoverInput { recovery: String, password: String, confirm: String }
#[derive(Debug, Deserialize)] struct ChangePasswordInput { current: String, password: String, confirm: String }

#[tauri::command] fn get_state(state: State<'_, Mutex<Backend>>) -> UiState { state.lock().unwrap().snapshot() }

#[tauri::command]
fn choose_repository(state: State<'_, Mutex<Backend>>) -> UiState {
    let Some(path) = FileDialog::new().set_title("选择保险箱仓库目录").pick_folder() else { return state.lock().unwrap().snapshot() };
    let mut app = state.lock().unwrap();
    app.locked(); app.repository = path; persist_config(&app.repository); app.refresh_meta(); app.clear_messages(); app.status = format!("已切换仓库：{}", app.repository.display()); app.snapshot()
}

#[tauri::command]
async fn initialize_vault(input: PasswordInput, state: State<'_, Mutex<Backend>>) -> Result<UiState, String> {
    let mut app = state.lock().unwrap(); app.clear_messages();
    if input.password.chars().count() < 10 { return Err("登录密码至少需要 10 个字符".into()); }
    if input.password != input.confirm { return Err("两次输入的登录密码不一致".into()); }
    fs::create_dir_all(app.repository.join("data")).map_err(|e| format!("无法创建仓库目录：{e}"))?;
    let mut dek = Zeroizing::new([0u8; 32]); rand::thread_rng().fill_bytes(&mut *dek);
    let recovery = generate_recovery_code();
    let mut password_salt = vec![0u8; 16]; let mut recovery_salt = vec![0u8; 16]; rand::thread_rng().fill_bytes(&mut password_salt); rand::thread_rng().fill_bytes(&mut recovery_salt);
    let password_key = derive_key(&input.password, &password_salt)?; let recovery_key = derive_key(&recovery, &recovery_salt)?;
    let (password_nonce, wrapped_dek_password) = wrap_dek(&dek, &password_key)?; let (recovery_nonce, wrapped_dek_recovery) = wrap_dek(&dek, &recovery_key)?;
    let meta = VaultMeta { version: 1, password_salt, recovery_salt, password_nonce: password_nonce.to_vec(), recovery_nonce: recovery_nonce.to_vec(), wrapped_dek_password, wrapped_dek_recovery, created_at: Local::now().to_rfc3339() };
    write_meta(&app.repository, &meta)?; save_index(&app.repository, &VaultIndex::default(), &dek)?; persist_config(&app.repository);
    app.meta = Some(meta); app.recovery_code = Some(recovery); app.status = "保险箱已创建。请先保存恢复码，再进入保险箱。".into(); Ok(app.snapshot())
}

#[tauri::command]
fn finish_setup(state: State<'_, Mutex<Backend>>) -> Result<UiState, String> {
    let mut app = state.lock().unwrap(); let code = app.recovery_code.clone().ok_or_else(|| "恢复码已失效，请重新创建保险箱".to_string())?; let meta = app.meta.clone().ok_or_else(|| "仓库元数据不存在".to_string())?;
    let dek = open_dek(&code, &meta, true)?; let index = load_index(&app.repository, &dek)?; app.key = Some(dek); app.index = Some(index); app.recovery_code = None; app.status = "保险箱已解锁".into(); Ok(app.snapshot())
}

#[tauri::command]
async fn unlock(input: String, state: State<'_, Mutex<Backend>>) -> Result<UiState, String> {
    eprintln!("unlock command received, password length: {}", input.chars().count());
    let mut app = state.lock().unwrap(); app.clear_messages(); let meta = app.meta.clone().ok_or_else(|| "仓库元数据不存在，请先选择正确的仓库".to_string())?;
    let dek = open_dek(&input, &meta, false).map_err(|e| format!("解锁失败：{e}"))?; let index = load_index(&app.repository, &dek).map_err(|e| format!("解锁失败：{e}"))?;
    app.key = Some(dek); app.index = Some(index); app.status = "已安全解锁。文件内容只在需要时解密到内存。".into(); Ok(app.snapshot())
}

#[tauri::command]
async fn recover_password(input: RecoverInput, state: State<'_, Mutex<Backend>>) -> Result<UiState, String> {
    let mut app = state.lock().unwrap(); app.clear_messages(); if input.password.chars().count() < 10 { return Err("新密码至少需要 10 个字符".into()); } if input.password != input.confirm { return Err("两次输入的新密码不一致".into()); }
    let meta = app.meta.clone().ok_or_else(|| "仓库元数据不存在".to_string())?; let dek = open_dek(&input.recovery, &meta, true).map_err(|e| format!("恢复码错误或仓库已损坏：{e}"))?;
    rewrap_password(&mut app, &dek, &input.password)?; app.status = "密码已重置，请使用新密码登录".into(); Ok(app.snapshot())
}

#[tauri::command]
async fn change_password(input: ChangePasswordInput, state: State<'_, Mutex<Backend>>) -> Result<UiState, String> {
    let mut app = state.lock().unwrap(); app.clear_messages(); if input.password.chars().count() < 10 { return Err("新密码至少需要 10 个字符".into()); } if input.password != input.confirm { return Err("两次输入的新密码不一致".into()); }
    let meta = app.meta.clone().ok_or_else(|| "元数据缺失".to_string())?; open_dek(&input.current, &meta, false).map_err(|_| "当前密码错误".to_string())?;
    let dek = app.key.as_ref().ok_or_else(|| "保险箱尚未解锁".to_string())?; let copy = Zeroizing::new(**dek); rewrap_password(&mut app, &copy, &input.password)?; app.status = "登录密码已更新".into(); Ok(app.snapshot())
}

#[tauri::command]
fn lock(state: State<'_, Mutex<Backend>>) -> UiState { let mut app = state.lock().unwrap(); app.locked(); app.clear_messages(); app.status = "保险箱已锁定，内存中的密钥和预览已清除".into(); app.refresh_meta(); app.snapshot() }

#[tauri::command]
fn pick_files() -> Vec<String> { FileDialog::new().set_title("选择要锁入的文件").pick_files().unwrap_or_default().into_iter().map(|p| p.display().to_string()).collect() }
#[tauri::command]
fn pick_folder() -> Option<String> { FileDialog::new().set_title("选择要锁入的文件夹").pick_folder().map(|p| p.display().to_string()) }
#[tauri::command]
fn pick_export_file(name: String) -> Option<String> { FileDialog::new().set_title("选择恢复位置").set_file_name(name).save_file().map(|p| p.display().to_string()) }
#[tauri::command]
fn pick_export_folder() -> Option<String> { FileDialog::new().set_title("选择恢复目录").pick_folder().map(|p| p.display().to_string()) }

#[tauri::command]
fn import_paths(paths: Vec<String>, parent: Option<String>, state: State<'_, Mutex<Backend>>) -> Result<UiState, String> {
    let mut app = state.lock().unwrap(); app.clear_messages(); fs::create_dir_all(app.repository.join("data")).map_err(|e| format!("无法准备保险箱数据目录：{e}"))?; let key = app.key.as_ref().ok_or_else(|| "保险箱尚未解锁".to_string())?; let key = Zeroizing::new(**key); let mut index = app.index.clone().ok_or_else(|| "索引尚未加载".to_string())?; let mut done = 0;
    for raw in paths { let source = PathBuf::from(raw); if path_is_inside(&source, &app.repository) { return Err("拒绝导入仓库自身路径".into()); } let before = index.entries.len(); match import_path(&source, parent.clone(), &mut index, &app.repository, &key) { Ok(()) => done += 1, Err(e) => { for item in &index.entries[before..] { if let Some(storage) = &item.storage_name { let _ = fs::remove_file(app.repository.join("data").join(storage)); } } index.entries.truncate(before); return Err(format!("导入失败：{e}")); } } }
    app.index = Some(index); app.save_index()?; app.status = format!("已锁入 {done} 项，原位置明文已安全删除"); Ok(app.snapshot())
}

#[tauri::command]
fn create_folder(name: String, parent: Option<String>, state: State<'_, Mutex<Backend>>) -> Result<UiState, String> {
    let mut app = state.lock().unwrap(); app.clear_messages(); let clean = name.trim(); if clean.is_empty() { return Err("请输入文件夹名称".into()); } let mut index = app.index.clone().ok_or_else(|| "索引尚未加载".to_string())?;
    if index.entries.iter().any(|e| e.parent == parent && e.name == clean) { return Err("当前目录已有同名项目".into()); }
    index.entries.push(VaultEntry { id: Uuid::new_v4().to_string(), name: clean.to_string(), parent, is_dir: true, size: 0, created_at: Local::now().to_rfc3339(), storage_name: None }); app.index = Some(index); app.save_index()?; app.status = "文件夹已创建".into(); Ok(app.snapshot())
}

#[tauri::command]
fn move_entry(id: String, target_parent: Option<String>, state: State<'_, Mutex<Backend>>) -> Result<UiState, String> {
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
fn preview(id: String, state: State<'_, Mutex<Backend>>) -> Result<PreviewResult, String> {
    let app = state.lock().unwrap(); let entry = app.index.as_ref().and_then(|i| i.entries.iter().find(|e| e.id == id)).cloned().ok_or_else(|| "项目不存在".to_string())?; if entry.is_dir { return Ok(PreviewResult { kind: "folder".into(), content: String::new(), name: entry.name }); }
    let key = app.key.as_ref().ok_or_else(|| "保险箱尚未解锁".to_string())?; let storage = entry.storage_name.as_ref().ok_or_else(|| "存储映射缺失".to_string())?; let bytes = decrypt_file_to_memory(&app.repository.join("data").join(storage), key, 16 * 1024 * 1024)?;
    if is_text_name(&entry.name) { Ok(PreviewResult { kind: "text".into(), content: String::from_utf8_lossy(&bytes).to_string(), name: entry.name }) } else if is_image_name(&entry.name) { let mime = if entry.name.to_ascii_lowercase().ends_with("png") { "image/png" } else if entry.name.to_ascii_lowercase().ends_with("webp") { "image/webp" } else if entry.name.to_ascii_lowercase().ends_with("avif") { "image/avif" } else { "image/jpeg" }; Ok(PreviewResult { kind: "image".into(), content: format!("data:{mime};base64,{}", BASE64.encode(bytes)), name: entry.name }) } else { Ok(PreviewResult { kind: "message".into(), content: format!("此文件类型暂不提供预览（{}）", format_size(entry.size)), name: entry.name }) }
}

#[tauri::command]
fn export_entry(id: String, target: String, state: State<'_, Mutex<Backend>>) -> Result<UiState, String> {
    let mut app = state.lock().unwrap(); app.clear_messages(); let entry = app.index.as_ref().and_then(|i| i.entries.iter().find(|e| e.id == id)).cloned().ok_or_else(|| "项目不存在".to_string())?; let target = PathBuf::from(target);
    if entry.is_dir { fs::create_dir_all(&target).map_err(|e| e.to_string())?; export_tree(&app, &entry.id, &target)?; } else { export_file(&app, &entry, &target)?; } app.status = "已恢复到明文位置，请注意目标目录的访问权限".into(); Ok(app.snapshot())
}

#[tauri::command]
fn delete_entry(id: String, state: State<'_, Mutex<Backend>>) -> Result<UiState, String> {
    let mut app = state.lock().unwrap(); app.clear_messages(); let mut index = app.index.clone().ok_or_else(|| "索引尚未加载".to_string())?; let entry = index.entries.iter().find(|e| e.id == id).cloned().ok_or_else(|| "项目不存在".to_string())?; let ids = collect_descendant_ids(&index, &entry.id);
    for remove_id in ids.iter().rev() { if let Some(item) = index.entries.iter().find(|e| &e.id == remove_id) { if let Some(storage) = &item.storage_name { let _ = secure_delete_file(&app.repository.join("data").join(storage)); } } } index.entries.retain(|e| !ids.contains(&e.id)); app.index = Some(index); app.save_index()?; app.status = "已删除选中项目及其内容".into(); Ok(app.snapshot())
}

fn rewrap_password(app: &mut Backend, dek: &Zeroizing<[u8; 32]>, password: &str) -> Result<(), String> { let mut meta = app.meta.clone().ok_or_else(|| "仓库元数据不存在".to_string())?; let mut salt = vec![0u8; 16]; rand::thread_rng().fill_bytes(&mut salt); let key = derive_key(password, &salt)?; let (nonce, wrapped) = wrap_dek(dek, &key)?; meta.password_salt = salt; meta.password_nonce = nonce.to_vec(); meta.wrapped_dek_password = wrapped; write_meta(&app.repository, &meta)?; app.meta = Some(meta); Ok(()) }
fn export_file(app: &Backend, entry: &VaultEntry, target: &Path) -> Result<(), String> { let key = app.key.as_ref().ok_or_else(|| "保险箱尚未解锁".to_string())?; let storage = entry.storage_name.as_ref().ok_or_else(|| "存储映射缺失".to_string())?; decrypt_file_to_path(&app.repository.join("data").join(storage), target, key) }
fn export_tree(app: &Backend, parent: &str, target: &Path) -> Result<(), String> { let children: Vec<VaultEntry> = app.index.as_ref().unwrap().entries.iter().filter(|e| e.parent.as_deref() == Some(parent)).cloned().collect(); for child in children { let child_target = target.join(&child.name); if child.is_dir { fs::create_dir_all(&child_target).map_err(|e| e.to_string())?; export_tree(app, &child.id, &child_target)?; } else { export_file(app, &child, &child_target)?; } } Ok(()) }

fn default_repository() -> PathBuf { dirs::home_dir().unwrap_or_else(|| PathBuf::from(".")).join("SecretVault") }
fn config_path() -> PathBuf { dirs::config_dir().unwrap_or_else(|| PathBuf::from(".")).join("secret_vault").join("config.json") }
fn load_config() -> Option<AppConfig> { serde_json::from_slice(&fs::read(config_path()).ok()?).ok() }
fn persist_config(repository: &Path) { let path = config_path(); if let Some(parent) = path.parent() { let _ = fs::create_dir_all(parent); } let _ = fs::write(path, serde_json::to_vec_pretty(&AppConfig { repository: repository.to_path_buf() }).unwrap()); }
fn derive_key(password: &str, salt: &[u8]) -> Result<Zeroizing<[u8; 32]>, String> { let params = Params::new(64 * 1024, 3, 1, Some(32)).map_err(|e| e.to_string())?; let argon = Argon2::new(Algorithm::Argon2id, Version::V0x13, params); let mut key = Zeroizing::new([0u8; 32]); argon.hash_password_into(password.as_bytes(), salt, &mut *key).map_err(|e| e.to_string())?; Ok(key) }
fn wrap_dek(dek: &[u8; 32], key: &[u8; 32]) -> Result<([u8; 24], Vec<u8>), String> { let mut nonce = [0u8; 24]; rand::thread_rng().fill_bytes(&mut nonce); let cipher = XChaCha20Poly1305::new(Key::from_slice(key)); Ok((nonce, cipher.encrypt(XNonce::from_slice(&nonce), &dek[..]).map_err(|e| e.to_string())?)) }
fn open_dek(secret: &str, meta: &VaultMeta, recovery: bool) -> Result<Zeroizing<[u8; 32]>, String> { let (salt, nonce, wrapped) = if recovery { (&meta.recovery_salt, &meta.recovery_nonce, &meta.wrapped_dek_recovery) } else { (&meta.password_salt, &meta.password_nonce, &meta.wrapped_dek_password) }; if nonce.len() != 24 { return Err("无效的随机数长度".into()); } let credential = if recovery { secret.trim() } else { secret }; let key = derive_key(credential, salt)?; let cipher = XChaCha20Poly1305::new(Key::from_slice(&*key)); let mut plain = cipher.decrypt(XNonce::from_slice(nonce), wrapped.as_ref()).map_err(|_| "凭据校验失败".to_string())?; if plain.len() != 32 { plain.zeroize(); return Err("DEK 长度无效".into()); } let mut dek = Zeroizing::new([0u8; 32]); dek.copy_from_slice(&plain); plain.zeroize(); Ok(dek) }
fn write_meta(repo: &Path, meta: &VaultMeta) -> Result<(), String> { atomic_write(&repo.join("vault.meta"), &serde_json::to_vec_pretty(meta).map_err(|e| e.to_string())?) }
fn read_meta(repo: &Path) -> Result<VaultMeta, String> { serde_json::from_slice(&fs::read(repo.join("vault.meta")).map_err(|e| e.to_string())?).map_err(|e| e.to_string()) }
fn encrypt_blob(data: &[u8], key: &[u8; 32], magic: &[u8; 8]) -> Result<Vec<u8>, String> { let mut nonce = [0u8; 24]; rand::thread_rng().fill_bytes(&mut nonce); let cipher = XChaCha20Poly1305::new(Key::from_slice(key)); let ciphertext = cipher.encrypt(XNonce::from_slice(&nonce), data).map_err(|e| e.to_string())?; let mut out = Vec::with_capacity(40 + ciphertext.len()); out.extend_from_slice(magic); out.extend_from_slice(&nonce); out.extend_from_slice(&(data.len() as u64).to_le_bytes()); out.extend_from_slice(&ciphertext); Ok(out) }
fn decrypt_blob(data: &[u8], key: &[u8; 32], magic: &[u8; 8]) -> Result<Vec<u8>, String> { if data.len() < 40 || &data[..8] != magic { return Err("加密索引格式无效".into()); } let expected = u64::from_le_bytes(data[32..40].try_into().unwrap()) as usize; let cipher = XChaCha20Poly1305::new(Key::from_slice(key)); let plain = cipher.decrypt(XNonce::from_slice(&data[8..32]), &data[40..]).map_err(|_| "索引认证失败或密钥错误".to_string())?; if plain.len() != expected { return Err("索引长度校验失败".into()); } Ok(plain) }
fn save_index(repo: &Path, index: &VaultIndex, key: &[u8; 32]) -> Result<(), String> { atomic_write(&repo.join("index.dat"), &encrypt_blob(&serde_json::to_vec(index).map_err(|e| e.to_string())?, key, INDEX_MAGIC)?) }
fn load_index(repo: &Path, key: &[u8; 32]) -> Result<VaultIndex, String> { let mut plain = decrypt_blob(&fs::read(repo.join("index.dat")).map_err(|e| e.to_string())?, key, INDEX_MAGIC)?; let out = serde_json::from_slice(&plain).map_err(|e| e.to_string()); plain.zeroize(); out }
fn atomic_write(path: &Path, data: &[u8]) -> Result<(), String> { let tmp = path.with_extension(format!("tmp-{}", Uuid::new_v4())); fs::write(&tmp, data).map_err(|e| e.to_string())?; fs::rename(&tmp, path).map_err(|e| { let _ = fs::remove_file(&tmp); e.to_string() }) }

fn encrypt_file(source: &Path, target: &Path, key: &[u8; 32]) -> Result<u64, String> { let mut reader = BufReader::new(File::open(source).map_err(|e| e.to_string())?); let mut writer = BufWriter::new(File::create(target).map_err(|e| e.to_string())?); writer.write_all(FILE_MAGIC).map_err(|e| e.to_string())?; let cipher = XChaCha20Poly1305::new(Key::from_slice(key)); let mut buffer = vec![0u8; CHUNK_SIZE]; let mut total = 0; loop { let n = reader.read(&mut buffer).map_err(|e| e.to_string())?; if n == 0 { break; } let mut nonce = [0u8; 24]; rand::thread_rng().fill_bytes(&mut nonce); let encrypted = cipher.encrypt(XNonce::from_slice(&nonce), &buffer[..n]).map_err(|e| e.to_string())?; writer.write_all(&(n as u32).to_le_bytes()).map_err(|e| e.to_string())?; writer.write_all(&nonce).map_err(|e| e.to_string())?; writer.write_all(&(encrypted.len() as u32).to_le_bytes()).map_err(|e| e.to_string())?; writer.write_all(&encrypted).map_err(|e| e.to_string())?; total += n as u64; } writer.flush().map_err(|e| e.to_string())?; writer.into_inner().map_err(|e| e.to_string())?.sync_all().map_err(|e| e.to_string())?; Ok(total) }
fn decrypt_file_to_memory(source: &Path, key: &[u8; 32], max_size: usize) -> Result<Vec<u8>, String> { let mut reader = BufReader::new(File::open(source).map_err(|e| e.to_string())?); let mut magic = [0u8; 8]; reader.read_exact(&mut magic).map_err(|e| e.to_string())?; if &magic != FILE_MAGIC { return Err("文件格式无效".into()); } let cipher = XChaCha20Poly1305::new(Key::from_slice(key)); let mut output = Vec::new(); loop { let mut len = [0u8; 4]; match reader.read_exact(&mut len) { Ok(()) => {}, Err(e) if e.kind() == io::ErrorKind::UnexpectedEof => break, Err(e) => return Err(e.to_string()) }; let plain_len = u32::from_le_bytes(len) as usize; let mut nonce = [0u8; 24]; reader.read_exact(&mut nonce).map_err(|e| e.to_string())?; reader.read_exact(&mut len).map_err(|e| e.to_string())?; let cipher_len = u32::from_le_bytes(len) as usize; if plain_len > CHUNK_SIZE || cipher_len < plain_len || cipher_len > CHUNK_SIZE + 16 { return Err("文件块长度非法".into()); } let encrypted = { let mut b = vec![0u8; cipher_len]; reader.read_exact(&mut b).map_err(|e| e.to_string())?; b }; let plain = cipher.decrypt(XNonce::from_slice(&nonce), encrypted.as_ref()).map_err(|_| "文件认证失败或密钥错误".to_string())?; if plain.len() != plain_len || output.len().saturating_add(plain.len()) > max_size { return Err("文件过大或文件块校验失败".into()); } output.extend_from_slice(&plain); } Ok(output) }
fn decrypt_file_to_path(source: &Path, target: &Path, key: &[u8; 32]) -> Result<(), String> { if let Some(p) = target.parent() { fs::create_dir_all(p).map_err(|e| e.to_string())?; } let mut reader = BufReader::new(File::open(source).map_err(|e| e.to_string())?); let mut magic = [0u8; 8]; reader.read_exact(&mut magic).map_err(|e| e.to_string())?; if &magic != FILE_MAGIC { return Err("文件格式无效".into()); } let mut writer = BufWriter::new(File::create(target).map_err(|e| e.to_string())?); let cipher = XChaCha20Poly1305::new(Key::from_slice(key)); loop { let mut len = [0u8; 4]; match reader.read_exact(&mut len) { Ok(()) => {}, Err(e) if e.kind() == io::ErrorKind::UnexpectedEof => break, Err(e) => return Err(e.to_string()) }; let plain_len = u32::from_le_bytes(len) as usize; let mut nonce = [0u8; 24]; reader.read_exact(&mut nonce).map_err(|e| e.to_string())?; reader.read_exact(&mut len).map_err(|e| e.to_string())?; let cipher_len = u32::from_le_bytes(len) as usize; if plain_len > CHUNK_SIZE || cipher_len < plain_len || cipher_len > CHUNK_SIZE + 16 { return Err("文件块长度非法".into()); } let mut encrypted = vec![0u8; cipher_len]; reader.read_exact(&mut encrypted).map_err(|e| e.to_string())?; let plain = cipher.decrypt(XNonce::from_slice(&nonce), encrypted.as_ref()).map_err(|_| "文件认证失败或密钥错误".to_string())?; if plain.len() != plain_len { return Err("文件块校验失败".into()); } writer.write_all(&plain).map_err(|e| e.to_string())?; } writer.flush().map_err(|e| e.to_string())?; writer.into_inner().map_err(|e| e.to_string())?.sync_all().map_err(|e| e.to_string())?; Ok(()) }

fn import_path(source: &Path, parent: Option<String>, index: &mut VaultIndex, repo: &Path, key: &[u8; 32]) -> Result<(), String> { let mut originals = Vec::new(); import_path_collect(source, parent, index, repo, key, &mut originals)?; for original in originals.iter().rev() { if original.is_file() { secure_delete_file(original)?; } else if original.is_dir() { fs::remove_dir(original).map_err(|e| e.to_string())?; } } Ok(()) }
fn import_path_collect(source: &Path, parent: Option<String>, index: &mut VaultIndex, repo: &Path, key: &[u8; 32], originals: &mut Vec<PathBuf>) -> Result<(), String> { let metadata = fs::metadata(source).map_err(|e| e.to_string())?; let name = source.file_name().and_then(|s| s.to_str()).unwrap_or("未命名").to_string(); if metadata.is_dir() { let id = Uuid::new_v4().to_string(); index.entries.push(VaultEntry { id: id.clone(), name, parent, is_dir: true, size: 0, created_at: Local::now().to_rfc3339(), storage_name: None }); originals.push(source.to_path_buf()); let mut children: Vec<PathBuf> = fs::read_dir(source).map_err(|e| e.to_string())?.filter_map(|e| e.ok().map(|x| x.path())).collect(); children.sort(); for child in children { import_path_collect(&child, Some(id.clone()), index, repo, key, originals)?; } Ok(()) } else if metadata.is_file() { let storage = Uuid::new_v4().to_string(); let size = encrypt_file(source, &repo.join("data").join(&storage), key)?; index.entries.push(VaultEntry { id: Uuid::new_v4().to_string(), name, parent, is_dir: false, size, created_at: Local::now().to_rfc3339(), storage_name: Some(storage) }); originals.push(source.to_path_buf()); Ok(()) } else { Err("不支持的文件类型".into()) } }
fn secure_delete_file(path: &Path) -> Result<(), String> { if !path.is_file() { return Ok(()); } let len = fs::metadata(path).map_err(|e| e.to_string())?.len(); let mut file = OpenOptions::new().write(true).open(path).map_err(|e| e.to_string())?; let mut remaining = len; let mut buffer = vec![0u8; 1024 * 1024]; while remaining > 0 { rand::thread_rng().fill_bytes(&mut buffer); let n = remaining.min(buffer.len() as u64) as usize; file.write_all(&buffer[..n]).map_err(|e| e.to_string())?; remaining -= n as u64; } file.sync_all().map_err(|e| e.to_string())?; drop(file); fs::remove_file(path).map_err(|e| e.to_string()) }
fn path_is_inside(path: &Path, directory: &Path) -> bool { let p = fs::canonicalize(path).unwrap_or_else(|_| path.to_path_buf()); let d = fs::canonicalize(directory).unwrap_or_else(|_| directory.to_path_buf()); p == d || p.starts_with(&d) }
fn collect_descendant_ids(index: &VaultIndex, root: &str) -> Vec<String> { let mut ids = vec![root.to_string()]; let mut changed = true; while changed { changed = false; for e in &index.entries { if let Some(parent) = &e.parent { if ids.contains(parent) && !ids.contains(&e.id) { ids.push(e.id.clone()); changed = true; } } } } ids }
fn generate_recovery_code() -> String { const WORDS: &[&str] = &["amber","apple","arrow","autumn","beacon","breeze","candle","cedar","cloud","comet","coral","crystal","dawn","desert","dove","dream","earth","ember","falcon","feather","forest","garden","glacier","gold","harbor","harmony","hazel","island","jasmine","journey","lantern","lemon","maple","meadow","meteor","mint","moon","mosaic","ocean","olive","orchid","otter","paper","pearl","pine","planet","plum","prairie","rain","raven","river","rocket","rose","saffron","sailor","shadow","silver","sky","snow","solar","spring","stone","summer","sunset","thunder","timber","topaz","trail","tulip","valley","velvet","violet","walnut","willow","winter","yellow","zephyr","acorn","atlas","berry","birch","blue","bridge","canyon","cherry","cobalt","daisy","eagle","elm","frost","ginger","granite","ivory","lilac","lotus","marble","night","peach","petal","quartz","redwood","sapphire","seashell","thistle","water","whisper","wind","wisteria","woodland","zinnia"]; let mut rng = rand::thread_rng(); (0..12).map(|_| WORDS.choose(&mut rng).unwrap().to_string()).collect::<Vec<_>>().join(" ") }
fn is_text_name(name: &str) -> bool { matches!(Path::new(name).extension().and_then(|s| s.to_str()).map(|s| s.to_ascii_lowercase()).as_deref(), Some("txt"|"md"|"json"|"rs"|"log"|"toml"|"yaml"|"yml"|"xml"|"csv"|"html"|"css"|"js"|"ts"|"jsx"|"tsx"|"sql"|"ini"|"conf")) }
fn is_image_name(name: &str) -> bool { matches!(Path::new(name).extension().and_then(|s| s.to_str()).map(|s| s.to_ascii_lowercase()).as_deref(), Some("png"|"jpg"|"jpeg"|"webp"|"avif")) }
fn format_size(size: u64) -> String { if size < 1024 { format!("{size} B") } else if size < 1024*1024 { format!("{:.1} KB", size as f64/1024.0) } else if size < 1024*1024*1024 { format!("{:.1} MB", size as f64/1024.0/1024.0) } else { format!("{:.1} GB", size as f64/1024.0/1024.0/1024.0) } }

fn main() { tauri::Builder::default().manage(Mutex::new(Backend::new())).invoke_handler(tauri::generate_handler![get_state, choose_repository, initialize_vault, finish_setup, unlock, recover_password, change_password, lock, pick_files, pick_folder, pick_export_file, pick_export_folder, import_paths, create_folder, move_entry, preview, export_entry, delete_entry]).run(tauri::generate_context!()).expect("启动 Secret Vault 失败"); }

use crate::{
    repositories::persist_config,
    vault_state::{Backend, RecoveryPhrase, UiState, VaultIndex, VaultMeta},
    vault_storage::{fill_random, load_index, lock_metadata, read_meta, save_index, write_meta},
};
use argon2::{Algorithm, Argon2, Block, Params, Version};
use bip39::Mnemonic;
use chacha20poly1305::{
    aead::{Aead, KeyInit},
    Key, XChaCha20Poly1305, XNonce,
};
use chrono::Local;
use rand::{rngs::OsRng, RngCore};
use serde::Deserialize;
use std::{
    fs,
    path::{Path, PathBuf},
    sync::{Arc, Mutex},
};
use tauri::State;
use zeroize::{Zeroize, Zeroizing};

#[derive(Debug, Deserialize)]
pub(crate) struct PasswordInput {
    password: String,
    confirm: String,
}
#[derive(Debug, Deserialize)]
pub(crate) struct RecoverInput {
    recovery: String,
    password: String,
    confirm: String,
}
#[derive(Debug, Deserialize)]
pub(crate) struct ChangePasswordInput {
    current: String,
    password: String,
    confirm: String,
}

#[tauri::command]
pub(crate) async fn initialize_vault(
    input: PasswordInput,
    state: State<'_, Arc<Mutex<Backend>>>,
) -> Result<UiState, String> {
    let mut app = state.lock().unwrap();
    app.clear_messages();
    if input.password.chars().count() < 10 {
        return Err("登录密码至少需要 10 个字符".into());
    }
    if input.password != input.confirm {
        return Err("两次输入的登录密码不一致".into());
    }
    fs::create_dir_all(app.repository.join("data"))
        .map_err(|e| format!("无法创建仓库目录：{e}"))?;
    let mut dek = Zeroizing::new([0u8; 32]);
    fill_random(&mut *dek);
    let _guard = lock_metadata(&app.repository)?;
    if app
        .repository
        .join("vault.meta")
        .try_exists()
        .map_err(|e| e.to_string())?
    {
        return Err("该目录已有保险箱，请重新选择仓库或解锁现有保险箱".into());
    }
    let recovery = generate_recovery_code()?;
    let mut password_salt = vec![0u8; 16];
    let mut recovery_salt = vec![0u8; 16];
    fill_random(&mut password_salt);
    fill_random(&mut recovery_salt);
    let password_key = derive_key(&input.password, &password_salt)?;
    let recovery_key = derive_key(recovery.0.as_str(), &recovery_salt)?;
    let (password_nonce, wrapped_dek_password) = wrap_dek(&dek, &password_key)?;
    let (recovery_nonce, wrapped_dek_recovery) = wrap_dek(&dek, &recovery_key)?;
    let meta = VaultMeta {
        version: 1,
        password_salt,
        recovery_salt,
        password_nonce: password_nonce.to_vec(),
        recovery_nonce: recovery_nonce.to_vec(),
        wrapped_dek_password,
        wrapped_dek_recovery,
        created_at: Local::now().to_rfc3339(),
    };
    save_index(&app.repository, &VaultIndex::default(), &dek)?;
    write_meta(&app.repository, &meta)?;
    persist_config(&app.repository, true);
    app.meta = Some(meta);
    app.recovery_code = Some(recovery);
    app.status = "保险箱已创建。请先保存恢复码，再进入保险箱。".into();
    Ok(app.snapshot())
}

#[tauri::command]
pub(crate) fn finish_setup(state: State<'_, Arc<Mutex<Backend>>>) -> Result<UiState, String> {
    let mut app = state.lock().unwrap();
    let code = app
        .recovery_code
        .as_ref()
        .ok_or_else(|| "恢复码已失效，请重新创建保险箱".to_string())?;
    let meta = read_meta(&app.repository)?;
    let dek = open_dek(code.0.as_str(), &meta, true)?;
    let index = load_index(&app.repository, &dek)?;
    app.locked();
    app.meta = Some(meta);
    app.key = Some(dek);
    app.index = Some(index);
    app.recovery_code = None;
    app.status = "保险箱已解锁".into();
    Ok(app.snapshot())
}

#[tauri::command]
pub(crate) async fn unlock(
    input: String,
    state: State<'_, Arc<Mutex<Backend>>>,
) -> Result<UiState, String> {
    let mut app = state.lock().unwrap();
    app.clear_messages();
    let meta = read_meta(&app.repository).map_err(|_| "无法读取当前仓库元数据".to_string())?;
    let dek = open_dek(&input, &meta, false).map_err(|e| format!("解锁失败：{e}"))?;
    let index = load_index(&app.repository, &dek).map_err(|e| format!("解锁失败：{e}"))?;
    app.locked();
    app.meta = Some(meta);
    app.key = Some(dek);
    app.index = Some(index);
    persist_config(&app.repository, true);
    app.status = "已安全解锁。文件内容只在需要时解密到内存。".into();
    Ok(app.snapshot())
}

#[tauri::command]
pub(crate) async fn recover_password(
    input: RecoverInput,
    state: State<'_, Arc<Mutex<Backend>>>,
) -> Result<UiState, String> {
    let RecoverInput {
        recovery,
        password,
        confirm,
    } = input;
    let recovery = Zeroizing::new(recovery);
    let password = Zeroizing::new(password);
    let confirm = Zeroizing::new(confirm);
    let mut app = state.lock().unwrap();
    if password.chars().count() < 10 {
        return Err("新密码至少需要 10 个字符".into());
    }
    if *password != *confirm {
        return Err("两次输入的新密码不一致".into());
    }
    let _guard = lock_metadata(&app.repository)?;
    // Re-read after locking so a second window cannot use a stale recovery wrapper.
    let meta = read_meta(&app.repository)?;
    let mut normalized = Zeroizing::new(String::with_capacity(recovery.len()));
    for word in recovery.split_whitespace() {
        if !normalized.is_empty() {
            normalized.push(' ');
        }
        normalized.push_str(word);
    }
    let dek =
        open_dek(&normalized, &meta, true).map_err(|_| "恢复码错误或仓库已损坏".to_string())?;
    app.meta = Some(rewrap_password(&app.repository, meta, &dek, &password)?);
    app.clear_messages();
    app.status = "密码已重置，请使用新密码登录".into();
    Ok(app.snapshot())
}

#[tauri::command]
pub(crate) async fn change_password(
    input: ChangePasswordInput,
    state: State<'_, Arc<Mutex<Backend>>>,
) -> Result<UiState, String> {
    let ChangePasswordInput {
        current,
        password,
        confirm,
    } = input;
    let current = Zeroizing::new(current);
    let password = Zeroizing::new(password);
    let confirm = Zeroizing::new(confirm);
    let mut app = state.lock().unwrap();
    if password.chars().count() < 10 {
        return Err("新密码至少需要 10 个字符".into());
    }
    if *password != *confirm {
        return Err("两次输入的新密码不一致".into());
    }
    let active_dek = app
        .key
        .as_ref()
        .ok_or_else(|| "保险箱尚未解锁".to_string())?;
    let _guard = lock_metadata(&app.repository)?;
    let meta = read_meta(&app.repository)?;
    let checked_dek = open_dek(&current, &meta, false).map_err(|_| "当前密码错误".to_string())?;
    if *active_dek.as_ref() != *checked_dek.as_ref() {
        return Err("仓库已发生变化，请锁定后重新解锁".into());
    }
    app.meta = Some(rewrap_password(
        &app.repository,
        meta,
        active_dek,
        &password,
    )?);
    app.clear_messages();
    app.status = "登录密码已更新".into();
    Ok(app.snapshot())
}

#[tauri::command]
pub(crate) async fn regenerate_recovery_key(
    state: State<'_, Arc<Mutex<Backend>>>,
) -> Result<RecoveryPhrase, String> {
    let state = state.inner().clone();
    tauri::async_runtime::spawn_blocking(move || {
        let mut app = state.lock().map_err(|_| "保险箱状态不可用".to_string())?;
        rotate_recovery(&mut app)
    })
    .await
    .map_err(|_| "无法完成助记词重置".to_string())?
}

fn rotate_recovery(app: &mut Backend) -> Result<RecoveryPhrase, String> {
    let dek = app
        .key
        .as_ref()
        .ok_or_else(|| "请先解锁保险箱".to_string())?;
    let _guard = lock_metadata(&app.repository)?;
    let mut meta = read_meta(&app.repository)?;
    if app.meta.as_ref().map(|active| &active.created_at) != Some(&meta.created_at) {
        return Err("仓库已发生变化，请锁定后重新解锁".into());
    }
    let phrase = generate_recovery_code()?;
    let mut salt = vec![0u8; 16];
    OsRng
        .try_fill_bytes(&mut salt)
        .map_err(|_| "无法获取安全随机数".to_string())?;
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
pub(crate) fn lock(state: State<'_, Arc<Mutex<Backend>>>) -> UiState {
    let mut app = state.lock().unwrap();
    app.locked();
    app.clear_messages();
    app.status = "保险箱已锁定，内存中的密钥和预览已清除".into();
    app.refresh_meta();
    app.snapshot()
}

#[tauri::command]
pub(crate) async fn set_private_view(
    private: bool,
    password: Option<String>,
    expected_repository: PathBuf,
    state: State<'_, Arc<Mutex<Backend>>>,
) -> Result<UiState, String> {
    let state = state.inner().clone();
    let password = password.map(Zeroizing::new);
    tauri::async_runtime::spawn_blocking(move || {
        let mut app = state.lock().map_err(|_| "保险箱状态不可用".to_string())?;
        if app.repository != expected_repository {
            return Err("仓库已切换，请重新操作".into());
        }
        apply_private_view(
            &mut app,
            private,
            password.as_ref().map(|value| value.as_str()),
        )
    })
    .await
    .map_err(|_| "无法切换目录视图".to_string())?
}

pub(crate) fn apply_private_view(
    app: &mut Backend,
    private: bool,
    password: Option<&str>,
) -> Result<UiState, String> {
    if !private {
        return app.switch_directory_view(false);
    }
    let active_dek = app
        .key
        .as_ref()
        .ok_or_else(|| "请先解锁保险箱".to_string())?;
    let password = password
        .filter(|value| !value.is_empty())
        .ok_or_else(|| "请输入当前仓库的登录密码".to_string())?;
    let _guard = lock_metadata(&app.repository)?;
    // Verify against the committed password envelope, not an older in-memory snapshot.
    let meta = read_meta(&app.repository)?;
    let verified =
        open_dek(password, &meta, false).map_err(|_| "登录密码不正确，请重试".to_string())?;
    if *verified.as_ref() != *active_dek.as_ref() {
        return Err("仓库已发生变化，请锁定后重新解锁".into());
    }
    drop(verified);
    app.meta = Some(meta);
    app.switch_directory_view(true)
}

pub(crate) fn rewrap_password(
    repository: &Path,
    mut meta: VaultMeta,
    dek: &[u8; 32],
    password: &str,
) -> Result<VaultMeta, String> {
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

fn derive_key(password: &str, salt: &[u8]) -> Result<Zeroizing<[u8; 32]>, String> {
    let params = Params::new(64 * 1024, 3, 1, Some(32)).map_err(|e| e.to_string())?;
    let mut scratch = Zeroizing::new(vec![Block::default(); params.block_count()]);
    let argon = Argon2::new(Algorithm::Argon2id, Version::V0x13, params);
    let mut key = Zeroizing::new([0u8; 32]);
    argon
        .hash_password_into_with_memory(password.as_bytes(), salt, &mut *key, &mut *scratch)
        .map_err(|e| e.to_string())?;
    Ok(key)
}
fn wrap_dek(dek: &[u8; 32], key: &[u8; 32]) -> Result<([u8; 24], Vec<u8>), String> {
    let mut nonce = [0u8; 24];
    fill_random(&mut nonce);
    let cipher = XChaCha20Poly1305::new(Key::from_slice(key));
    Ok((
        nonce,
        cipher
            .encrypt(XNonce::from_slice(&nonce), &dek[..])
            .map_err(|e| e.to_string())?,
    ))
}
pub(crate) fn open_dek(
    secret: &str,
    meta: &VaultMeta,
    recovery: bool,
) -> Result<Zeroizing<[u8; 32]>, String> {
    let (salt, nonce, wrapped) = if recovery {
        (
            &meta.recovery_salt,
            &meta.recovery_nonce,
            &meta.wrapped_dek_recovery,
        )
    } else {
        (
            &meta.password_salt,
            &meta.password_nonce,
            &meta.wrapped_dek_password,
        )
    };
    if nonce.len() != 24 {
        return Err("无效的随机数长度".into());
    }
    let credential = if recovery { secret.trim() } else { secret };
    let key = derive_key(credential, salt)?;
    let cipher = XChaCha20Poly1305::new(Key::from_slice(&*key));
    let mut plain = cipher
        .decrypt(XNonce::from_slice(nonce), wrapped.as_ref())
        .map_err(|_| "凭据校验失败".to_string())?;
    if plain.len() != 32 {
        plain.zeroize();
        return Err("DEK 长度无效".into());
    }
    let mut dek = Zeroizing::new([0u8; 32]);
    dek.copy_from_slice(&plain);
    plain.zeroize();
    Ok(dek)
}

fn generate_recovery_code() -> Result<RecoveryPhrase, String> {
    let mut entropy = Zeroizing::new([0u8; 16]);
    OsRng
        .try_fill_bytes(&mut *entropy)
        .map_err(|_| "无法获取安全随机数".to_string())?;
    let mnemonic =
        Mnemonic::from_entropy(&*entropy).map_err(|_| "无法生成恢复助记词".to_string())?;
    Ok(RecoveryPhrase(Zeroizing::new(mnemonic.to_string())))
}

#[cfg(test)]
mod recovery_tests;

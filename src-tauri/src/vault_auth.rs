use crate::messages::Message;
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
) -> Result<UiState, Message> {
    let mut app = state.lock().unwrap();
    app.ensure_idle()?;
    app.clear_messages();
    if input.password.chars().count() < 10 {
        return Err(Message::PasswordTooShort);
    }
    if input.password != input.confirm {
        return Err(Message::PasswordMismatch);
    }
    fs::create_dir_all(app.repository.join("data"))
        .map_err(|e| Message::RepositoryCreateFailed { detail: e.to_string() })?;
    let mut dek = Zeroizing::new([0u8; 32]);
    fill_random(&mut *dek);
    let _guard = lock_metadata(&app.repository)?;
    if app
        .repository
        .join("vault.meta")
        .try_exists()
        .map_err(Message::system)?
    {
        return Err(Message::RepositoryExists);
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
    app.status = Some(Message::VaultCreated);
    Ok(app.snapshot())
}

#[tauri::command]
pub(crate) fn finish_setup(state: State<'_, Arc<Mutex<Backend>>>) -> Result<UiState, Message> {
    let mut app = state.lock().unwrap();
    app.ensure_idle()?;
    let code = app
        .recovery_code
        .as_ref()
        .ok_or(Message::RecoveryExpired)?;
    let meta = read_meta(&app.repository)?;
    let dek = open_dek(code.0.as_str(), &meta, true)?;
    let index = load_index(&app.repository, &dek)?;
    app.locked();
    app.meta = Some(meta);
    app.key = Some(dek);
    app.index = Some(index);
    app.recovery_code = None;
    app.status = Some(Message::VaultUnlocked);
    Ok(app.snapshot())
}

#[tauri::command]
pub(crate) async fn unlock(
    input: String,
    state: State<'_, Arc<Mutex<Backend>>>,
) -> Result<UiState, Message> {
    let mut app = state.lock().unwrap();
    app.ensure_idle()?;
    app.clear_messages();
    let meta = read_meta(&app.repository).map_err(|_| Message::MetadataReadFailed)?;
    let dek = open_dek(&input, &meta, false).map_err(|e| Message::UnlockFailed { reason: Box::new(e) })?;
    let index = load_index(&app.repository, &dek).map_err(|e| Message::UnlockFailed { reason: Box::new(e) })?;
    app.locked();
    app.meta = Some(meta);
    app.key = Some(dek);
    app.index = Some(index);
    persist_config(&app.repository, true);
    app.status = Some(Message::UnlockSucceeded);
    Ok(app.snapshot())
}

#[tauri::command]
pub(crate) async fn recover_password(
    input: RecoverInput,
    state: State<'_, Arc<Mutex<Backend>>>,
) -> Result<UiState, Message> {
    let RecoverInput {
        recovery,
        password,
        confirm,
    } = input;
    let recovery = Zeroizing::new(recovery);
    let password = Zeroizing::new(password);
    let confirm = Zeroizing::new(confirm);
    let mut app = state.lock().unwrap();
    app.ensure_idle()?;
    if password.chars().count() < 10 {
        return Err(Message::NewPasswordTooShort);
    }
    if *password != *confirm {
        return Err(Message::NewPasswordMismatch);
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
        open_dek(&normalized, &meta, true).map_err(|_| Message::RecoveryInvalid)?;
    app.meta = Some(rewrap_password(&app.repository, meta, &dek, &password)?);
    app.clear_messages();
    app.status = Some(Message::PasswordReset);
    Ok(app.snapshot())
}

#[tauri::command]
pub(crate) async fn change_password(
    input: ChangePasswordInput,
    state: State<'_, Arc<Mutex<Backend>>>,
) -> Result<UiState, Message> {
    let ChangePasswordInput {
        current,
        password,
        confirm,
    } = input;
    let current = Zeroizing::new(current);
    let password = Zeroizing::new(password);
    let confirm = Zeroizing::new(confirm);
    let mut app = state.lock().unwrap();
    app.ensure_idle()?;
    if password.chars().count() < 10 {
        return Err(Message::NewPasswordTooShort);
    }
    if *password != *confirm {
        return Err(Message::NewPasswordMismatch);
    }
    let active_dek = app
        .key
        .as_ref()
        .ok_or(Message::VaultNotUnlocked)?;
    let _guard = lock_metadata(&app.repository)?;
    let meta = read_meta(&app.repository)?;
    let checked_dek = open_dek(&current, &meta, false).map_err(|_| Message::PasswordIncorrect)?;
    if *active_dek.as_ref() != *checked_dek.as_ref() {
        return Err(Message::RepositoryChanged);
    }
    app.meta = Some(rewrap_password(
        &app.repository,
        meta,
        active_dek,
        &password,
    )?);
    app.clear_messages();
    app.status = Some(Message::PasswordUpdated);
    Ok(app.snapshot())
}

#[tauri::command]
pub(crate) async fn regenerate_recovery_key(
    state: State<'_, Arc<Mutex<Backend>>>,
) -> Result<RecoveryPhrase, Message> {
    let state = state.inner().clone();
    tauri::async_runtime::spawn_blocking(move || {
        let mut app = state.lock().map_err(|_| Message::VaultUnavailable)?;
        app.ensure_idle()?;
        rotate_recovery(&mut app)
    })
    .await
    .map_err(|_| Message::RecoveryRotationFailed)?
}

fn rotate_recovery(app: &mut Backend) -> Result<RecoveryPhrase, Message> {
    let dek = app
        .key
        .as_ref()
        .ok_or(Message::UnlockRequired)?;
    let _guard = lock_metadata(&app.repository)?;
    let mut meta = read_meta(&app.repository)?;
    if app.meta.as_ref().map(|active| &active.created_at) != Some(&meta.created_at) {
        return Err(Message::RepositoryChanged);
    }
    let phrase = generate_recovery_code()?;
    let mut salt = vec![0u8; 16];
    OsRng
        .try_fill_bytes(&mut salt)
        .map_err(|_| Message::RandomUnavailable)?;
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
    app.status = Some(Message::SessionLocked);
    app.refresh_meta();
    app.snapshot()
}

#[tauri::command]
pub(crate) async fn set_private_view(
    private: bool,
    password: Option<String>,
    expected_repository: PathBuf,
    state: State<'_, Arc<Mutex<Backend>>>,
) -> Result<UiState, Message> {
    let state = state.inner().clone();
    let password = password.map(Zeroizing::new);
    tauri::async_runtime::spawn_blocking(move || {
        let mut app = state.lock().map_err(|_| Message::VaultUnavailable)?;
        app.ensure_idle()?;
        if app.repository != expected_repository {
            return Err(Message::ViewRepositoryChanged);
        }
        apply_private_view(
            &mut app,
            private,
            password.as_ref().map(|value| value.as_str()),
        )
    })
    .await
    .map_err(|_| Message::ViewSwitchFailed)?
}

pub(crate) fn apply_private_view(
    app: &mut Backend,
    private: bool,
    password: Option<&str>,
) -> Result<UiState, Message> {
    if !private {
        return app.switch_directory_view(false);
    }
    let active_dek = app
        .key
        .as_ref()
        .ok_or(Message::UnlockRequired)?;
    let password = password
        .filter(|value| !value.is_empty())
        .ok_or(Message::PasswordRequired)?;
    let _guard = lock_metadata(&app.repository)?;
    // Verify against the committed password envelope, not an older in-memory snapshot.
    let meta = read_meta(&app.repository)?;
    let verified =
        open_dek(password, &meta, false).map_err(|_| Message::LoginIncorrect)?;
    if *verified.as_ref() != *active_dek.as_ref() {
        return Err(Message::RepositoryChanged);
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
) -> Result<VaultMeta, Message> {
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

fn derive_key(password: &str, salt: &[u8]) -> Result<Zeroizing<[u8; 32]>, Message> {
    let params = Params::new(64 * 1024, 3, 1, Some(32)).map_err(Message::system)?;
    let mut scratch = Zeroizing::new(vec![Block::default(); params.block_count()]);
    let argon = Argon2::new(Algorithm::Argon2id, Version::V0x13, params);
    let mut key = Zeroizing::new([0u8; 32]);
    argon
        .hash_password_into_with_memory(password.as_bytes(), salt, &mut *key, &mut *scratch)
        .map_err(Message::system)?;
    Ok(key)
}
fn wrap_dek(dek: &[u8; 32], key: &[u8; 32]) -> Result<([u8; 24], Vec<u8>), Message> {
    let mut nonce = [0u8; 24];
    fill_random(&mut nonce);
    let cipher = XChaCha20Poly1305::new(Key::from_slice(key));
    Ok((
        nonce,
        cipher
            .encrypt(XNonce::from_slice(&nonce), &dek[..])
            .map_err(Message::system)?,
    ))
}
pub(crate) fn open_dek(
    secret: &str,
    meta: &VaultMeta,
    recovery: bool,
) -> Result<Zeroizing<[u8; 32]>, Message> {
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
        return Err(Message::NonceLengthInvalid);
    }
    let credential = if recovery { secret.trim() } else { secret };
    let key = derive_key(credential, salt)?;
    let cipher = XChaCha20Poly1305::new(Key::from_slice(&*key));
    let mut plain = cipher
        .decrypt(XNonce::from_slice(nonce), wrapped.as_ref())
        .map_err(|_| Message::CredentialsInvalid)?;
    if plain.len() != 32 {
        plain.zeroize();
        return Err(Message::DataKeyLengthInvalid);
    }
    let mut dek = Zeroizing::new([0u8; 32]);
    dek.copy_from_slice(&plain);
    plain.zeroize();
    Ok(dek)
}

fn generate_recovery_code() -> Result<RecoveryPhrase, Message> {
    let mut entropy = Zeroizing::new([0u8; 16]);
    OsRng
        .try_fill_bytes(&mut *entropy)
        .map_err(|_| Message::RandomUnavailable)?;
    let mnemonic =
        Mnemonic::from_entropy(&*entropy).map_err(|_| Message::RecoveryGenerationFailed)?;
    Ok(RecoveryPhrase(Zeroizing::new(mnemonic.to_string())))
}

#[cfg(test)]
mod recovery_tests;

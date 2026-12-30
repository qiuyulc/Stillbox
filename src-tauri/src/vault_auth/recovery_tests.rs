use super::*;
use crate::vault_storage::encrypt_file;
use std::collections::HashMap;
use uuid::Uuid;

const PASSWORD: &str = "fixture password only";
const OLD_CODE: &str =
    "amber candle cedar cloud coral dawn dove earth feather maple mint pearl";

struct Fixture(PathBuf);
impl Drop for Fixture {
    fn drop(&mut self) {
        let _ = fs::remove_dir_all(&self.0);
    }
}

fn fixture() -> (Fixture, Backend) {
    let repo = std::env::temp_dir().join(format!("secretvault-recovery-{}", Uuid::new_v4()));
    fs::create_dir_all(repo.join("data")).unwrap();
    let cleanup = Fixture(repo.clone());
    let dek = Zeroizing::new([23u8; 32]);
    let password_salt = vec![31u8; 16];
    let recovery_salt = vec![61u8; 16];
    let (password_nonce, wrapped_dek_password) =
        wrap_dek(&dek, &derive_key(PASSWORD, &password_salt).unwrap()).unwrap();
    let (recovery_nonce, wrapped_dek_recovery) =
        wrap_dek(&dek, &derive_key(OLD_CODE, &recovery_salt).unwrap()).unwrap();
    let meta = VaultMeta {
        version: 1,
        password_salt,
        recovery_salt,
        password_nonce: password_nonce.to_vec(),
        recovery_nonce: recovery_nonce.to_vec(),
        wrapped_dek_password,
        wrapped_dek_recovery,
        created_at: "recovery test fixture".into(),
    };
    let index = VaultIndex::default();
    save_index(&repo, &index, &dek).unwrap();
    write_meta(&repo, &meta).unwrap();
    let sample = repo.join("test-input");
    fs::write(&sample, b"test payload").unwrap();
    encrypt_file(&sample, &repo.join("data").join("fixture"), &dek).unwrap();
    let app = Backend {
        repository: repo,
        meta: Some(meta),
        key: Some(dek),
        index: Some(index),
        private_view: false,
        status: None,
        error: None,
        recovery_code: None,
        video_chunks: HashMap::new(),
        active_transfer: Default::default(),
        preview_generation: 0,
        http_tokens: HashMap::new(),
    };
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
    assert_eq!(
        persisted.wrapped_dek_password,
        original.wrapped_dek_password
    );
    assert_ne!(persisted.recovery_salt, original.recovery_salt);
    assert_ne!(persisted.recovery_nonce, original.recovery_nonce);
    assert_ne!(
        persisted.wrapped_dek_recovery,
        original.wrapped_dek_recovery
    );
    assert_eq!(
        &*open_dek(PASSWORD, &persisted, false).unwrap(),
        &**app.key.as_ref().unwrap()
    );
    assert_eq!(
        &*open_dek(phrase.0.as_str(), &persisted, true).unwrap(),
        &**app.key.as_ref().unwrap()
    );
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
        rewrap_password(
            &app.repository,
            disk,
            app.key.as_ref().unwrap(),
            new_password,
        )
        .unwrap()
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
    assert_eq!(
        fs::read(destination.join("sentinel")).unwrap(),
        b"untouched"
    );
    assert_eq!(fs::read_dir(&other).unwrap().count(), 1);
}

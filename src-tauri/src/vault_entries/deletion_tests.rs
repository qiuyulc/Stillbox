use super::*;
use std::collections::HashMap;
use zeroize::Zeroizing;

fn fixture() -> (tempfile::TempDir, Backend, String, String) {
    let temporary = tempfile::tempdir().unwrap();
    let repository = temporary.path().to_owned();
    let data = repository.join("data");
    fs::create_dir(&data).unwrap();
    let delete_blob = Uuid::new_v4().to_string();
    let shared_blob = Uuid::new_v4().to_string();
    fs::write(data.join(&delete_blob), b"synthetic encrypted payload").unwrap();
    fs::write(data.join(&shared_blob), b"shared data fixture").unwrap();
    let make_entry = |id: &str, parent: Option<&str>, storage: Option<&String>| VaultEntry {
        id: id.into(),
        parent: parent.map(str::to_owned),
        name: id.into(),
        is_dir: storage.is_none(),
        size: 0,
        created_at: String::new(),
        storage_name: storage.cloned(),
    };
    let index = VaultIndex {
        entries: vec![
            make_entry("folder", None, None),
            make_entry("child", Some("folder"), Some(&delete_blob)),
            make_entry("shared-child", Some("folder"), Some(&shared_blob)),
            make_entry("outside", None, Some(&shared_blob)),
        ],
    };
    let key = Zeroizing::new([21u8; 32]);
    save_index(&repository, &index, &key).unwrap();
    let app = Backend {
        repository,
        meta: None,
        key: Some(key),
        index: Some(index),
        private_view: false,
        status: String::new(),
        error: String::new(),
        recovery_code: None,
        video_chunks: HashMap::new(),
        http_tokens: HashMap::new(),
    };
    (temporary, app, delete_blob, shared_blob)
}

fn confirmed() -> Vec<String> {
    ["folder", "child", "shared-child"]
        .into_iter()
        .map(str::to_owned)
        .collect()
}

#[test]
fn stale_confirmation_and_commit_failure_keep_index_and_blobs() {
    let (_temp, mut app, delete_blob, shared_blob) = fixture();
    let before = fs::read(app.repository.join("index.dat")).unwrap();
    assert!(
        delete_confirmed_entry(&mut app, "folder", &["folder".into()], save_index).is_err()
    );
    assert!(
        delete_confirmed_entry(&mut app, "folder", &confirmed(), |_, _, _| Err(
            "模拟索引保存失败".into()
        ))
        .is_err()
    );
    assert_eq!(fs::read(app.repository.join("index.dat")).unwrap(), before);
    assert_eq!(app.index.as_ref().unwrap().entries.len(), 4);
    assert!(app.repository.join("data").join(delete_blob).is_file());
    assert!(app.repository.join("data").join(shared_blob).is_file());
}

#[test]
fn folder_deletion_preserves_blobs_still_referenced_by_another_file() {
    let (_temp, mut app, delete_blob, shared_blob) = fixture();
    app.http_tokens.insert("child-token".into(), "child".into());
    let state = delete_confirmed_entry(&mut app, "folder", &confirmed(), save_index).unwrap();
    assert_eq!(state.entries.len(), 1);
    assert_eq!(state.entries[0].id, "outside");
    assert!(!app.repository.join("data").join(delete_blob).exists());
    assert!(app.repository.join("data").join(shared_blob).is_file());
    assert!(!app.http_tokens.contains_key("child-token"));
    assert!(state.error.is_empty());
}

#[test]
fn cleanup_failure_is_reported_without_deleting_unrelated_data() {
    let (_temp, mut app, blob, _) = fixture();
    let child = app.repository.join("data").join(blob);
    fs::remove_file(&child).unwrap();
    fs::create_dir(&child).unwrap();
    fs::write(child.join("sentinel"), b"leave this alone").unwrap();
    let state = delete_confirmed_entry(&mut app, "folder", &confirmed(), save_index).unwrap();
    assert!(state.error.contains("未能清理"));
    assert_eq!(state.entries.len(), 1);
    assert_eq!(
        fs::read(child.join("sentinel")).unwrap(),
        b"leave this alone"
    );
}

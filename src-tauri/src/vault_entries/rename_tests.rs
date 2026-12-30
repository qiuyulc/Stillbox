use super::*;
use crate::vault_storage::encrypt_file;
use std::collections::HashMap;
use zeroize::Zeroizing;

fn fixture() -> (tempfile::TempDir, Backend) {
    let temp = tempfile::tempdir().unwrap();
    let repository = temp.path().join("vault");
    fs::create_dir_all(repository.join("data")).unwrap();
    let plain = temp.path().join("fixture.txt");
    fs::write(&plain, b"synthetic file content").unwrap();
    let id = Uuid::new_v4().to_string();
    let key = Zeroizing::new([61; 32]);
    let size = encrypt_file(&plain, &repository.join("data").join(&id), &key).unwrap();
    let make_entry = |name: &str, parent: Option<&str>, folder: bool| VaultEntry {
        id: name.into(),
        name: name.into(),
        parent: parent.map(str::to_owned),
        is_dir: folder,
        size: if folder { 0 } else { size },
        created_at: "2000-01-01T00:00:00Z".into(),
        storage_name: (!folder).then(|| id.clone()),
    };
    let index = VaultIndex {
        entries: vec![
            make_entry("old.txt", None, false),
            make_entry("existing.txt", None, false),
            make_entry("private.txt", Some(PRIVATE_PARENT), false),
            make_entry("folder", None, true),
            make_entry("child.txt", Some("folder"), false),
        ],
    };
    save_index(&repository, &index, &key).unwrap();
    let app = Backend {
        repository,
        meta: None,
        key: Some(key),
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
    (temp, app)
}

#[test]
fn renaming_changes_only_index_and_preserves_restore_contents() {
    let (temp, mut app) = fixture();
    let entry = app.scoped_entry("old.txt").unwrap().clone();
    let blob = app
        .repository
        .join("data")
        .join(entry.storage_name.as_ref().unwrap());
    let before = fs::read(&blob).unwrap();
    app.http_tokens
        .insert("old-session".into(), entry.id.clone());

    rename_scoped_entry(&mut app, &entry.id, " 新名称.txt ", &entry.name, save_index).unwrap();

    let key = app.key.as_ref().unwrap();
    let index = load_index(&app.repository, key).unwrap();
    let saved = index.entries.iter().find(|e| e.id == entry.id).unwrap();
    assert_eq!(saved.name, "新名称.txt");
    assert_eq!(saved.parent, entry.parent);
    assert_eq!(saved.storage_name, entry.storage_name);
    assert_eq!(saved.created_at, entry.created_at);
    assert_eq!(saved.size, entry.size);
    assert_eq!(fs::read(blob).unwrap(), before);
    assert!(app.http_tokens.is_empty());
    let restored = temp.path().join(&saved.name);
    file_operations::restore(&app.repository, &index, saved, &restored, key).unwrap();
    assert_eq!(fs::read(restored).unwrap(), b"synthetic file content");
}

#[test]
fn invalid_conflicting_stale_and_failed_renames_leave_the_index_unchanged() {
    let (_temp, mut app) = fixture();
    let path = app.repository.join("index.dat");
    let before = fs::read(&path).unwrap();
    for name in [
        " ",
        ".",
        "..",
        "../outside",
        "a/b",
        "a\\b",
        "a\0b",
        "existing.txt",
    ] {
        assert!(
            rename_scoped_entry(&mut app, "old.txt", name, "old.txt", save_index).is_err(),
            "{name:?}"
        );
    }
    assert!(rename_scoped_entry(&mut app, "old.txt", "new.txt", "stale.txt", save_index).is_err());
    assert!(
        rename_scoped_entry(&mut app, "old.txt", "new.txt", "old.txt", |_, _, _| Err(Message::system("simulated write failure")))
        .is_err()
    );
    assert_eq!(fs::read(path).unwrap(), before);
    assert_eq!(app.scoped_entry("old.txt").unwrap().name, "old.txt");
}

#[test]
fn rename_obeys_vault_view_and_keeps_folder_children_attached() {
    let (_temp, mut app) = fixture();
    assert!(rename_scoped_entry(
        &mut app,
        "private.txt",
        "new.txt",
        "private.txt",
        save_index
    )
    .is_err());
    rename_scoped_entry(&mut app, "folder", "renamed-folder", "folder", save_index).unwrap();
    assert_eq!(
        app.scoped_entry("child.txt").unwrap().parent.as_deref(),
        Some("folder")
    );
    app.switch_directory_view(true).unwrap();
    // The matching name in the ordinary root does not conflict with the private root.
    rename_scoped_entry(
        &mut app,
        "private.txt",
        "existing.txt",
        "private.txt",
        save_index,
    )
    .unwrap();
    assert!(rename_scoped_entry(&mut app, "old.txt", "new.txt", "old.txt", save_index).is_err());
    app.locked();
    assert!(rename_scoped_entry(
        &mut app,
        "private.txt",
        "new.txt",
        "existing.txt",
        save_index
    )
    .is_err());
}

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
        status: None,
        error: None,
        recovery_code: None,
        video_chunks: HashMap::new(),
        active_transfer: Default::default(),
        preview_generation: 0,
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
        delete_confirmed_entry(&mut app, "folder", &confirmed(), |_, _, _| Err(Message::system("simulated write failure")))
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
    assert!(state.error.is_none());
}

#[test]
fn cleanup_failure_is_reported_without_deleting_unrelated_data() {
    let (_temp, mut app, blob, _) = fixture();
    let child = app.repository.join("data").join(blob);
    fs::remove_file(&child).unwrap();
    fs::create_dir(&child).unwrap();
    fs::write(child.join("sentinel"), b"leave this alone").unwrap();
    let state = delete_confirmed_entry(&mut app, "folder", &confirmed(), save_index).unwrap();
    assert_eq!(state.error, Some(Message::CleanupFailed { count: 1 }));
    assert_eq!(state.entries.len(), 1);
    assert_eq!(
        fs::read(child.join("sentinel")).unwrap(),
        b"leave this alone"
    );
}

fn string_ids(ids: &[&str]) -> Vec<String> {
    ids.iter().map(|id| (*id).to_owned()).collect()
}

fn add_batch_fixture_entry(app: &mut Backend, id: &str, name: &str, parent: Option<&str>) {
    let index = app.index.as_mut().unwrap();
    index.entries.push(VaultEntry {
        id: id.into(),
        parent: parent.map(str::to_owned),
        name: name.into(),
        is_dir: true,
        size: 0,
        created_at: String::new(),
        storage_name: None,
    });
    save_index(&app.repository, index, app.key.as_ref().unwrap()).unwrap();
}

#[test]
fn batch_move_commits_all_roots_together_and_invalidates_descendant_previews() {
    let (_temp, mut app, delete_blob, shared_blob) = fixture();
    add_batch_fixture_entry(&mut app, "destination", "destination", None);
    app.http_tokens.insert("child-token".into(), "child".into());
    app.http_tokens.insert("outside-token".into(), "outside".into());
    app.http_tokens.insert("other-token".into(), "destination".into());

    let selected = string_ids(&["folder", "outside"]);
    let destination = Some("destination".into());
    let before = fs::read(app.repository.join("index.dat")).unwrap();
    assert!(move_selected_entries(&mut app, &selected, None, destination.clone(), |_, _, _| Err(Message::system("simulated write failure"))).is_err());
    assert_eq!(fs::read(app.repository.join("index.dat")).unwrap(), before);
    assert_eq!(app.http_tokens.len(), 3);

    move_selected_entries(&mut app, &selected, None, destination.clone(), save_index).unwrap();
    let index = load_index(&app.repository, app.key.as_ref().unwrap()).unwrap();
    let parent = |id: &str| index.entries.iter().find(|item| item.id == id).unwrap().parent.as_deref();
    assert_eq!(parent("folder"), Some("destination"));
    assert_eq!(parent("outside"), Some("destination"));
    assert_eq!(parent("child"), Some("folder"));
    assert!(app.repository.join("data").join(delete_blob).is_file());
    assert!(app.repository.join("data").join(shared_blob).is_file());
    assert_eq!(app.http_tokens.len(), 1);
    assert!(app.http_tokens.contains_key("other-token"));
}

#[test]
fn batch_move_rejects_conflict_cycle_and_stale_or_duplicate_selection_atomically() {
    let (_temp, mut app, _, _) = fixture();
    add_batch_fixture_entry(&mut app, "destination", "destination", None);
    add_batch_fixture_entry(&mut app, "nested", "nested", Some("folder"));
    add_batch_fixture_entry(&mut app, "conflict", "outside", Some("destination"));
    add_batch_fixture_entry(&mut app, "private-destination", "hidden", Some(PRIVATE_PARENT));
    let before = fs::read(app.repository.join("index.dat")).unwrap();

    for (ids, target) in [
        (&["folder", "outside"][..], "destination"),
        (&["folder", "outside"], "nested"),
        (&["folder", "missing"], "destination"),
        (&["folder", "child"], "destination"),
        (&["folder", "folder"], "destination"),
        (&["folder"], "private-destination"),
        (&[], "destination"),
    ] {
        assert!(move_selected_entries(&mut app, &string_ids(ids), None, Some(target.into()), save_index).is_err());
        assert_eq!(fs::read(app.repository.join("index.dat")).unwrap(), before);
    }
}

#[test]
fn batch_delete_rejects_stale_or_duplicate_ids_and_preserves_files_on_commit_failure() {
    let (_temp, mut app, delete_blob, shared_blob) = fixture();
    let selected = string_ids(&["folder", "outside"]);
    let before = fs::read(app.repository.join("index.dat")).unwrap();
    let confirmed = string_ids(&["folder", "child", "shared-child", "outside"]);
    let duplicate = string_ids(&["folder", "child", "shared-child", "child"]);
    let mixed_scope = string_ids(&["folder", "child"]);
    for (roots, expected) in [(&selected, &duplicate), (&mixed_scope, &confirmed), (&selected, &confirmed)] {
        assert!(delete_selected_entries(&mut app, roots, expected, None, |_, _, _| Err(Message::system("simulated write failure"))).is_err());
        assert_eq!(fs::read(app.repository.join("index.dat")).unwrap(), before);
        assert!(app.repository.join("data").join(&delete_blob).is_file());
        assert!(app.repository.join("data").join(&shared_blob).is_file());
    }

    app.http_tokens.insert("child-token".into(), "child".into());
    app.http_tokens.insert("outside-token".into(), "outside".into());
    let state = delete_selected_entries(&mut app, &selected, &confirmed, None, save_index).unwrap();
    assert!(state.entries.is_empty());
    assert!(app.http_tokens.is_empty());
    assert!(!app.repository.join("data").join(delete_blob).exists());
    assert!(!app.repository.join("data").join(shared_blob).exists());
}

#[test]
fn batch_operations_treat_none_as_private_root_and_reject_mismatched_context() {
    let (_temp, mut app, _, _) = fixture();
    add_batch_fixture_entry(&mut app, "private-a", "A", Some(PRIVATE_PARENT));
    add_batch_fixture_entry(&mut app, "private-b", "B", Some(PRIVATE_PARENT));
    add_batch_fixture_entry(&mut app, "private-destination", "Destination", Some(PRIVATE_PARENT));
    let root = app.repository.clone();
    assert!(check_batch_context(&app, &root, true).is_err());
    assert!(check_batch_context(&app, &root.join("other"), false).is_err());
    let selected = string_ids(&["private-a", "private-b"]);
    assert!(move_selected_entries(&mut app, &selected, None, Some("folder".into()), save_index).is_err());

    app.private_view = true;
    assert!(check_batch_context(&app, &root, true).is_ok());
    move_selected_entries(&mut app, &selected, None, Some("private-destination".into()), save_index).unwrap();
    assert!(delete_selected_entries(&mut app, &selected, &selected, None, save_index).is_err());
    let state = delete_selected_entries(&mut app, &selected, &selected, Some("private-destination".into()), save_index).unwrap();
    assert_eq!(state.entries.len(), 1);
    assert_eq!(state.entries[0].id, "private-destination");
    assert!(app.index.as_ref().unwrap().entries.iter().any(|entry| entry.id == "outside"));
}

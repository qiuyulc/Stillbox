use super::*;
use crate::vault_auth::{apply_private_view, rewrap_password};
use crate::vault_state::VaultMeta;
use crate::{vault_storage::encrypt_file, video_preview::video_meta};
use std::collections::HashMap;
use zeroize::Zeroizing;

fn entry(id: &str, parent: Option<&str>, folder: bool) -> VaultEntry {
    VaultEntry {
        id: id.into(),
        parent: parent.map(str::to_owned),
        name: format!("{id}.mp4"),
        is_dir: folder,
        size: 9,
        created_at: String::new(),
        storage_name: (!folder).then(|| id.to_string()),
    }
}

fn fixture() -> (tempfile::TempDir, Backend) {
    let temp = tempfile::tempdir().unwrap();
    let app = Backend {
        repository: temp.path().to_owned(),
        meta: None,
        key: Some(Zeroizing::new([42u8; 32])),
        index: Some(VaultIndex {
            entries: vec![
                entry("ordinary", None, false),
                entry("private-folder", Some(PRIVATE_PARENT), true),
                entry("nested", Some("private-folder"), false),
                entry("private-root-file", Some(PRIVATE_PARENT), false),
            ],
        }),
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
fn private_entries_never_appear_in_ordinary_snapshots_or_open_by_id() {
    let (_temp, mut app) = fixture();
    let ordinary = app.snapshot();
    assert_eq!(
        ordinary
            .entries
            .iter()
            .map(|entry| entry.id.as_str())
            .collect::<Vec<_>>(),
        ["ordinary"]
    );
    assert!(!ordinary.private_view);
    assert!(app.scoped_entry("private-root-file").is_none());
    assert!(app.scoped_entry("nested").is_none());
    assert!(video_meta(&app, "private-root-file").is_none());
    assert!(app
        .resolve_directory(Some("private-folder".into()))
        .is_err());
    assert!(app.resolve_directory(Some(PRIVATE_PARENT.into())).is_err());
    assert_eq!(app.resolve_directory(None).unwrap(), None);

    let state = app.switch_directory_view(true).unwrap();
    assert!(state.private_view);
    assert!(!state.entries.iter().any(|entry| entry.id == "ordinary"));
    let root_file = state
        .entries
        .iter()
        .find(|entry| entry.id == "private-root-file")
        .unwrap();
    assert_eq!(root_file.parent, None);
    let nested = state
        .entries
        .iter()
        .find(|entry| entry.id == "nested")
        .unwrap();
    assert_eq!(nested.parent.as_deref(), Some("private-folder"));
    assert!(app.scoped_entry("ordinary").is_none());
    assert!(app.scoped_entry("nested").is_some());
    assert_eq!(
        app.resolve_directory(None).unwrap().as_deref(),
        Some(PRIVATE_PARENT)
    );
    assert!(app.resolve_directory(Some("private-folder".into())).is_ok());
}

#[test]
fn entering_requires_the_current_password_but_exiting_does_not() {
    let (_temp, mut app) = fixture();
    let original = "temporary fixture password";
    let changed = "changed fixture password";
    let active = app.key.as_ref().unwrap();
    let blank = VaultMeta {
        version: 1,
        password_salt: Vec::new(),
        recovery_salt: Vec::new(),
        password_nonce: Vec::new(),
        recovery_nonce: Vec::new(),
        wrapped_dek_password: Vec::new(),
        wrapped_dek_recovery: Vec::new(),
        created_at: "test fixture".into(),
    };
    let meta = rewrap_password(&app.repository, blank, active, original).unwrap();
    app.meta = Some(meta.clone());
    assert!(apply_private_view(&mut app, true, None).is_err());
    assert!(apply_private_view(&mut app, true, Some("wrong fixture password")).is_err());
    assert!(!app.private_view);
    assert!(
        apply_private_view(&mut app, true, Some(original))
            .unwrap()
            .private_view
    );
    assert!(
        !apply_private_view(&mut app, false, None)
            .unwrap()
            .private_view
    );

    // Another process updates the on-disk envelope. The old cached password must not work.
    rewrap_password(&app.repository, meta, app.key.as_ref().unwrap(), changed).unwrap();
    assert!(apply_private_view(&mut app, true, Some(original)).is_err());
    assert!(
        apply_private_view(&mut app, true, Some(changed))
            .unwrap()
            .private_view
    );

    app.locked();
    assert!(apply_private_view(&mut app, true, Some(changed)).is_err());
    assert!(!app.snapshot().private_view);
}

#[test]
fn leaving_private_or_locking_revokes_preview_access() {
    let (_temp, mut app) = fixture();
    app.switch_directory_view(true).unwrap();
    app.http_tokens
        .insert("fixture token".into(), "nested".into());
    app.video_chunks
        .insert("nested".into(), Arc::new(Vec::new()));
    app.switch_directory_view(false).unwrap();
    assert!(app.http_tokens.is_empty());
    assert!(app.video_chunks.is_empty());
    assert!(app.scoped_entry("nested").is_none());

    app.switch_directory_view(true).unwrap();
    app.locked();
    assert!(!app.snapshot().private_view);
    assert!(app.snapshot().entries.is_empty());
    assert!(app.switch_directory_view(true).is_err());
}

#[test]
fn moving_a_file_between_views_only_updates_the_index() {
    let (_temp, mut app) = fixture();
    let key = app.key.as_ref().unwrap();
    fs::create_dir(app.repository.join("data")).unwrap();
    let source = tempfile::NamedTempFile::new().unwrap();
    fs::write(source.path(), b"test blob").unwrap();
    let blob = app.repository.join("data").join("ordinary");
    encrypt_file(source.path(), &blob, key).unwrap();
    let initial = fs::read(&blob).unwrap();
    save_index(&app.repository, app.index.as_ref().unwrap(), key).unwrap();

    app.http_tokens
        .insert("test-preview".into(), "ordinary".into());
    let state = change_entry_visibility(&mut app, "ordinary", true, None).unwrap();
    assert!(!state.private_view && state.entries.is_empty());
    assert!(!app.http_tokens.contains_key("test-preview"));
    assert_eq!(fs::read(&blob).unwrap(), initial);
    let persisted = load_index(&app.repository, app.key.as_ref().unwrap()).unwrap();
    let moved = persisted
        .entries
        .iter()
        .find(|entry| entry.id == "ordinary")
        .unwrap();
    assert_eq!(moved.parent.as_deref(), Some(PRIVATE_PARENT));
    assert_eq!(moved.storage_name.as_deref(), Some("ordinary"));

    app.switch_directory_view(true).unwrap();
    let state = change_entry_visibility(&mut app, "ordinary", false, None).unwrap();
    assert!(state.private_view && !state.entries.iter().any(|entry| entry.id == "ordinary"));
    app.switch_directory_view(false).unwrap();
    assert_eq!(app.scoped_entry("ordinary").unwrap().parent, None);
    assert_eq!(fs::read(blob).unwrap(), initial);
}

#[test]
fn privacy_move_rejects_locked_out_of_view_or_same_name_files() {
    let (_temp, mut app) = fixture();
    let mut duplicate = entry("duplicate", Some(PRIVATE_PARENT), false);
    duplicate.name = "ordinary.mp4".into();
    app.index.as_mut().unwrap().entries.push(duplicate);
    save_index(
        &app.repository,
        app.index.as_ref().unwrap(),
        app.key.as_ref().unwrap(),
    )
    .unwrap();
    let before = fs::read(app.repository.join("index.dat")).unwrap();
    assert_eq!(change_entry_visibility(&mut app, "ordinary", true, None)
        .unwrap_err(), Message::PrivateConflict);
    assert!(change_entry_visibility(&mut app, "nested", true, None).is_err());
    app.switch_directory_view(true).unwrap();
    assert!(change_entry_visibility(&mut app, "private-folder", true, None).is_err());
    app.locked();
    assert!(change_entry_visibility(&mut app, "ordinary", true, None).is_err());
    assert_eq!(fs::read(app.repository.join("index.dat")).unwrap(), before);
}

#[test]
fn moving_a_folder_updates_only_its_parent_and_revokes_descendant_previews() {
    let (_temp, mut app) = fixture();
    app.index.as_mut().unwrap().entries.extend([
        entry("outer", None, true),
        entry("folder", Some("outer"), true),
        entry("subfolder", Some("folder"), true),
        entry("movie", Some("subfolder"), false),
    ]);
    let ids = ["folder", "subfolder", "movie"].map(str::to_owned);
    let key = app.key.as_ref().unwrap();
    save_index(&app.repository, app.index.as_ref().unwrap(), key).unwrap();
    app.http_tokens
        .insert("movie-preview".into(), "movie".into());
    app.video_chunks
        .insert("movie".into(), Arc::new(Vec::new()));
    app.http_tokens
        .insert("other-preview".into(), "ordinary".into());
    let state = change_entry_visibility(&mut app, "folder", true, Some(&ids)).unwrap();
    assert!(state.entries.iter().all(|item| !ids.contains(&item.id)));
    assert!(app.scoped_entry("movie").is_none());
    assert!(!app.http_tokens.contains_key("movie-preview"));
    assert!(!app.video_chunks.contains_key("movie"));
    assert!(app.http_tokens.contains_key("other-preview"));

    let state = app.switch_directory_view(true).unwrap();
    assert_eq!(
        state
            .entries
            .iter()
            .find(|item| item.id == "folder")
            .unwrap()
            .parent,
        None
    );
    assert_eq!(
        app.scoped_entry("subfolder").unwrap().parent.as_deref(),
        Some("folder")
    );
    assert_eq!(
        app.scoped_entry("movie").unwrap().parent.as_deref(),
        Some("subfolder")
    );
    assert_eq!(
        app.scoped_entry("movie").unwrap().storage_name.as_deref(),
        Some("movie")
    );
    change_entry_visibility(&mut app, "folder", false, Some(&ids)).unwrap();
    app.switch_directory_view(false).unwrap();
    let persisted = load_index(&app.repository, app.key.as_ref().unwrap()).unwrap();
    assert_eq!(
        persisted
            .entries
            .iter()
            .find(|item| item.id == "folder")
            .unwrap()
            .parent,
        None
    );
    assert_eq!(
        app.scoped_entry("movie").unwrap().parent.as_deref(),
        Some("subfolder")
    );
}

#[test]
fn folder_move_rejects_name_conflicts_and_stale_or_missing_confirmation() {
    let (_temp, mut app) = fixture();
    let mut conflict = entry("conflicting-folder", None, true);
    conflict.name = "private-folder.mp4".into();
    app.index.as_mut().unwrap().entries.push(conflict);
    save_index(
        &app.repository,
        app.index.as_ref().unwrap(),
        app.key.as_ref().unwrap(),
    )
    .unwrap();
    let before = fs::read(app.repository.join("index.dat")).unwrap();
    let moving_in = ["conflicting-folder".to_string()];
    assert_eq!(change_entry_visibility(&mut app, "conflicting-folder", true, Some(&moving_in))
            .unwrap_err(), Message::PrivateConflict);
    assert!(change_entry_visibility(&mut app, "outer", true, None).is_err());
    app.switch_directory_view(true).unwrap();
    let moving_out = ["private-folder", "nested"].map(str::to_owned);
    assert_eq!(change_entry_visibility(&mut app, "private-folder", false, Some(&moving_out))
            .unwrap_err(), Message::PublicConflict);
    assert_eq!(fs::read(app.repository.join("index.dat")).unwrap(), before);

    app.index
        .as_mut()
        .unwrap()
        .entries
        .retain(|item| item.id != "conflicting-folder");
    save_index(
        &app.repository,
        app.index.as_ref().unwrap(),
        app.key.as_ref().unwrap(),
    )
    .unwrap();
    let before = fs::read(app.repository.join("index.dat")).unwrap();
    assert_eq!(change_entry_visibility(&mut app, "private-folder", false, None)
            .unwrap_err(), Message::FolderConfirmationRequired);
    assert_eq!(change_entry_visibility(&mut app, "private-folder", false, Some(&moving_out[..1]))
            .unwrap_err(), Message::FolderContentsChanged);
    assert_eq!(fs::read(app.repository.join("index.dat")).unwrap(), before);
    assert_eq!(
        app.scoped_entry("nested").unwrap().parent.as_deref(),
        Some("private-folder")
    );
}

#[test]
fn importing_into_private_root_is_persisted_without_a_visible_root_entry() {
    let (_temp, mut app) = fixture();
    let origin = tempfile::tempdir().unwrap();
    let source = origin.path().join("fixture.txt");
    fs::write(&source, b"fixture").unwrap();
    let key = app.key.as_ref().unwrap();
    save_index(&app.repository, app.index.as_ref().unwrap(), key).unwrap();
    app.switch_directory_view(true).unwrap();
    let key = app.key.as_ref().unwrap();
    let parent = app.resolve_directory(None).unwrap();
    let imported = file_operations::import_copies(
        &app.repository,
        &[file_operations::ImportSource { path: source.display().to_string(), name: None }],
        parent,
        key,
        false,
        &mut transfer::Progress::new(None),
    )
    .unwrap();
    app.index = Some(imported.index);
    assert!(app
        .snapshot()
        .entries
        .iter()
        .any(|entry| entry.name == "fixture.txt" && entry.parent.is_none()));
    app.switch_directory_view(false).unwrap();
    assert!(!app
        .snapshot()
        .entries
        .iter()
        .any(|entry| entry.name == "fixture.txt"));
    let persisted = load_index(&app.repository, app.key.as_ref().unwrap()).unwrap();
    assert!(persisted
        .entries
        .iter()
        .any(|entry| entry.name == "fixture.txt"
            && entry.parent.as_deref() == Some(PRIVATE_PARENT)));
    assert!(!persisted
        .entries
        .iter()
        .any(|entry| entry.id == PRIVATE_PARENT));
    assert_eq!(fs::read(source).unwrap(), b"fixture");
}

#[test]
fn locking_while_import_runs_revokes_access_and_rejects_late_results() {
    let (temp, mut app) = fixture();
    // Use an empty index and an independent source folder for a real disk import.
    save_index(temp.path(), &VaultIndex::default(), app.key.as_ref().unwrap()).unwrap();
    let original = tempfile::tempdir().unwrap();
    let file = original.path().join("demo.txt");
    fs::write(&file, b"transfer test").unwrap();
    app.http_tokens.insert("token".into(), "ordinary".into());
    let mut job = transfer::Job::begin(&mut app, None).unwrap();
    assert!(transfer::Job::begin(&mut app, None).is_err());

    app.locked();
    assert!(app.key.is_none() && app.index.is_none() && app.http_tokens.is_empty());
    assert!(app.scoped_entry("ordinary").is_none());
    assert_eq!(app.snapshot().status, Some(Message::TransferLocked));
    assert!(app.ensure_idle().is_err());

    let result = file_operations::import_copies(
        &job.repository, &[file_operations::ImportSource { path: file.display().to_string(), name: None }], None, &job.key, false, &mut job.progress,
    );
    let mut notice = None;
    assert!(job.finish(&mut app, result, Message::BackgroundImportCompleted, |message| notice = Some(message.clone())).is_err());
    assert_eq!(notice, Some(Message::BackgroundImportCompleted));
    assert!(app.ensure_idle().is_ok());
    assert!(app.snapshot().entries.is_empty() && app.index.is_none());
    let persisted = load_index(temp.path(), &[42; 32]).unwrap();
    assert_eq!(persisted.entries[0].name, "demo.txt");
    assert_eq!(fs::read(file).unwrap(), b"transfer test");
}

#[test]
fn transfer_release_handles_errors_and_never_forwards_private_details_after_lock() {
    let (_temp, mut app) = fixture();
    let job = transfer::Job::begin(&mut app, None).unwrap();
    let failure: Result<(), Message> = Err(Message::system("file name"));
    assert_eq!(job.finish(&mut app, failure.clone(), Message::BackgroundImportCompleted, |_| panic!()), failure);
    drop(transfer::Job::begin(&mut app, None).unwrap());
    let job = transfer::Job::begin(&mut app, None).unwrap();
    app.locked();
    let error = job.finish(&mut app, failure, Message::BackgroundImportCompleted, |message| {
        assert_eq!(*message, Message::BackgroundTransferFailed);
    }).unwrap_err();
    assert_eq!(error, Message::VaultLocked);
    assert!(app.ensure_idle().is_ok());
}

#[test]
fn cancelling_before_lock_reports_only_cancellation_and_releases_the_job() {
    let (_temp, mut app) = fixture();
    let job = transfer::Job::begin(&mut app, None).unwrap();
    app.locked();
    let cancelled: Result<(), Message> = Err(Message::TransferCancelled);
    let result = job.finish(&mut app, cancelled, Message::BackgroundImportCompleted, |message| {
        assert_eq!(*message, Message::TransferCancelled);
    });
    assert_eq!(result, Err(Message::VaultLocked));
    assert_eq!(app.snapshot().status, Some(Message::TransferCancelled));
    assert!(app.snapshot().entries.is_empty());
    assert!(app.ensure_idle().is_ok());
}

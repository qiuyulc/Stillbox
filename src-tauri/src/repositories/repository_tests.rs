use super::*;
use std::collections::HashMap;
use uuid::Uuid;

struct TempTree(PathBuf);
impl TempTree {
    fn new() -> Self {
        let path = std::env::temp_dir().join(format!("stillbox-scan-{}", Uuid::new_v4()));
        fs::create_dir(&path).unwrap();
        Self(path)
    }
}
impl Drop for TempTree {
    fn drop(&mut self) {
        let _ = fs::remove_dir_all(&self.0);
    }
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
    assert_eq!(
        result.repositories,
        vec![
            root.display().to_string(),
            root.join("文稿").join("资料").display().to_string()
        ]
    );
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
    std::os::unix::fs::symlink(external.0.join("vault.meta"), mixed.join("vault.meta"))
        .unwrap();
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
fn recent_paths_go_unavailable_and_return_without_being_removed() {
    let tree = TempTree::new();
    let config = tree.0.join("config.json");
    let vault = fs::canonicalize(&tree.0).unwrap().join("portable");
    let new_path = tree.0.join("moved");
    mark(&vault);
    update_repository_config(&config, &vault, true, None).unwrap();
    assert!(read_recent_repositories(&config)[0].available);
    fs::rename(&vault, &new_path).unwrap();
    let recent = read_recent_repositories(&config);
    assert_eq!(recent.len(), 1);
    assert_eq!(recent[0].path, vault.to_str().unwrap());
    assert!(!recent[0].available);
    fs::rename(&new_path, &vault).unwrap();
    assert!(read_recent_repositories(&config)[0].available);
    fs::rename(&vault, &new_path).unwrap();
    update_repository_config(&config, &new_path, true, Some(&vault)).unwrap();
    let recent = read_recent_repositories(&config);
    assert_eq!(recent.len(), 1);
    assert_eq!(
        recent[0].path,
        fs::canonicalize(&new_path).unwrap().to_str().unwrap()
    );
    assert!(recent[0].available);
}

#[test]
fn forgetting_last_entry_does_not_touch_the_repository_or_restore_the_entry() {
    let tree = TempTree::new();
    let config = tree.0.join("config.json");
    let vault = fs::canonicalize(&tree.0).unwrap().join("vault");
    mark(&vault);
    let legacy = serde_json::json!({ "repository": vault });
    fs::write(&config, serde_json::to_vec(&legacy).unwrap()).unwrap();
    assert_eq!(read_recent_repositories(&config).len(), 1);
    update_repository_config(&config, &vault, false, Some(&vault)).unwrap();
    assert!(read_recent_repositories(&config).is_empty());
    assert_eq!(load_config_at(&config).unwrap().repository, vault);
    assert_eq!(fs::read(vault.join("vault.meta")).unwrap(), b"marker only");
    assert_eq!(fs::read(vault.join("index.dat")).unwrap(), b"marker only");
}

#[test]
fn recent_and_relocate_reject_missing_or_empty_destinations_without_creating_anything() {
    let tree = TempTree::new();
    let current = tree.0.join("current");
    let missing = tree.0.join("missing");
    let empty = tree.0.join("empty");
    fs::create_dir(&empty).unwrap();
    let state = Arc::new(Mutex::new(Backend {
        repository: current.clone(),
        meta: None,
        key: None,
        index: None,
        private_view: false,
        status: String::new(),
        error: String::new(),
        recovery_code: None,
        video_chunks: HashMap::new(),
        http_tokens: HashMap::new(),
    }));
    assert!(switch_repository(&state, missing.clone(), true, None).is_err());
    assert!(switch_repository(&state, empty.clone(), true, Some(&missing)).is_err());
    assert_eq!(state.lock().unwrap().repository, current);
    assert!(!missing.exists());
    assert_eq!(fs::read_dir(empty).unwrap().count(), 0);
}

#[test]
fn reads_legacy_config_and_keeps_recent_paths_unique_and_bounded() {
    let config: AppConfig = serde_json::from_str(r#"{"repository":"/old"}"#).unwrap();
    assert!(config.recent_repositories.is_none());
    let mut recent = Vec::new();
    for n in 0..12 {
        remember_repository(&mut recent, &PathBuf::from(format!("vault{n}")));
    }
    remember_repository(&mut recent, Path::new("vault5"));
    assert_eq!(recent.len(), RECENT_REPOSITORY_LIMIT);
    assert_eq!(recent[0], PathBuf::from("vault5"));
    assert_eq!(
        recent
            .iter()
            .filter(|path| path.as_path() == Path::new("vault5"))
            .count(),
        1
    );
}

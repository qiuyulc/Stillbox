use serde::{Deserialize, Serialize};
use std::{
    fs,
    io::ErrorKind,
    path::{Path, PathBuf},
    sync::Mutex,
};

const VERSION: u32 = 1;
static WRITE_LOCK: Mutex<()> = Mutex::new(());

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq, Eq)]
#[serde(deny_unknown_fields)]
pub struct Binding {
    key: String,
    shift: bool,
}

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq, Eq)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
pub struct Shortcuts {
    search: Binding,
    new_folder: Binding,
    lock: Binding,
}

impl Shortcuts {
    fn validate(&self) -> Result<(), String> {
        let values = [&self.search, &self.new_folder, &self.lock];
        for (i, binding) in values.iter().enumerate() {
            let reserved = if binding.shift { "hqwz" } else { "achmqvwxz" };
            let bytes = binding.key.as_bytes();
            if bytes.len() != 1
                || !(bytes[0].is_ascii_lowercase() || bytes[0].is_ascii_digit())
                || reserved.contains(binding.key.as_str())
            {
                return Err("包含不可用的快捷键组合".into());
            }
            if values[..i].contains(binding) {
                return Err("快捷键组合不能重复".into());
            }
        }
        Ok(())
    }
}

#[derive(Debug, Serialize, Deserialize)]
struct Preferences {
    version: u32,
    shortcuts: Shortcuts,
}

fn path() -> PathBuf {
    super::config_path().with_file_name("preferences.json")
}

fn read_at(path: &Path) -> Result<Option<Shortcuts>, String> {
    let data = match fs::read(path) {
        Ok(bytes) => bytes,
        Err(err) if err.kind() == ErrorKind::NotFound => return Ok(None),
        Err(_) => return Err("无法读取应用设置".into()),
    };
    let prefs: Preferences =
        serde_json::from_slice(&data).map_err(|_| "应用设置文件格式不正确".to_string())?;
    if prefs.version != VERSION {
        return Err("应用设置版本不受支持".into());
    }
    prefs.shortcuts.validate()?;
    Ok(Some(prefs.shortcuts))
}

fn save_at(path: &Path, shortcuts: Shortcuts, only_if_missing: bool) -> Result<Shortcuts, String> {
    let _lock = WRITE_LOCK
        .lock()
        .map_err(|_| "应用设置暂不可用".to_string())?;
    if only_if_missing {
        if let Some(saved) = read_at(path)? {
            return Ok(saved);
        }
    }
    shortcuts.validate()?;
    let parent = path
        .parent()
        .ok_or_else(|| "应用设置目录无效".to_string())?;
    fs::create_dir_all(parent).map_err(|_| "无法创建应用设置目录".to_string())?;
    let data = serde_json::to_vec_pretty(&Preferences {
        version: VERSION,
        shortcuts: shortcuts.clone(),
    })
    .map_err(|_| "无法保存应用设置".to_string())?;
    super::atomic_write(path, &data).map_err(|_| "无法保存应用设置，原配置未更改".to_string())?;
    Ok(shortcuts)
}

#[tauri::command]
pub fn get_app_preferences() -> Result<Option<Shortcuts>, String> {
    read_at(&path())
}

#[tauri::command]
pub fn save_app_preferences(
    shortcuts: Shortcuts,
    only_if_missing: bool,
) -> Result<Shortcuts, String> {
    save_at(&path(), shortcuts, only_if_missing)
}

#[cfg(test)]
mod tests {
    use super::*;
    fn settings(key: &str) -> Shortcuts {
        Shortcuts {
            search: Binding {
                key: key.into(),
                shift: false,
            },
            new_folder: Binding {
                key: "n".into(),
                shift: true,
            },
            lock: Binding {
                key: "l".into(),
                shift: true,
            },
        }
    }
    #[test]
    fn migration_does_not_replace_existing_settings() {
        let temp = tempfile::tempdir().unwrap();
        let path = temp.path().join("config").join("preferences.json");
        assert_eq!(read_at(&path).unwrap(), None);
        let legacy = settings("k");
        assert_eq!(save_at(&path, legacy.clone(), true).unwrap(), legacy);
        assert_eq!(save_at(&path, settings("j"), true).unwrap(), legacy);
        let updated = settings("j");
        assert_eq!(save_at(&path, updated.clone(), false).unwrap(), updated);
        assert_eq!(read_at(&path).unwrap(), Some(updated));
    }
    #[test]
    fn invalid_bindings_do_not_change_saved_preferences() {
        let temp = tempfile::tempdir().unwrap();
        let path = temp.path().join("preferences.json");
        let before = settings("f");
        save_at(&path, before.clone(), false).unwrap();
        let mut duplicate = before.clone();
        duplicate.search = duplicate.new_folder.clone();
        assert!(save_at(&path, duplicate, false).is_err());
        assert!(save_at(&path, settings("q"), false).is_err());
        assert_eq!(read_at(&path).unwrap(), Some(before));
    }
}

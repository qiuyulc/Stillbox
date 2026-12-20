use crate::focus_lock::{FocusLock, FocusLockDelay};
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

#[derive(Debug, Default, Clone, Copy, Serialize, Deserialize, PartialEq, Eq)]
pub enum Language {
    #[default]
    #[serde(rename = "system")]
    System,
    #[serde(rename = "zh-CN")]
    SimplifiedChinese,
    #[serde(rename = "en")]
    English,
}

#[derive(Debug, Default, Clone, Copy, Serialize, Deserialize, PartialEq, Eq)]
#[serde(rename_all = "lowercase")]
pub enum Appearance {
    #[default]
    Dark,
    Light,
    System,
}

impl Appearance {
    fn native(self) -> Option<tauri::Theme> {
        match self {
            Self::Dark => Some(tauri::Theme::Dark),
            Self::Light => Some(tauri::Theme::Light),
            Self::System => None,
        }
    }
}

#[derive(Debug, Serialize, Deserialize)]
pub struct Preferences {
    version: u32,
    #[serde(default)]
    shortcuts: Option<Shortcuts>,
    #[serde(default)]
    language: Language,
    #[serde(default)]
    theme: Appearance,
    #[serde(default, rename = "focusLock")]
    focus_lock: FocusLockDelay,
}

impl Default for Preferences {
    fn default() -> Self {
        Self {
            version: VERSION,
            shortcuts: None,
            language: Language::System,
            theme: Appearance::Dark,
            focus_lock: FocusLockDelay::default(),
        }
    }
}

fn path() -> PathBuf {
    crate::repositories::config_path().with_file_name("preferences.json")
}

fn read_at(path: &Path) -> Result<Preferences, String> {
    let data = match fs::read(path) {
        Ok(bytes) => bytes,
        Err(err) if err.kind() == ErrorKind::NotFound => return Ok(Preferences::default()),
        Err(_) => return Err("无法读取应用设置".into()),
    };
    let prefs: Preferences =
        serde_json::from_slice(&data).map_err(|_| "应用设置文件格式不正确".to_string())?;
    if prefs.version != VERSION {
        return Err("应用设置版本不受支持".into());
    }
    if let Some(shortcuts) = &prefs.shortcuts {
        shortcuts.validate()?;
    }
    Ok(prefs)
}

fn commit(path: &Path, prefs: &Preferences) -> Result<(), String> {
    let parent = path
        .parent()
        .ok_or_else(|| "应用设置目录无效".to_string())?;
    fs::create_dir_all(parent).map_err(|_| "无法创建应用设置目录".to_string())?;
    let data = serde_json::to_vec_pretty(prefs).map_err(|_| "无法保存应用设置".to_string())?;
    crate::vault_storage::atomic_write(path, &data).map_err(|_| "无法保存应用设置，原配置未更改".to_string())
}

fn save_at(
    path: &Path,
    shortcuts: Shortcuts,
    only_if_missing: bool,
) -> Result<Preferences, String> {
    let _lock = WRITE_LOCK
        .lock()
        .map_err(|_| "应用设置暂不可用".to_string())?;
    let mut prefs = read_at(path)?;
    if only_if_missing && prefs.shortcuts.is_some() {
        return Ok(prefs);
    }
    shortcuts.validate()?;
    prefs.shortcuts = Some(shortcuts);
    commit(path, &prefs)?;
    Ok(prefs)
}

fn save_language_at(path: &Path, language: Language) -> Result<Preferences, String> {
    let _lock = WRITE_LOCK
        .lock()
        .map_err(|_| "应用设置暂不可用".to_string())?;
    let mut prefs = read_at(path)?;
    prefs.language = language;
    commit(path, &prefs)?;
    Ok(prefs)
}

#[tauri::command]
pub fn get_app_preferences() -> Result<Preferences, String> {
    read_at(&path())
}

#[tauri::command]
pub fn save_app_preferences(
    shortcuts: Shortcuts,
    only_if_missing: bool,
) -> Result<Preferences, String> {
    save_at(&path(), shortcuts, only_if_missing)
}

#[tauri::command]
pub fn save_app_language(language: Language) -> Result<Preferences, String> {
    save_language_at(&path(), language)
}

fn save_theme_at(path: &Path, theme: Appearance) -> Result<Preferences, String> {
    let _lock = WRITE_LOCK
        .lock()
        .map_err(|_| "应用设置暂不可用".to_string())?;
    let mut prefs = read_at(path)?;
    prefs.theme = theme;
    commit(path, &prefs)?;
    Ok(prefs)
}

pub fn apply_saved_preferences(app: &tauri::AppHandle) {
    use tauri::Manager;
    let prefs = read_at(&path()).unwrap_or_default();
    app.set_theme(prefs.theme.native());
    app.state::<FocusLock>().configure(prefs.focus_lock);
}

fn save_focus_lock_at(path: &Path, delay: FocusLockDelay) -> Result<Preferences, String> {
    let _lock = WRITE_LOCK.lock().map_err(|_| "应用设置暂不可用".to_string())?;
    let mut prefs = read_at(path)?;
    prefs.focus_lock = delay;
    commit(path, &prefs)?;
    Ok(prefs)
}

#[tauri::command]
pub fn save_focus_lock(delay: FocusLockDelay, focus_lock: tauri::State<'_, FocusLock>) -> Result<Preferences, String> {
    let prefs = save_focus_lock_at(&path(), delay)?;
    focus_lock.configure(prefs.focus_lock);
    Ok(prefs)
}

#[tauri::command]
pub fn save_app_theme(theme: Appearance, app: tauri::AppHandle) -> Result<Preferences, String> {
    let prefs = save_theme_at(&path(), theme)?;
    app.set_theme(prefs.theme.native());
    Ok(prefs)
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
        assert_eq!(read_at(&path).unwrap().shortcuts, None);
        let legacy = settings("k");
        assert_eq!(
            save_at(&path, legacy.clone(), true).unwrap().shortcuts,
            Some(legacy.clone())
        );
        assert_eq!(
            save_at(&path, settings("j"), true).unwrap().shortcuts,
            Some(legacy)
        );
        let updated = settings("j");
        assert_eq!(
            save_at(&path, updated.clone(), false).unwrap().shortcuts,
            Some(updated.clone())
        );
        assert_eq!(read_at(&path).unwrap().shortcuts, Some(updated));
    }
    #[test]
    fn older_preferences_and_language_updates_preserve_shortcuts() {
        let temp = tempfile::tempdir().unwrap();
        let path = temp.path().join("preferences.json");
        let old = settings("k");
        fs::write(
            &path,
            serde_json::to_vec(&serde_json::json!({ "version": VERSION, "shortcuts": old }))
                .unwrap(),
        )
        .unwrap();
        assert_eq!(read_at(&path).unwrap().language, Language::System);
        assert_eq!(
            save_language_at(&path, Language::English)
                .unwrap()
                .shortcuts,
            Some(old)
        );
        assert_eq!(
            save_at(&path, settings("j"), false).unwrap().language,
            Language::English
        );
        assert_eq!(read_at(&path).unwrap().language, Language::English);
    }
    #[test]
    fn theme_defaults_dark_and_other_preferences_survive_round_trips() {
        let temp = tempfile::tempdir().unwrap();
        let path = temp.path().join("preferences.json");
        let shortcuts = settings("k");
        fs::write(
            &path,
            serde_json::to_vec(&serde_json::json!({
                "version": VERSION, "shortcuts": shortcuts, "language": "en"
            }))
            .unwrap(),
        )
        .unwrap();
        assert_eq!(read_at(&path).unwrap().theme, Appearance::Dark);
        let light = save_theme_at(&path, Appearance::Light).unwrap();
        assert_eq!(light.shortcuts, Some(shortcuts));
        assert_eq!(light.language, Language::English);
        assert_eq!(read_at(&path).unwrap().theme, Appearance::Light);
        assert_eq!(
            save_at(&path, settings("j"), false).unwrap().theme,
            Appearance::Light
        );
        assert_eq!(
            save_language_at(&path, Language::System).unwrap().theme,
            Appearance::Light
        );
        assert_eq!(
            save_theme_at(&path, Appearance::Dark).unwrap().theme,
            Appearance::Dark
        );
    }
    #[test]
    fn system_appearance_is_saved_without_a_native_override() {
        let temp = tempfile::tempdir().unwrap();
        let path = temp.path().join("preferences.json");
        save_theme_at(&path, Appearance::Light).unwrap();
        assert_eq!(
            save_theme_at(&path, Appearance::System).unwrap().theme,
            Appearance::System
        );
        assert_eq!(read_at(&path).unwrap().theme, Appearance::System);
        assert!(Appearance::System.native().is_none());
    }
    #[test]
    fn focus_lock_defaults_on_and_is_independent_of_other_preferences() {
        let temp = tempfile::tempdir().unwrap();
        let path = temp.path().join("preferences.json");
        fs::write(&path, br#"{"version":1,"theme":"light","language":"en"}"#).unwrap();
        assert_eq!(read_at(&path).unwrap().focus_lock, FocusLockDelay::ThirtySeconds);
        let saved = save_focus_lock_at(&path, FocusLockDelay::Off).unwrap();
        assert_eq!(saved.theme, Appearance::Light);
        assert_eq!(saved.language, Language::English);
        assert_eq!(save_theme_at(&path, Appearance::Dark).unwrap().focus_lock, FocusLockDelay::Off);
        assert_eq!(read_at(&path).unwrap().focus_lock, FocusLockDelay::Off);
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
        assert_eq!(read_at(&path).unwrap().shortcuts, Some(before));
    }
}

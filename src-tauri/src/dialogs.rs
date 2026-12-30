use crate::focus_lock;
use crate::messages::Message;
use rfd::AsyncFileDialog;
use std::path::PathBuf;
use tauri::State;

// The OS renders these dialogs outside React. Read just the title fields
// from the same bundled catalogs used by the webview.
#[derive(serde::Deserialize)]
pub(crate) struct DialogTitles {
    pub dialog_import_files: String,
    pub dialog_import_folder: String,
    pub dialog_export_file: String,
    pub dialog_export_folder: String,
    pub dialog_backup_source: String,
    pub dialog_backup_destination: String,
    pub dialog_relocate_repository: String,
    pub dialog_choose_repository: String,
    pub dialog_find_repositories: String,
}

pub(crate) fn file_dialog_titles(locale: Option<&str>) -> &'static DialogTitles {
    use std::sync::OnceLock;
    static EN: OnceLock<DialogTitles> = OnceLock::new();
    static ZH: OnceLock<DialogTitles> = OnceLock::new();
    let (cache, catalog) = if locale == Some("en") {
        (&EN, include_str!("../../src/lib/i18n/en.json"))
    } else {
        (&ZH, include_str!("../../src/lib/i18n/zh-CN.json"))
    };
    cache.get_or_init(|| serde_json::from_str(catalog).expect("invalid native dialog titles"))
}

#[tauri::command]
pub(crate) async fn pick_files(
    locale: Option<String>,
    focus: State<'_, focus_lock::FocusLock>,
    window: tauri::WebviewWindow,
) -> Result<Vec<String>, Message> {
    let _dialog = focus.file_dialog();
    Ok(AsyncFileDialog::new()
        .set_parent(&window)
        .set_title(
            file_dialog_titles(locale.as_deref())
                .dialog_import_files
                .as_str(),
        )
        .pick_files()
        .await
        .unwrap_or_default()
        .into_iter()
        .map(|item| item.path().display().to_string())
        .collect())
}

#[tauri::command]
pub(crate) async fn pick_folder(
    locale: Option<String>,
    focus: State<'_, focus_lock::FocusLock>,
    window: tauri::WebviewWindow,
) -> Result<Option<String>, Message> {
    let _dialog = focus.file_dialog();
    Ok(AsyncFileDialog::new()
        .set_parent(&window)
        .set_title(
            file_dialog_titles(locale.as_deref())
                .dialog_import_folder
                .as_str(),
        )
        .pick_folder()
        .await
        .map(|item| item.path().display().to_string()))
}

#[tauri::command]
pub(crate) async fn pick_export_file(
    name: String,
    locale: Option<String>,
    focus: State<'_, focus_lock::FocusLock>,
    window: tauri::WebviewWindow,
) -> Result<Option<String>, Message> {
    let _dialog = focus.file_dialog();
    Ok(AsyncFileDialog::new()
        .set_parent(&window)
        .set_title(
            file_dialog_titles(locale.as_deref())
                .dialog_export_file
                .as_str(),
        )
        .set_file_name(name)
        .save_file()
        .await
        .map(|item| item.path().display().to_string()))
}

#[tauri::command]
pub(crate) async fn pick_export_folder(
    locale: Option<String>,
    focus: State<'_, focus_lock::FocusLock>,
    window: tauri::WebviewWindow,
) -> Result<Option<String>, Message> {
    let _dialog = focus.file_dialog();
    Ok(AsyncFileDialog::new()
        .set_parent(&window)
        .set_title(
            file_dialog_titles(locale.as_deref())
                .dialog_export_folder
                .as_str(),
        )
        .pick_folder()
        .await
        .map(|item| item.path().display().to_string()))
}

#[tauri::command]
pub(crate) async fn pick_backup_directory(
    source: bool,
    locale: Option<String>,
    focus: State<'_, focus_lock::FocusLock>,
    window: tauri::WebviewWindow,
) -> Result<Option<PathBuf>, Message> {
    let _dialog = focus.file_dialog();
    let title = if source {
        file_dialog_titles(locale.as_deref())
            .dialog_backup_source
            .as_str()
    } else {
        file_dialog_titles(locale.as_deref())
            .dialog_backup_destination
            .as_str()
    };
    Ok(AsyncFileDialog::new()
        .set_parent(&window)
        .set_title(title)
        .pick_folder()
        .await
        .map(|item| item.path().to_path_buf()))
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn native_dialog_titles_load_in_both_languages() {
        let en = file_dialog_titles(Some("en"));
        let zh = file_dialog_titles(Some("zh-CN"));
        assert_ne!(en.dialog_import_files, zh.dialog_import_files);
        assert_eq!(
            file_dialog_titles(None).dialog_choose_repository,
            zh.dialog_choose_repository
        );
    }
}

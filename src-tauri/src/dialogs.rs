use crate::focus_lock;
use rfd::AsyncFileDialog;
use std::path::PathBuf;
use tauri::State;

pub(crate) fn file_dialog_title(
    locale: Option<&str>,
    chinese: &'static str,
    english: &'static str,
) -> &'static str {
    if locale == Some("en") {
        english
    } else {
        chinese
    }
}

#[tauri::command]
pub(crate) async fn pick_files(
    locale: Option<String>,
    focus: State<'_, focus_lock::FocusLock>,
    window: tauri::WebviewWindow,
) -> Result<Vec<String>, String> {
    let _dialog = focus.file_dialog();
    Ok(AsyncFileDialog::new()
        .set_parent(&window)
        .set_title(file_dialog_title(
            locale.as_deref(),
            "选择要锁入的文件",
            "Choose Files to Import",
        ))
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
) -> Result<Option<String>, String> {
    let _dialog = focus.file_dialog();
    Ok(AsyncFileDialog::new()
        .set_parent(&window)
        .set_title(file_dialog_title(
            locale.as_deref(),
            "选择要锁入的文件夹",
            "Choose Folder to Import",
        ))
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
) -> Result<Option<String>, String> {
    let _dialog = focus.file_dialog();
    Ok(AsyncFileDialog::new()
        .set_parent(&window)
        .set_title(file_dialog_title(
            locale.as_deref(),
            "选择恢复位置",
            "Choose Restore Location",
        ))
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
) -> Result<Option<String>, String> {
    let _dialog = focus.file_dialog();
    Ok(AsyncFileDialog::new()
        .set_parent(&window)
        .set_title(file_dialog_title(
            locale.as_deref(),
            "选择恢复目录",
            "Choose Restore Folder",
        ))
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
) -> Result<Option<PathBuf>, String> {
    let _dialog = focus.file_dialog();
    let title = if source {
        file_dialog_title(
            locale.as_deref(),
            "选择 Stillbox 备份文件夹",
            "Choose a Stillbox Backup Folder",
        )
    } else {
        file_dialog_title(
            locale.as_deref(),
            "选择新仓库或备份的存放位置",
            "Choose Where to Save the Vault or Backup",
        )
    };
    Ok(AsyncFileDialog::new()
        .set_parent(&window)
        .set_title(title)
        .pick_folder()
        .await
        .map(|item| item.path().to_path_buf()))
}

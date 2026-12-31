#![cfg_attr(not(debug_assertions), windows_subsystem = "windows")]

mod app_preferences;
mod backup_commands;
mod dialogs;
mod file_operations;
mod focus_lock;
mod messages;
mod preview_formats;
mod pdf_preview;
mod repositories;
mod transfer;
mod vault_auth;
mod vault_backup;
mod vault_entries;
mod vault_state;
mod vault_storage;
mod vault_tree;
mod video_preview;
#[cfg(target_os = "macos")]
mod window_lifecycle;

use std::sync::{Arc, Mutex};
use vault_state::Backend;

fn main() {
    let builder = tauri::Builder::default()
        .plugin(tauri_plugin_opener::Builder::new().open_js_links_on_click(false).build())
        .manage(Arc::new(Mutex::new(Backend::new())))
        .manage(focus_lock::FocusLock::default())
        .setup(|app| {
            app_preferences::apply_saved_preferences(app.handle());
            focus_lock::observe(app.handle());
            Ok(())
        })
        .on_page_load(|webview, page| {
            // WKWebView on macOS does not support a configured webview background.
            // Reveal both cold launches and Dock reopens after the styled page loads.
            let window = webview.window();
            if webview.label() == "main"
                && matches!(page.event(), tauri::webview::PageLoadEvent::Finished)
                && window.is_visible().is_ok_and(|visible| !visible)
            {
                if let Err(error) = window.show() {
                    eprintln!("Could not show Stillbox window: {error}");
                } else {
                    let _ = window.set_focus();
                }
            }
        })
        .invoke_handler(tauri::generate_handler![
            app_preferences::get_app_preferences,
            app_preferences::save_app_preferences,
            app_preferences::save_app_language,
            app_preferences::save_app_theme,
            app_preferences::save_app_motion,
            app_preferences::save_focus_lock,
            vault_state::get_state,
            repositories::choose_repository,
            repositories::open_existing_repository,
            repositories::list_recent_repositories,
            repositories::forget_recent_repository,
            repositories::trash_repository,
            repositories::find_repositories,
            vault_auth::initialize_vault,
            vault_auth::finish_setup,
            vault_auth::unlock,
            vault_auth::recover_password,
            vault_auth::change_password,
            vault_auth::regenerate_recovery_key,
            vault_auth::lock,
            vault_auth::set_private_view,
            dialogs::pick_files,
            dialogs::pick_folder,
            dialogs::pick_export_file,
            dialogs::pick_export_folder,
            dialogs::pick_backup_directory,
            transfer::cancel_transfer,
            vault_entries::import_paths,
            vault_entries::create_folder,
            vault_entries::move_entry,
            vault_entries::move_entries,
            vault_entries::rename_entry,
            vault_entries::set_entry_private,
            vault_entries::preview,
            preview_formats::photo_thumbnail,
            pdf_preview::preview_pdf_page,
            vault_entries::export_entry,
            vault_entries::delete_entry,
            vault_entries::delete_entries,
            backup_commands::backup_vault,
            backup_commands::restore_vault_backup,
            video_preview::get_video_url,
            video_preview::close_video_url,
        ]);

    #[cfg(target_os = "macos")]
    builder
        .manage(window_lifecycle::WindowLifecycle::default())
        .build(tauri::generate_context!())
        .expect("Failed to start Stillbox")
        .run(window_lifecycle::handle_event);

    #[cfg(not(target_os = "macos"))]
    builder
        .run(tauri::generate_context!())
        .expect("Failed to start Stillbox");
}

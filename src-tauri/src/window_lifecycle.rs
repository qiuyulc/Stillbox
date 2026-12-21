use crate::{focus_lock, vault_state::Backend};
use std::sync::{Arc, Mutex};
use tauri::{AppHandle, Manager, RunEvent, WebviewWindowBuilder, WindowEvent};

#[derive(Clone, Copy, Debug, Default, PartialEq, Eq)]
enum MainWindow {
    #[default]
    Open,
    Locking { reopen: bool },
    Closed,
}

impl MainWindow {
    fn request_reopen(&mut self) -> bool {
        match self {
            Self::Closed => true,
            Self::Locking { reopen } => {
                *reopen = true;
                false
            }
            Self::Open => false,
        }
    }

    fn finish_locking(&mut self) -> bool {
        let reopen = *self == Self::Locking { reopen: true };
        *self = Self::Closed;
        reopen
    }
}

#[derive(Default)]
pub(crate) struct WindowLifecycle(Mutex<MainWindow>);

pub(crate) fn handle_event(app: &AppHandle, event: RunEvent) {
    match event {
        RunEvent::WindowEvent {
            label,
            event: WindowEvent::Destroyed,
            ..
        } if label == "main" => {
            *app.state::<WindowLifecycle>().0.lock().unwrap() =
                MainWindow::Locking { reopen: false };

            // Let an in-flight write finish, then revoke the old session. Never
            // wait for disk I/O on the native event loop.
            let handle = app.clone();
            let backend = app.state::<Arc<Mutex<Backend>>>().inner().clone();
            tauri::async_runtime::spawn_blocking(move || {
                {
                    let mut backend = backend.lock().unwrap_or_else(|err| err.into_inner());
                    backend.locked();
                    backend.clear_messages();
                }
                let main_handle = handle.clone();
                let _ = handle.run_on_main_thread(move || {
                    let reopen = main_handle
                        .state::<WindowLifecycle>()
                        .0
                        .lock()
                        .unwrap()
                        .finish_locking();
                    if reopen {
                        reopen_main(&main_handle);
                    }
                });
            });
        }
        // Tauri requests an implicit exit when the last native window closes.
        // Leave explicit quit (Cmd+Q or the app menu) to macOS.
        RunEvent::ExitRequested { code: None, api, .. }
            if app.get_webview_window("main").is_none() =>
        {
            api.prevent_exit();
        }
        RunEvent::Reopen { .. } => {
            if app.state::<WindowLifecycle>().0.lock().unwrap().request_reopen() {
                reopen_main(app);
            }
        }
        RunEvent::Exit => focus_lock::stop(app),
        _ => {}
    }
}

fn reopen_main(app: &AppHandle) {
    // A fresh WebView cannot show the previous session's cached UI or previews.
    let Some(config) = app.config().app.windows.iter().find(|w| w.label == "main") else {
        return;
    };
    match WebviewWindowBuilder::from_config(app, config).and_then(|builder| builder.build()) {
        Ok(window) => {
            *app.state::<WindowLifecycle>().0.lock().unwrap() = MainWindow::Open;
            focus_lock::bind_window(&window);
            let _ = window.set_focus();
        }
        Err(error) => eprintln!("无法重新打开 Stillbox 窗口：{error}"),
    }
}

#[cfg(test)]
mod tests {
    use super::MainWindow;

    #[test]
    fn dock_reopen_waits_for_lock_to_finish() {
        let mut window = MainWindow::Locking { reopen: false };
        assert!(!window.request_reopen());
        assert!(!window.request_reopen());
        assert!(window.finish_locking());
        assert_eq!(window, MainWindow::Closed);
    }

    #[test]
    fn dock_reopens_a_closed_but_not_an_open_window() {
        let mut window = MainWindow::Locking { reopen: false };
        assert!(!window.finish_locking());
        assert!(window.request_reopen());
        assert!(!MainWindow::Open.request_reopen());
    }
}

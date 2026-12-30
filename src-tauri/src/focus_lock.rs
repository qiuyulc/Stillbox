use crate::messages::Message;
use crate::vault_state::Backend;
use serde::{Deserialize, Serialize};
use std::{
    sync::{Arc, Condvar, Mutex},
    time::{Duration, Instant},
};
use tauri::{AppHandle, Emitter, Manager, WindowEvent};

#[derive(Debug, Default, Clone, Copy, Serialize, Deserialize, PartialEq, Eq)]
pub enum FocusLockDelay {
    #[serde(rename = "off")]
    Off,
    #[serde(rename = "10s")]
    TenSeconds,
    #[default]
    #[serde(rename = "30s")]
    ThirtySeconds,
    #[serde(rename = "1m")]
    OneMinute,
    #[serde(rename = "5m")]
    FiveMinutes,
}

impl FocusLockDelay {
    fn duration(self) -> Option<Duration> {
        Some(Duration::from_secs(match self {
            Self::Off => return None,
            Self::TenSeconds => 10,
            Self::ThirtySeconds => 30,
            Self::OneMinute => 60,
            Self::FiveMinutes => 300,
        }))
    }
}

#[derive(Default)]
struct Timing {
    delay: FocusLockDelay,
    blurred_since: Option<Instant>,
    overdue: bool,
    native_dialogs: usize,
    stopped: bool,
}

impl Timing {
    fn deadline(&self) -> Option<Instant> {
        if self.native_dialogs != 0 { return None; }
        self.blurred_since?.checked_add(self.delay.duration()?)
    }

    fn due(&self, now: Instant) -> bool {
        self.overdue || self.deadline().is_some_and(|deadline| now >= deadline)
    }

    fn focus(&mut self, focused: bool, now: Instant) {
        if focused {
            self.overdue = self.due(now);
            self.blurred_since = None;
        } else {
            self.blurred_since.get_or_insert(now);
        }
    }

    fn configure(&mut self, delay: FocusLockDelay, now: Instant) {
        if self.delay == delay {
            return;
        }
        self.delay = delay;
        self.overdue = false;
        if self.blurred_since.is_some() {
            self.blurred_since = Some(now);
        }
    }
}

#[derive(Default)]
pub struct FocusLock {
    timing: Mutex<Timing>,
    changed: Condvar,
}

impl FocusLock {
    pub fn configure(&self, delay: FocusLockDelay) {
        self.timing.lock().unwrap().configure(delay, Instant::now());
        self.changed.notify_one();
    }

    pub fn file_dialog(&self) -> FileDialogGuard<'_> {
        let mut timing = self.timing.lock().unwrap();
        timing.overdue = timing.due(Instant::now());
        timing.native_dialogs += 1;
        self.changed.notify_one();
        FileDialogGuard(self)
    }
}

pub struct FileDialogGuard<'a>(&'a FocusLock);

impl Drop for FileDialogGuard<'_> {
    fn drop(&mut self) {
        let mut timing = self.0.timing.lock().unwrap();
        timing.native_dialogs -= 1;
        if timing.native_dialogs == 0 && timing.blurred_since.is_some() {
            timing.blurred_since = Some(Instant::now());
        }
        self.0.changed.notify_one();
    }
}

pub(crate) fn bind_window(window: &tauri::WebviewWindow) {
    let handle = window.app_handle().clone();
    let focus = handle.state::<FocusLock>();
    if let Ok(focused) = window.is_focused() {
        focus.timing.lock().unwrap().focus(focused, Instant::now());
        focus.changed.notify_one();
    }
    window.on_window_event(move |event| {
        let focus = handle.state::<FocusLock>();
        let mut timing = focus.timing.lock().unwrap();
        match event {
            WindowEvent::Focused(focused) => timing.focus(*focused, Instant::now()),
            WindowEvent::Destroyed => {
                timing.blurred_since = None;
                timing.overdue = false;
            }
            _ => return,
        }
        focus.changed.notify_one();
    });
}

#[cfg(target_os = "macos")]
pub(crate) fn stop(app: &AppHandle) {
    let focus = app.state::<FocusLock>();
    focus.timing.lock().unwrap().stopped = true;
    focus.changed.notify_one();
}

pub fn observe(app: &AppHandle) {
    let Some(window) = app.get_webview_window("main") else { return };
    bind_window(&window);
    let shared = app.state::<Arc<Mutex<Backend>>>().inner().clone();
    let handle = app.clone();

    std::thread::spawn(move || {
        let focus = handle.state::<FocusLock>();
        let mut timing = focus.timing.lock().unwrap();
        loop {
            if timing.stopped { break; }
            let now = Instant::now();
            if !timing.due(now) {
                timing = if let Some(deadline) = timing.deadline() {
                    focus.changed.wait_timeout(timing, deadline.saturating_duration_since(now)).unwrap().0
                } else {
                    // Idle until a real window event or settings change. No periodic wakeups.
                    focus.changed.wait(timing).unwrap()
                };
                continue;
            }
            timing.overdue = true;
            // No more than one lock attempt is pending. If a write holds the vault,
            // wait on this worker, without keeping the focus mutex or freezing the window.
            drop(timing);
            let Ok(mut backend) = shared.lock() else { break };
            timing = focus.timing.lock().unwrap();
            if timing.stopped { break; }
            if !timing.due(Instant::now()) { continue; }
            timing.overdue = false;
            timing.blurred_since = None;
            if backend.key.is_some() {
                backend.locked();
                backend.clear_messages();
                backend.status = Some(Message::FocusLocked);
                let snapshot = backend.snapshot();
                drop(timing);
                // Publish the locked state before any background completion event.
                let _ = handle.emit_to("main", "vault-focus-locked", snapshot);
                drop(backend);
                timing = focus.timing.lock().unwrap();
            }
        }
    });
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn refocus_cancels_early_but_not_after_deadline() {
        let now = Instant::now();
        let mut timing = Timing::default();
        timing.focus(false, now);
        timing.focus(false, now + Duration::from_secs(20));
        timing.focus(true, now + Duration::from_secs(29));
        assert!(!timing.due(now + Duration::from_secs(60)));
        timing.focus(false, now + Duration::from_secs(60));
        timing.focus(true, now + Duration::from_secs(90));
        assert!(timing.due(now + Duration::from_secs(90)));
    }

    #[test]
    fn native_picker_does_not_accidentally_lock() {
        let lock = FocusLock::default();
        let now = Instant::now();
        let guard = lock.file_dialog();
        lock.timing.lock().unwrap().focus(false, now);
        assert!(!lock.timing.lock().unwrap().due(now + Duration::from_secs(120)));
        drop(guard);
        let timing = lock.timing.lock().unwrap();
        assert!(!timing.due(Instant::now()));
        assert!(timing.due(Instant::now() + Duration::from_secs(30)));
    }

    #[test]
    fn disabling_cancels_a_pending_lock_and_new_delay_starts_fresh() {
        let now = Instant::now();
        let mut timing = Timing::default();
        timing.focus(false, now);
        timing.configure(FocusLockDelay::Off, now + Duration::from_secs(20));
        assert!(!timing.due(now + Duration::from_secs(100)));
        timing.configure(FocusLockDelay::TenSeconds, now + Duration::from_secs(100));
        assert!(!timing.due(now + Duration::from_secs(109)));
        assert!(timing.due(now + Duration::from_secs(110)));
    }
}

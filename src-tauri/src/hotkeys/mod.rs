//! Hotkeys that work while another app is in front.
//!
//! The system is only asked on the main thread. The plugin does that anyway and waits for it, so
//! holding a lock on another thread could stop both. For the same reason, nothing here asks the
//! system while the settings are locked.

mod keys;
mod layout;
mod registry;

use std::collections::HashMap;
use std::sync::Mutex;

use serde::Serialize;
use tauri::{AppHandle, Emitter, Manager, WebviewWindow, WindowEvent};
use tauri_plugin_global_shortcut::{GlobalShortcutExt, Shortcut, ShortcutState};

use self::keys::RecordedKeys;
use self::registry::{HotkeyAction, HotkeyBackend, Registry};
use crate::app_windows;
use crate::models::Setting;
use crate::services::settings_service::insert_or_update_setting_by_name;
use crate::services::translations::translations::Translations;
use crate::services::utils::debug_output;

/// Why a hotkey does not work, or cannot be used
#[derive(Clone, Copy, Debug, Eq, PartialEq, Serialize)]
#[serde(rename_all = "camelCase")]
pub enum Problem {
  /// Another app or the system uses it
  Unavailable,
  UsedByOtherHotkey,
  /// Saved by an earlier version, for example as a typed character
  Unreadable,
  UnsupportedKey,
  NeedsModifier,
  Reserved,
  NotSaved,
}

#[derive(Clone, Debug, Serialize)]
pub struct HotkeyStatus {
  action: HotkeyAction,
  /// What to show, or None without a hotkey
  label: Option<String>,
  problem: Option<Problem>,
}

struct PluginBackend {
  app: AppHandle,
}

impl HotkeyBackend for PluginBackend {
  fn register(&mut self, action: HotkeyAction, shortcut: Shortcut) -> Result<(), Problem> {
    self
      .app
      .global_shortcut()
      .on_shortcut(shortcut, move |app, _shortcut, event| {
        // It is also called when the keys are released
        if event.state == ShortcutState::Pressed {
          spawn_action(app, action);
        }
      })
      .map_err(|e| {
        let error = e.to_string();
        eprintln!("Failed to register the hotkey {}: {}", shortcut, error);
        // Not every key that has a name exists on this system
        if error.contains("Unknown") {
          Problem::UnsupportedKey
        } else {
          Problem::Unavailable
        }
      })
  }

  fn unregister(&mut self, shortcut: Shortcut) {
    if let Err(e) = self.app.global_shortcut().unregister(shortcut) {
      eprintln!("Failed to release the hotkey {}: {}", shortcut, e);
    }
  }
}

struct State {
  registry: Registry<PluginBackend>,
  problems: Vec<(HotkeyAction, Problem)>,
  /// The window that records a hotkey
  recording: Option<String>,
}

/// What is saved for each action
type SavedHotkeys = Vec<(HotkeyAction, String)>;

/// One change at a time, until it is saved
static CHANGE: tokio::sync::Mutex<()> = tokio::sync::Mutex::const_new(());

impl State {
  /// Makes the saved hotkeys the active ones. Must run on the main thread.
  fn sync(&mut self, saved: &SavedHotkeys) {
    if self.registry.is_paused() {
      return;
    }

    let mut wanted = Vec::new();
    let mut problems = Vec::new();
    for (action, text) in saved {
      let shortcut = keys::parse(text);
      if shortcut.is_none() && !text.trim().is_empty() {
        eprintln!("Cannot read the saved hotkey {:?} for {:?}", text, action);
        problems.push((*action, Problem::Unreadable));
      }
      wanted.push((*action, shortcut));
    }
    problems.extend(self.registry.sync(&wanted));
    self.problems = problems;
  }

  fn stop_recording(&mut self, saved: &SavedHotkeys) {
    self.recording = None;
    self.registry.resume();
    self.sync(saved);
  }
}

fn spawn_action(app: &AppHandle, action: HotkeyAction) {
  debug_output(|| println!("Hotkey: {:?}", action));
  let app = app.clone();
  tauri::async_runtime::spawn(async move {
    let result = match action {
      HotkeyAction::ToggleWindows => app_windows::toggle_windows(app).await,
      HotkeyAction::QuickPaste => {
        crate::open_quickpaste_window(app, Translations::get("quick_paste_title")).await
      }
    };
    if let Err(e) = result {
      eprintln!("Failed to run the hotkey {:?}: {}", action, e);
    }
  });
}

fn read_saved(app: &AppHandle) -> SavedHotkeys {
  let settings = app.state::<Mutex<HashMap<String, Setting>>>();
  let settings = settings.lock().unwrap();
  HotkeyAction::ALL
    .into_iter()
    .map(|action| {
      let text = settings
        .get(action.setting_name())
        .and_then(|setting| setting.value_text.clone());
      (action, text.unwrap_or_default())
    })
    .collect()
}

/// The settings are locked while a copied image is being saved. This waits for that on a thread
/// that nothing else needs.
async fn read_saved_async(app: &AppHandle) -> Result<SavedHotkeys, String> {
  let app = app.clone();
  tauri::async_runtime::spawn_blocking(move || read_saved(&app))
    .await
    .map_err(|e| e.to_string())
}

async fn on_main_thread<T: Send + 'static>(
  app: &AppHandle,
  task: impl FnOnce(&mut State) -> T + Send + 'static,
) -> Result<T, String> {
  let (sender, receiver) = tokio::sync::oneshot::channel();
  let app_handle = app.clone();
  app
    .run_on_main_thread(move || {
      let state = app_handle.state::<Mutex<State>>();
      let result = task(&mut state.lock().unwrap());
      let _ = sender.send(result);
    })
    .map_err(|e| e.to_string())?;
  receiver.await.map_err(|e| e.to_string())
}

/// Does not wait for a page, so the hotkeys work from the start.
pub fn init(app: &AppHandle) {
  let saved = read_saved(app);
  let mut state = State {
    registry: Registry::new(PluginBackend { app: app.clone() }),
    problems: Vec::new(),
    recording: None,
  };
  state.sync(&saved);
  app.manage(Mutex::new(state));
}

/// Tries those again that did not work, because the other app can be closed now.
pub fn spawn_sync(app: &AppHandle) {
  let app = app.clone();
  tauri::async_runtime::spawn(async move {
    let _change = CHANGE.lock().await;
    let result = match read_saved_async(&app).await {
      Ok(saved) => on_main_thread(&app, move |state| state.sync(&saved)).await,
      Err(e) => Err(e),
    };
    match result {
      Ok(()) => emit_changed(&app).await,
      Err(e) => eprintln!("Failed to register the hotkeys: {}", e),
    }
  });
}

async fn get_status(app: &AppHandle) -> Result<Vec<HotkeyStatus>, String> {
  let saved = read_saved_async(app).await?;
  // On the main thread also because of the labels: each thread has its own keyboard layout, and
  // Windows changes the one of the thread with the windows
  on_main_thread(app, move |state| {
    let status = saved.into_iter().map(|(action, text)| HotkeyStatus {
      action,
      label: match keys::parse(&text) {
        Some(shortcut) => Some(keys::to_label(&shortcut)),
        None => Some(text).filter(|text| !text.trim().is_empty()),
      },
      problem: state
        .problems
        .iter()
        .find(|(other, _)| *other == action)
        .map(|(_, problem)| *problem),
    });
    status.collect()
  })
  .await
}

async fn emit_changed(app: &AppHandle) {
  let result = match get_status(app).await {
    Ok(status) => app
      .emit("hotkeys-changed", status)
      .map_err(|e| e.to_string()),
    Err(e) => Err(e),
  };
  if let Err(e) = result {
    eprintln!("Failed to emit the hotkeys: {}", e);
  }
}

#[tauri::command]
pub async fn get_hotkeys(app_handle: AppHandle) -> Result<Vec<HotkeyStatus>, String> {
  get_status(&app_handle).await
}

/// Pauses all hotkeys, so that the page gets the keys.
#[tauri::command]
pub async fn start_recording_hotkey(window: WebviewWindow) -> Result<(), String> {
  let _change = CHANGE.lock().await;
  let label = window.label().to_string();
  on_main_thread(window.app_handle(), move |state| {
    state.recording = Some(label);
    state.registry.pause();
  })
  .await
}

#[tauri::command]
pub async fn stop_recording_hotkey(window: WebviewWindow) -> Result<(), String> {
  stop_recording(window.app_handle(), window.label()).await
}

async fn stop_recording(app: &AppHandle, label: &str) -> Result<(), String> {
  let _change = CHANGE.lock().await;

  // A window can have events before the hotkeys are ready
  let is_recording = app
    .try_state::<Mutex<State>>()
    .is_some_and(|state| state.lock().unwrap().recording.as_deref() == Some(label));
  if !is_recording {
    return Ok(());
  }

  let saved = read_saved_async(app).await?;
  on_main_thread(app, move |state| state.stop_recording(&saved)).await?;
  emit_changed(app).await;
  Ok(())
}

/// For a window that cannot say it itself, because its page is gone. Otherwise the hotkeys would
/// stay paused.
pub fn spawn_stop_recording(app: &AppHandle, label: &str) {
  let app = app.clone();
  let label = label.to_string();
  tauri::async_runtime::spawn(async move {
    if let Err(e) = stop_recording(&app, &label).await {
      eprintln!("Failed to stop recording a hotkey: {}", e);
    }
  });
}

/// The user can try the new hotkey in another app at once, so this also ends when the window is
/// not in front any more.
pub fn on_window_event(app: &AppHandle, label: &str, event: &WindowEvent) {
  if matches!(
    event,
    WindowEvent::Focused(false) | WindowEvent::CloseRequested { .. } | WindowEvent::Destroyed
  ) {
    spawn_stop_recording(app, label);
  }
}

/// Registers and saves a recorded hotkey, which ends the recording. When these keys cannot be used,
/// the recording goes on, so that the user can press others.
#[tauri::command]
pub async fn set_hotkey(
  app_handle: AppHandle,
  action: HotkeyAction,
  keys: RecordedKeys,
) -> Result<(), Problem> {
  let shortcut = keys.to_shortcut().ok_or(Problem::UnsupportedKey)?;
  on_main_thread(&app_handle, move |_| keys::check(&shortcut))
    .await
    .map_err(not_saved)??;
  change_hotkey(&app_handle, action, Some(shortcut)).await
}

#[tauri::command]
pub async fn clear_hotkey(app_handle: AppHandle, action: HotkeyAction) -> Result<(), Problem> {
  change_hotkey(&app_handle, action, None).await
}

fn not_saved(error: String) -> Problem {
  eprintln!("Failed to change the hotkey: {}", error);
  Problem::NotSaved
}

async fn change_hotkey(
  app: &AppHandle,
  action: HotkeyAction,
  shortcut: Option<Shortcut>,
) -> Result<(), Problem> {
  let _change = CHANGE.lock().await;
  let mut saved = read_saved_async(app).await.map_err(not_saved)?;
  let before = saved.clone();
  let mut result = on_main_thread(app, move |state| {
    // First the old ones, because they stay when the new one does not work
    let recording = state.recording.clone();
    state.stop_recording(&before);
    let result = state.registry.change(action, shortcut);
    if result.is_err() && recording.is_some() {
      state.recording = recording;
      state.registry.pause();
    }
    result
  })
  .await
  .map_err(not_saved)?;

  if result.is_ok() {
    let text = shortcut.map_or(String::new(), |shortcut| keys::to_text(&shortcut));
    result = save(app, action, text.clone()).await.map_err(not_saved);
    if result.is_ok() {
      for (other, other_text) in &mut saved {
        if *other == action {
          *other_text = text.clone();
        }
      }
    }
  }

  // Goes back when it was not saved. Otherwise the other hotkey may work now.
  on_main_thread(app, move |state| state.sync(&saved))
    .await
    .map_err(not_saved)?;
  emit_changed(app).await;
  result
}

async fn save(app: &AppHandle, action: HotkeyAction, text: String) -> Result<(), String> {
  let setting = Setting {
    name: action.setting_name().to_string(),
    value_text: Some(text),
    value_bool: None,
    value_int: None,
  };
  let app = app.clone();
  tauri::async_runtime::spawn_blocking(move || {
    insert_or_update_setting_by_name(&setting, app)
      .map(|_| ())
      .map_err(|e| e.to_string())
  })
  .await
  .map_err(|e| e.to_string())?
}

//! The main window and the separate history window.
//!
//! While the view is split, the main window shows the boards and the history window shows the
//! history. Closing one of them only hides it. The view stays split, also after a restart,
//! until the user joins it.
//!
//! Nothing here depends on the tray, the menu or the hotkeys. They only call these functions.

use std::time::Duration;

use fns::debounce;
use tauri::{AppHandle, Emitter, Manager, WebviewUrl, WebviewWindow, WebviewWindowBuilder};
use window_state::{AppHandleExt, StateFlags, WindowExt};

use crate::menu;
use crate::models::Setting;
use crate::portable;
use crate::services::settings_service::{AppSettings, SettingsMap};
use crate::services::utils::debug_output;

const MAIN: &str = "main";
const HISTORY: &str = "history";

pub const SPLIT_SETTING: &str = "isSplitView";
const LAST_OPEN_SETTING: &str = "lastOpenWindows";

/// The main window has a size and position for each view
const JOINED_STATE: &str = "main:joined";
const SPLIT_STATE: &str = "main:split";

/// One change at a time. Two at once could both create the history window.
static CHANGE: tokio::sync::Mutex<()> = tokio::sync::Mutex::const_new(());

#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub struct OpenWindows {
  pub main: bool,
  pub history: bool,
}

impl OpenWindows {
  pub const NONE: Self = Self {
    main: false,
    history: false,
  };
  pub const MAIN: Self = Self {
    main: true,
    history: false,
  };
  pub const HISTORY: Self = Self {
    main: false,
    history: true,
  };
  pub const BOTH: Self = Self {
    main: true,
    history: true,
  };

  fn any(self) -> bool {
    self.main || self.history
  }

  fn to_text(self) -> String {
    [(self.main, MAIN), (self.history, HISTORY)]
      .iter()
      .filter(|(is_open, _)| *is_open)
      .map(|(_, label)| *label)
      .collect::<Vec<_>>()
      .join(",")
  }

  fn from_text(text: &str) -> Self {
    Self {
      main: text.split(',').any(|label| label == MAIN),
      history: text.split(',').any(|label| label == HISTORY),
    }
  }
}

/// The windows that the tray icon and the hotkey open. None means that all are hidden.
fn windows_after_toggle(
  is_split: bool,
  open: OpenWindows,
  last_open: OpenWindows,
  is_hiding: bool,
) -> OpenWindows {
  if is_hiding {
    OpenWindows::NONE
  } else if !is_split {
    OpenWindows::MAIN
  } else if open.any() {
    // They are behind other windows
    open
  } else if last_open.any() {
    last_open
  } else {
    OpenWindows::BOTH
  }
}

fn get_setting(app: &AppHandle, name: &str) -> Option<Setting> {
  app.state::<AppSettings>().get(name)
}

fn save_setting(
  app: &AppHandle,
  name: &str,
  value_bool: Option<bool>,
  value_text: Option<String>,
) -> Result<(), String> {
  let setting = Setting {
    name: name.to_string(),
    value_text,
    value_bool,
    value_int: None,
  };
  app
    .state::<AppSettings>()
    .save(&setting)
    .map_err(|e| format!("Failed to save {}: {}", name, e))
}

/// Also used for the tray menu, which already has the settings.
pub fn is_split_in(settings: &SettingsMap) -> bool {
  settings
    .get(SPLIT_SETTING)
    .and_then(|setting| setting.value_bool)
    .unwrap_or(false)
}

pub const ONE_PANEL: [&str; 2] = ["isHistoryPanelVisibleOnly", "isSavedClipsPanelVisibleOnly"];

/// With only one panel there is nothing to split. The shortcut can still ask for it.
fn has_one_panel(settings: &SettingsMap) -> bool {
  ONE_PANEL
    .iter()
    .any(|name| {
      settings
        .get(*name)
        .and_then(|setting| setting.value_bool)
        .unwrap_or(false)
    })
}

fn is_split(app: &AppHandle) -> bool {
  is_split_in(&app.state::<AppSettings>().all())
}

fn last_open_windows(app: &AppHandle) -> OpenWindows {
  get_setting(app, LAST_OPEN_SETTING)
    .and_then(|setting| setting.value_text)
    .map_or(OpenWindows::BOTH, |text| OpenWindows::from_text(&text))
}

/// A minimized window counts as closed, although it is visible for Windows.
fn is_open(app: &AppHandle, label: &str) -> bool {
  app.get_webview_window(label).map_or(false, |window| {
    window.is_visible().unwrap_or(false) && !window.is_minimized().unwrap_or(false)
  })
}

fn open_windows(app: &AppHandle) -> OpenWindows {
  OpenWindows {
    // On macOS Quick Paste hides them while it is open, and shows them again after
    main: is_open(app, MAIN) || crate::quick_paste::is_hidden(MAIN),
    history: is_open(app, HISTORY) || crate::quick_paste::is_hidden(HISTORY),
  }
}

/// When the last one is closed, the one before stays remembered, so that it opens again.
pub fn remember_open_windows(app: &AppHandle) {
  let open = open_windows(app);
  if is_split(app) && open.any() && open != last_open_windows(app) {
    debug_output(|| println!("Windows open last: {:?}", open));
    if let Err(e) = save_setting(app, LAST_OPEN_SETTING, None, Some(open.to_text())) {
      eprintln!("{}", e);
    }
  }
}

/// Opens a window also when it is minimized, which show() does not do.
pub fn open_window(window: &WebviewWindow) -> tauri::Result<()> {
  // Seen, also if Quick Paste could not uncloak it
  #[cfg(target_os = "windows")]
  crate::quick_paste::uncloak(window);
  window.show()?;
  window.unminimize()?;
  window.set_focus()
}

fn emit_window_event(app: &AppHandle, event: &str) {
  if let Err(e) = app.emit("window-events", event) {
    eprintln!("Failed to emit {}: {}", event, e);
  }
}

fn show_main(app: &AppHandle) -> Result<(), String> {
  let window = app
    .get_webview_window(MAIN)
    .ok_or("Main window not found")?;
  open_window(&window).map_err(|e| e.to_string())?;
  crate::quick_paste::forget_hidden(MAIN);
  emit_window_event(app, "main-window-show");
  Ok(())
}

fn hide_label(app: &AppHandle, label: &str) -> Result<(), String> {
  if let Some(window) = app.get_webview_window(label) {
    window.hide().map_err(|e| e.to_string())?;
    crate::quick_paste::forget_hidden(label);
    if label == MAIN {
      emit_window_event(app, "main-window-hide");
    }
  }
  Ok(())
}

/// Must not run on the main thread. On Windows, creating a window there can freeze the app.
fn show_history(app: &AppHandle) -> Result<(), String> {
  let window = match app.get_webview_window(HISTORY) {
    Some(window) => window,
    None => create_history_window(app)?,
  };
  open_window(&window).map_err(|e| e.to_string())?;
  crate::quick_paste::forget_hidden(HISTORY);
  Ok(())
}

fn create_history_window(app: &AppHandle) -> Result<WebviewWindow, String> {
  let window_builder =
    WebviewWindowBuilder::new(app, HISTORY, WebviewUrl::App("history-index".into()))
      .title("PasteBar History")
      .max_inner_size(700.0, 2200.0)
      .min_inner_size(300.0, 400.0)
      .use_https_scheme(true)
      .visible(false);

  #[cfg(target_os = "macos")]
  let window_builder = window_builder
    .title_bar_style(tauri::TitleBarStyle::Overlay)
    .hidden_title(true);

  #[cfg(target_os = "windows")]
  let window_builder = window_builder
    .decorations(false)
    .shadow(false)
    .transparent(true);

  let window = portable::with_webview_dir(window_builder)
    .build()
    .map_err(|e| e.to_string())?;

  #[cfg(target_os = "macos")]
  {
    use crate::window_ext::WindowButtons;

    // AppKit can only be used on the main thread
    let window_clone = window.clone();
    window
      .run_on_main_thread(move || window_clone.hide_window_buttons())
      .map_err(|e| e.to_string())?;
  }

  #[cfg(target_os = "windows")]
  let _ = window.set_decorations(false);

  let app_handle = app.clone();
  let debounced_save = debounce(
    move |_: ()| {
      app_handle
        .save_window_state(StateFlags::POSITION | StateFlags::SIZE)
        .unwrap_or_else(|e| eprintln!("Failed to save window state: {}", e));
    },
    Duration::from_secs(1),
  );
  window.on_window_event(move |e| {
    if let tauri::WindowEvent::Moved(_) | tauri::WindowEvent::Resized(_) = e {
      debounced_save.call(());
    }
  });

  Ok(window)
}

fn show_windows(app: &AppHandle, windows: OpenWindows) -> Result<(), String> {
  if windows.history {
    show_history(app)?;
  }
  // Last, so that it has the focus
  if windows.main {
    show_main(app)?;
  }
  Ok(())
}

fn show(app: &AppHandle, windows: OpenWindows) -> Result<(), String> {
  show_windows(app, windows)?;
  remember_open_windows(app);
  Ok(())
}

pub async fn open(app: AppHandle, windows: OpenWindows) -> Result<(), String> {
  let _change = CHANGE.lock().await;

  let windows = if is_split(&app) {
    windows
  } else {
    OpenWindows::MAIN
  };
  show(&app, windows)
}

/// For menus and events, which cannot wait.
pub fn spawn_open(app: &AppHandle, windows: OpenWindows) {
  let app = app.clone();
  tauri::async_runtime::spawn(async move {
    if let Err(e) = open(app, windows).await {
      eprintln!("Failed to open the windows: {}", e);
    }
  });
}

#[cfg(target_os = "windows")]
pub(crate) fn has_focus(app: &AppHandle, label: &str) -> bool {
  // Not is_focused(): the focus is in the web page, which is a window of its own
  let foreground = unsafe { winapi::um::winuser::GetForegroundWindow() } as isize;
  app
    .get_webview_window(label)
    .and_then(|window| window.hwnd().ok())
    .map_or(false, |hwnd| hwnd.0 as isize == foreground)
}

#[cfg(not(target_os = "windows"))]
pub(crate) fn has_focus(app: &AppHandle, label: &str) -> bool {
  app
    .get_webview_window(label)
    .map_or(false, |window| window.is_focused().unwrap_or(false))
}

/// Hides all windows, or opens those that were open last. The tray icon takes the focus, so
/// it hides every open window. The hotkey only hides them when one has the focus.
async fn toggle(app: AppHandle, is_focus_needed: bool) -> Result<(), String> {
  let _change = CHANGE.lock().await;

  let open = open_windows(&app);
  let is_hiding =
    open.any() && (!is_focus_needed || has_focus(&app, MAIN) || has_focus(&app, HISTORY));

  match windows_after_toggle(is_split(&app), open, last_open_windows(&app), is_hiding) {
    OpenWindows::NONE => {
      // Not a window that the user minimized
      remember_open_windows(&app);
      hide_label(&app, HISTORY)?;
      hide_label(&app, MAIN)
    }
    windows => show(&app, windows),
  }
}

#[cfg(target_os = "windows")]
pub fn spawn_toggle_from_tray(app: &AppHandle) {
  let app = app.clone();
  tauri::async_runtime::spawn(async move {
    if let Err(e) = toggle(app, false).await {
      eprintln!("Failed to toggle the windows: {}", e);
    }
  });
}

/// Hides a window that the user closed. The view stays split.
pub fn hide(app: &AppHandle, label: &str) -> Result<(), String> {
  // Also before, because the other one can be minimized. Then this one was open last.
  remember_open_windows(app);
  hide_label(app, label)?;
  remember_open_windows(app);
  Ok(())
}

fn set_split(app: &AppHandle, is_split: bool) -> Result<(), String> {
  save_setting(app, SPLIT_SETTING, Some(is_split), None)?;
  if let Err(e) = app.emit("split-view-changed", is_split) {
    eprintln!("Failed to emit the split view: {}", e);
  }
  if let Err(e) = menu::update_system_menu(app) {
    eprintln!("{}", e);
  }
  Ok(())
}

fn switch_main_state(app: &AppHandle, from: &str, to: &str) {
  if let Some(window) = app.get_webview_window(MAIN) {
    if let Err(e) = window.switch_state(from, to) {
      eprintln!("Failed to change the size of the main window: {}", e);
    }
  }
}

pub async fn join(app: AppHandle) -> Result<(), String> {
  let _change = CHANGE.lock().await;
  if !is_split(&app) {
    return Ok(());
  }

  set_split(&app, false)?;

  if let Some(window) = app.get_webview_window(HISTORY) {
    window.remember_state(StateFlags::all());
    // close() would only ask, like a click on the close button, which hides it
    window.destroy().map_err(|e| e.to_string())?;
  }
  crate::quick_paste::forget_hidden(HISTORY);

  // A minimized window has no size that can be changed
  show_main(&app)?;
  switch_main_state(&app, SPLIT_STATE, JOINED_STATE);
  Ok(())
}

pub fn spawn_join(app: &AppHandle) {
  let app = app.clone();
  tauri::async_runtime::spawn(async move {
    if let Err(e) = join(app).await {
      eprintln!("Failed to join the windows: {}", e);
    }
  });
}

#[tauri::command]
pub async fn split_windows(app_handle: AppHandle) -> Result<(), String> {
  let _change = CHANGE.lock().await;
  let can_split = {
    let settings = app_handle.state::<AppSettings>().all();
    !is_split_in(&settings) && !has_one_panel(&settings)
  };
  if !can_split {
    return Ok(());
  }

  set_split(&app_handle, true)?;
  switch_main_state(&app_handle, JOINED_STATE, SPLIT_STATE);

  if let Err(e) = show_history(&app_handle) {
    // Otherwise the history would be in no window
    switch_main_state(&app_handle, SPLIT_STATE, JOINED_STATE);
    set_split(&app_handle, false)?;
    return Err(e);
  }
  remember_open_windows(&app_handle);
  Ok(())
}

#[tauri::command]
pub async fn join_windows(app_handle: AppHandle) -> Result<(), String> {
  join(app_handle).await
}

/// For the hotkey
#[tauri::command]
pub async fn toggle_windows(app_handle: AppHandle) -> Result<(), String> {
  toggle(app_handle, true).await
}

/// Opens the window that calls this, or the one with the label.
#[tauri::command]
pub async fn show_window(window: WebviewWindow, label: Option<String>) -> Result<(), String> {
  let windows = match label.as_deref().unwrap_or(window.label()) {
    HISTORY => OpenWindows::HISTORY,
    _ => OpenWindows::MAIN,
  };
  open(window.app_handle().clone(), windows).await
}

/// Hides the main and the history window that are open, before a paste into the app that was in front of
/// PasteBar. On Windows that app gets the focus back, as after closing Quick Paste.
/// As toggle does: the windows open now are remembered once, so that both open again with the next toggle.
pub async fn hide_shown(app: &AppHandle) -> Result<(), String> {
  let _change = CHANGE.lock().await;
  remember_open_windows(app);
  for label in [HISTORY, MAIN] {
    // Not a minimized one: hidden, it would leave the taskbar, and would not come back
    if is_open(app, label) {
      hide_label(app, label)?;
    }
  }
  Ok(())
}

/// Hides the window that calls this.
#[tauri::command]
pub async fn hide_window(window: WebviewWindow) -> Result<(), String> {
  let _change = CHANGE.lock().await;
  hide(window.app_handle(), window.label())
}

pub fn quit(app: &AppHandle) {
  remember_open_windows(app);
  if let Err(e) = app.save_window_state(StateFlags::all()) {
    eprintln!("Failed to save window state: {}", e);
  }
  app.exit(0);
}

/// Closing the main window is not enough while the history window exists.
#[tauri::command]
pub fn quit_app(app_handle: AppHandle) {
  quit(&app_handle);
}

fn windows_at_start(is_split: bool, last_open: OpenWindows, is_main_hidden: bool) -> OpenWindows {
  let windows = if is_split {
    last_open
  } else {
    OpenWindows::MAIN
  };
  OpenWindows {
    main: windows.main && !is_main_hidden,
    ..windows
  }
}

fn get_windows_at_start(app: &AppHandle) -> OpenWindows {
  let is_main_hidden = get_setting(app, "isKeepMainWindowClosedOnRestartEnabled")
    .and_then(|setting| setting.value_bool)
    .unwrap_or(false);
  windows_at_start(is_split(app), last_open_windows(app), is_main_hidden)
}

/// Opens the windows that were open when PasteBar was closed.
pub fn spawn_open_at_start(app: &AppHandle) {
  let app = app.clone();
  tauri::async_runtime::spawn(async move {
    let _change = CHANGE.lock().await;
    let windows = get_windows_at_start(&app);
    debug_output(|| println!("Windows at start: {:?}", windows));
    // Not saved: with the main window kept closed at the start, the saved windows stay as they
    // were until the user changes them
    if let Err(e) = show_windows(&app, windows) {
      eprintln!("Failed to open the windows: {}", e);
    }
  });
}

/// Opened before the page has loaded, so that its errors can be seen. Not when the main window
/// stays closed: on macOS they are docked in it, and opening them would show it.
#[cfg(debug_assertions)]
pub fn open_devtools_at_start(app: &AppHandle) {
  if get_windows_at_start(app).main {
    if let Some(window) = app.get_webview_window(MAIN) {
      window.open_devtools();
    }
  }
}

#[cfg(test)]
mod tests {
  use super::*;

  #[test]
  fn hides_everything() {
    for is_split in [false, true] {
      assert_eq!(
        windows_after_toggle(is_split, OpenWindows::BOTH, OpenWindows::BOTH, true),
        OpenWindows::NONE
      );
    }
  }

  #[test]
  fn opens_only_the_main_window_when_joined() {
    for last_open in [OpenWindows::NONE, OpenWindows::HISTORY, OpenWindows::BOTH] {
      assert_eq!(
        windows_after_toggle(false, OpenWindows::NONE, last_open, false),
        OpenWindows::MAIN
      );
    }
  }

  #[test]
  fn opens_the_windows_that_were_open_last() {
    for last_open in [OpenWindows::MAIN, OpenWindows::HISTORY, OpenWindows::BOTH] {
      assert_eq!(
        windows_after_toggle(true, OpenWindows::NONE, last_open, false),
        last_open
      );
    }
    assert_eq!(
      windows_after_toggle(true, OpenWindows::NONE, OpenWindows::NONE, false),
      OpenWindows::BOTH
    );
  }

  #[test]
  fn brings_open_windows_to_the_front() {
    // The hotkey, while another app has the focus
    assert_eq!(
      windows_after_toggle(true, OpenWindows::HISTORY, OpenWindows::BOTH, false),
      OpenWindows::HISTORY
    );
  }

  #[test]
  fn opens_the_same_windows_at_the_next_start() {
    use OpenWindows as W;
    assert_eq!(windows_at_start(false, W::HISTORY, false), W::MAIN);
    assert_eq!(windows_at_start(false, W::BOTH, true), W::NONE);
    assert_eq!(windows_at_start(true, W::HISTORY, false), W::HISTORY);
    assert_eq!(windows_at_start(true, W::BOTH, false), W::BOTH);
    assert_eq!(windows_at_start(true, W::BOTH, true), W::HISTORY);
    assert_eq!(windows_at_start(true, W::MAIN, true), W::NONE);
  }

  #[test]
  fn does_not_split_one_panel() {
    let settings = |name: &str, value| {
      SettingsMap::from([(
        name.to_string(),
        Setting {
          name: name.to_string(),
          value_bool: Some(value),
          value_text: None,
          value_int: None,
        },
      )])
    };
    assert!(has_one_panel(&settings("isHistoryPanelVisibleOnly", true)));
    assert!(has_one_panel(&settings(
      "isSavedClipsPanelVisibleOnly",
      true
    )));
    assert!(!has_one_panel(&settings(
      "isHistoryPanelVisibleOnly",
      false
    )));
    assert!(!has_one_panel(&SettingsMap::new()));
  }

  #[test]
  fn saves_open_windows_as_text() {
    for windows in [
      OpenWindows::NONE,
      OpenWindows::MAIN,
      OpenWindows::HISTORY,
      OpenWindows::BOTH,
    ] {
      assert_eq!(OpenWindows::from_text(&windows.to_text()), windows);
    }
    assert_eq!(OpenWindows::BOTH.to_text(), "main,history");
  }
}

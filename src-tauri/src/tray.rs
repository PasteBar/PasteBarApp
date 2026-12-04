//! The tray icon, its menu and what its clicks do.

use std::sync::atomic::{AtomicBool, Ordering};
use std::sync::mpsc::{channel, Sender};
use std::sync::{Mutex, OnceLock};
use std::thread;
use std::time::Duration;

use base64::{engine::general_purpose, Engine as _};
use inputbot::KeybdKey::VKey;
use serde::Serialize;
use tauri::image::Image;
use tauri::menu::{IsMenuItem, Menu, MenuBuilder, MenuItem, PredefinedMenuItem, Submenu};
#[cfg(target_os = "windows")]
use tauri::tray::{MouseButton, MouseButtonState};
use tauri::tray::{TrayIcon, TrayIconBuilder, TrayIconEvent};
use tauri::{AppHandle, Emitter, Manager, Wry};
use tauri_plugin_clipboard_manager::ClipboardExt;

use crate::app_windows::{self, OpenWindows};
use crate::commands::clipboard_commands::{
  self, copy_paste_clip_item_from_menu, write_image_to_clipboard,
};
use crate::menu::{MenuEntry, TrayMenu};
#[cfg(target_os = "windows")]
use crate::models::Setting;
use crate::services::date_placeholders::fill_dates;
use crate::services::collections_service::AssociatedMenu;
use crate::services::history_service;
use crate::services::settings_service::AppSettings;
#[cfg(any(target_os = "windows", test))]
use crate::services::settings_service::SettingsMap;
use crate::services::utils::{
  self, apply_global_templates, ensure_url_or_email_prefix, remove_special_bbcode_tags,
};
use crate::{app_lock, quick_paste};

const TRAY_ID: &str = "app-tray";

/// How long to wait before looking again whether the open menu was closed
const OPEN_MENU_CHECK_INTERVAL: Duration = Duration::from_millis(300);

#[derive(Clone, Serialize)]
struct SettingUpdatePayload {
  name: String,
  value_bool: Option<bool>,
  value_string: Option<String>,
  value_number: Option<i32>,
}

struct MenuState {
  /// What the tray shows
  current: Option<TrayMenu>,
  /// What it will show when the open menu is closed
  next: Option<TrayMenu>,
}

static MENU_STATE: Mutex<MenuState> = Mutex::new(MenuState {
  current: None,
  next: None,
});

static IS_WAITING_FOR_CLOSE: AtomicBool = AtomicBool::new(false);

pub fn create(app: &AppHandle, tray_menu: TrayMenu) -> tauri::Result<()> {
  let menu = build_menu(app, &tray_menu.entries)?;
  MENU_STATE.lock().unwrap().current = Some(tray_menu);

  TrayIconBuilder::with_id(TRAY_ID)
    .icon(default_icon()?)
    .icon_as_template(cfg!(target_os = "macos"))
    .menu(&menu)
    .show_menu_on_left_click(is_menu_on_left_click(app))
    .on_menu_event(|app, event| on_menu_click(app, event.id().as_ref()))
    .on_tray_icon_event(on_tray_icon_event)
    .build(app)?;
  Ok(())
}

/// Replaces the menu if it changed. While it is open, this waits until it is closed: replacing it
/// would close it under the mouse, and the click would be lost.
pub fn set_menu(app: &AppHandle, tray_menu: TrayMenu) {
  MENU_STATE.lock().unwrap().next = Some(tray_menu);
  apply_next_menu(app);
}

fn apply_next_menu(app: &AppHandle) {
  let app_handle = app.clone();
  let result = app.run_on_main_thread(move || {
    if is_menu_open() {
      let is_locked = MENU_STATE
        .lock()
        .unwrap()
        .next
        .as_ref()
        .map_or(false, |next| next.is_locked);
      if is_locked {
        // It shows what was copied
        close_menu(&app_handle);
      }
      wait_for_close(&app_handle);
      return;
    }

    let mut state = MENU_STATE.lock().unwrap();
    let Some(next) = state.next.take() else {
      return;
    };
    let is_changed = state
      .current
      .as_ref()
      .map_or(true, |current| current.entries != next.entries);
    if is_changed {
      let Some(tray) = app_handle.tray_by_id(TRAY_ID) else {
        return;
      };
      let result =
        build_menu(&app_handle, &next.entries).and_then(|menu| tray.set_menu(Some(menu)));
      if let Err(e) = result {
        eprintln!("Failed to update the tray menu: {}", e);
        return;
      }
    }
    // Also when it looks the same, because the items behind it can have changed
    state.current = Some(next);
  });
  if let Err(e) = result {
    eprintln!("Failed to update the tray menu: {}", e);
  }
}

fn wait_for_close(app: &AppHandle) {
  if IS_WAITING_FOR_CLOSE.swap(true, Ordering::SeqCst) {
    return;
  }
  let app = app.clone();
  thread::spawn(move || {
    thread::sleep(OPEN_MENU_CHECK_INTERVAL);
    IS_WAITING_FOR_CLOSE.store(false, Ordering::SeqCst);
    apply_next_menu(&app);
  });
}

/// Must be called on the main thread, which the open menu keeps busy with its own events.
#[cfg(target_os = "windows")]
fn is_menu_open() -> bool {
  use winapi::um::processthreadsapi::GetCurrentThreadId;
  use winapi::um::winuser::{GetGUIThreadInfo, GUITHREADINFO, GUI_INMENUMODE, GUI_POPUPMENUMODE};

  unsafe {
    let mut info: GUITHREADINFO = std::mem::zeroed();
    info.cbSize = std::mem::size_of::<GUITHREADINFO>() as u32;
    GetGUIThreadInfo(GetCurrentThreadId(), &mut info) != 0
      && info.flags & (GUI_INMENUMODE | GUI_POPUPMENUMODE) != 0
  }
}

#[cfg(target_os = "windows")]
fn close_menu(_app: &AppHandle) {
  // winapi declares this one with parameters that it does not have
  #[link(name = "user32")]
  extern "system" {
    fn EndMenu() -> i32;
  }
  unsafe { EndMenu() };
}

#[cfg(target_os = "macos")]
#[link(name = "AppKit", kind = "framework")]
extern "C" {
  static NSEventTrackingRunLoopMode: cocoa::base::id;
}

/// Must be called on the main thread, which the open menu keeps busy with its own events.
#[cfg(target_os = "macos")]
fn is_menu_open() -> bool {
  use cocoa::base::{id, nil, BOOL, NO};

  unsafe {
    let run_loop: id = msg_send![class!(NSRunLoop), currentRunLoop];
    let mode: id = msg_send![run_loop, currentMode];
    if mode == nil {
      return false;
    }
    let is_tracking: BOOL = msg_send![mode, isEqualToString: NSEventTrackingRunLoopMode];
    is_tracking != NO
  }
}

/// Removing the menu from the tray closes it.
#[cfg(target_os = "macos")]
fn close_menu(app: &AppHandle) {
  if let Some(tray) = app.tray_by_id(TRAY_ID) {
    let _ = tray.set_menu(None::<Menu<Wry>>);
  }
  // So that the next one is not taken for the same
  MENU_STATE.lock().unwrap().current = None;
}

fn build_menu(app: &AppHandle, entries: &[MenuEntry]) -> tauri::Result<Menu<Wry>> {
  let items = build_items(app, entries)?;
  let items: Vec<&dyn IsMenuItem<Wry>> = items.iter().map(|item| item.as_ref()).collect();
  MenuBuilder::new(app).items(&items).build()
}

fn build_items(
  app: &AppHandle,
  entries: &[MenuEntry],
) -> tauri::Result<Vec<Box<dyn IsMenuItem<Wry>>>> {
  entries
    .iter()
    .map(|entry| {
      let item: Box<dyn IsMenuItem<Wry>> = match entry {
        MenuEntry::Separator => Box::new(PredefinedMenuItem::separator(app)?),
        MenuEntry::Submenu { text, entries } => {
          let items = build_items(app, entries)?;
          let items: Vec<&dyn IsMenuItem<Wry>> = items.iter().map(|item| item.as_ref()).collect();
          Box::new(Submenu::with_items(app, text, true, &items)?)
        }
        MenuEntry::Item {
          id,
          text,
          is_enabled,
          accelerator,
        } => Box::new(MenuItem::with_id(
          app,
          id,
          text,
          *is_enabled,
          accelerator.as_deref(),
        )?),
      };
      Ok(item)
    })
    .collect()
}

fn default_icon() -> tauri::Result<Image<'static>> {
  if cfg!(target_os = "windows") {
    Image::from_bytes(include_bytes!("../icons/tray128x128-color.png"))
  } else {
    Image::from_bytes(include_bytes!("../icons/tray128x128.png"))
  }
}

fn notification_icon(is_dark: bool) -> tauri::Result<Image<'static>> {
  if cfg!(target_os = "windows") && is_dark {
    Image::from_bytes(include_bytes!(
      "../icons/tray128x128-white-notification.png"
    ))
  } else {
    Image::from_bytes(include_bytes!("../icons/tray128x128-notification.png"))
  }
}

#[tauri::command]
pub fn set_icon(app_handle: AppHandle, name: &str, is_dark: bool) -> Result<(), String> {
  let tray = app_handle
    .tray_by_id(TRAY_ID)
    .ok_or("Tray icon not found")?;
  let icon = match name {
    "notification" => notification_icon(is_dark || utils::is_windows_system_uses_dark_theme()),
    _ => default_icon(),
  };

  tray
    .set_tooltip(Some("PasteBar"))
    .and_then(|_| tray.set_icon_with_as_template(Some(icon?), cfg!(target_os = "macos")))
    .map_err(|e| e.to_string())
}

fn get_bool_setting(app: &AppHandle, name: &str, default: bool) -> bool {
  app.state::<AppSettings>().get_bool(name, default)
}

#[cfg(any(target_os = "windows", test))]
const LEFT_CLICK_TOGGLES: &str = "isLeftClickTrayToOpenEnabledOnWindows";
#[cfg(any(target_os = "windows", test))]
const DOUBLE_CLICK_TOGGLES: &str = "isDoubleClickTrayToOpenEnabledOnWindows";
#[cfg(any(target_os = "windows", test))]
const NO_MENU_ON_LEFT_CLICK: &str = "isLeftClickTrayDisabledOnWindows";

/// The click settings that were never saved. A left click toggles the windows, unless the user
/// already chose something else.
#[cfg(any(target_os = "windows", test))]
fn missing_click_settings(settings: &SettingsMap) -> Vec<(&'static str, bool)> {
  let saved = |name: &str| settings.get(name).and_then(|setting| setting.value_bool);
  let names = [
    LEFT_CLICK_TOGGLES,
    DOUBLE_CLICK_TOGGLES,
    NO_MENU_ON_LEFT_CLICK,
  ];

  let is_new = names.iter().all(|name| saved(name).is_none());
  let left = saved(LEFT_CLICK_TOGGLES).unwrap_or(is_new);
  // Before 0.8.0, a double click toggled the windows until it was turned off
  [
    (LEFT_CLICK_TOGGLES, left),
    (DOUBLE_CLICK_TOGGLES, !left),
    (NO_MENU_ON_LEFT_CLICK, false),
  ]
  .into_iter()
  .filter(|(name, _)| saved(name).is_none())
  .collect()
}

/// Saves them, so that the settings page shows what the clicks do. Call it before the tray icon
/// exists.
#[cfg(target_os = "windows")]
pub fn save_missing_click_settings(app: &AppHandle) {
  let app_settings = app.state::<AppSettings>();
  let missing: Vec<Setting> = missing_click_settings(&app_settings.all())
    .into_iter()
    .map(|(name, value)| Setting {
      name: name.to_string(),
      value_text: None,
      value_bool: Some(value),
      value_int: None,
    })
    .collect();

  // All or none, because the next start takes a single one for a choice of the user
  if let Err(e) = app_settings.save_all(&missing) {
    eprintln!("Failed to save the settings of the tray icon: {}", e);
    for setting in missing {
      app_settings.set_in_memory(setting);
    }
  }
}

#[cfg(target_os = "windows")]
fn is_menu_on_left_click(app: &AppHandle) -> bool {
  !get_bool_setting(app, NO_MENU_ON_LEFT_CLICK, false)
    && !get_bool_setting(app, LEFT_CLICK_TOGGLES, false)
}

#[cfg(not(target_os = "windows"))]
fn is_menu_on_left_click(_app: &AppHandle) -> bool {
  true
}

/// The name is from the time when the tray read an environment variable.
#[tauri::command]
pub fn update_left_click_tray_env(
  app_handle: AppHandle,
  is_toggle_enabled: bool,
  is_disabled: bool,
) -> Result<(), String> {
  if cfg!(target_os = "windows") {
    if let Some(tray) = app_handle.tray_by_id(TRAY_ID) {
      tray
        .set_show_menu_on_left_click(!is_disabled && !is_toggle_enabled)
        .map_err(|e| e.to_string())?;
    }
  }
  Ok(())
}

#[cfg(target_os = "windows")]
fn on_tray_icon_event(tray: &TrayIcon, event: TrayIconEvent) {
  // A double click is a click, a double click, and a second release of the button
  static IS_SECOND_RELEASE: AtomicBool = AtomicBool::new(false);

  let app = tray.app_handle();
  match event {
    // A new click, also when the release before was lost
    TrayIconEvent::Click {
      button: MouseButton::Left,
      button_state: MouseButtonState::Down,
      ..
    } => IS_SECOND_RELEASE.store(false, Ordering::Relaxed),
    TrayIconEvent::Click {
      button: MouseButton::Left,
      button_state: MouseButtonState::Up,
      ..
    } => {
      let is_second_release = IS_SECOND_RELEASE.swap(false, Ordering::Relaxed);
      if !is_second_release && get_bool_setting(app, LEFT_CLICK_TOGGLES, false) {
        app_windows::spawn_toggle_from_tray(app);
      }
    }
    TrayIconEvent::DoubleClick {
      button: MouseButton::Left,
      ..
    } => {
      IS_SECOND_RELEASE.store(true, Ordering::Relaxed);
      // Its first click already toggled them, and they would go back
      if !get_bool_setting(app, LEFT_CLICK_TOGGLES, false)
        && get_bool_setting(app, DOUBLE_CLICK_TOGGLES, false)
      {
        app_windows::spawn_toggle_from_tray(app);
      }
    }
    _ => {}
  }
}

#[cfg(not(target_os = "windows"))]
fn on_tray_icon_event(_tray: &TrayIcon, _event: TrayIconEvent) {}

fn emit_to_main<S: Serialize + Clone>(app: &AppHandle, event: &str, payload: S) {
  if let Err(e) = app.emit_to("main", event, payload) {
    eprintln!("Failed to emit {}: {}", event, e);
  }
}

fn emit_history_enabled(app: &AppHandle, is_enabled: bool) {
  emit_to_main(
    app,
    "setting:update",
    SettingUpdatePayload {
      name: "isHistoryEnabled".to_string(),
      value_bool: Some(is_enabled),
      value_string: None,
      value_number: None,
    },
  );
}

fn on_menu_click(app: &AppHandle, id: &str) {
  match id {
    "quit" => app_windows::quit(app),
    "open" => app_windows::spawn_open(app, OpenWindows::MAIN),
    "open_history" => app_windows::spawn_open(app, OpenWindows::HISTORY),
    "open_both" => app_windows::spawn_open(app, OpenWindows::BOTH),
    "join_windows" => app_windows::spawn_join(app),
    "open_quick_paste" => quick_paste::spawn_open(app),
    "add_first_menu_item" => {
      app_windows::spawn_open(app, OpenWindows::MAIN);
      emit_to_main(app, "menu:add_first_menu_item", ());
    }
    "disable_history_capture" => emit_history_enabled(app, false),
    "enable_history_capture" => emit_history_enabled(app, true),
    item_id => use_item(app, item_id),
  }
}

/// What was chosen in the menu
enum Choice {
  MenuItem(AssociatedMenu),
  Clip(String),
  HistoryItem(String),
}

/// Copies, pastes or opens a menu item, clip or history item. Not at once, because on Windows it
/// waits before it pastes.
fn use_item(app: &AppHandle, item_id: &str) {
  // The menu can have been open when PasteBar was locked
  if app_lock::is_locked(app) {
    return;
  }

  // Now, because the menu can change while others are waiting
  let Some(choice) = find_choice(item_id) else {
    eprintln!("No item found with id: {}", item_id);
    return;
  };

  let app = app.clone();
  if let Choice::Clip(_) = choice {
    // It can run a command that takes long
    thread::spawn(move || log_error(use_choice(&app, choice)));
    return;
  }

  // The others one after the other, because each is copied some time before it is pasted
  static QUEUE: OnceLock<Sender<(AppHandle, Choice)>> = OnceLock::new();
  let queue = QUEUE.get_or_init(|| {
    let (sender, receiver) = channel::<(AppHandle, Choice)>();
    thread::spawn(move || {
      for (app, choice) in receiver {
        // On a thread of its own, so that the next ones still work after a crash
        let _ = thread::spawn(move || log_error(use_choice(&app, choice))).join();
      }
    });
    sender
  });
  if queue.send((app, choice)).is_err() {
    eprintln!("Failed to use the item of the tray menu");
  }
}

fn log_error(result: Result<(), String>) {
  if let Err(e) = result {
    eprintln!("Failed to use the item of the tray menu: {}", e);
  }
}

fn find_choice(item_id: &str) -> Option<Choice> {
  let state = MENU_STATE.lock().unwrap();
  let menu = state.current.as_ref()?;

  match menu.items.iter().find(|item| item.item_id == item_id) {
    Some(item) if item.is_clip => Some(Choice::Clip(item_id.to_string())),
    Some(item) => Some(Choice::MenuItem(item.clone())),
    None => menu
      .recent_history
      .iter()
      .any(|item| item.history_id == item_id)
      .then(|| Choice::HistoryItem(item_id.to_string())),
  }
}

fn use_choice(app: &AppHandle, choice: Choice) -> Result<(), String> {
  // It can have waited for others
  if app_lock::is_locked(app) {
    return Ok(());
  }

  let is_copy_only = get_bool_setting(app, "isMenuItemCopyOnlyEnabled", false);

  let (item_id, is_copied) = match choice {
    Choice::Clip(id) => {
      use_clip(app, &id, is_copy_only);
      (id, false)
    }
    Choice::MenuItem(item) => {
      let is_copied = copy_or_open_menu_item(app, &item, is_copy_only)?;
      (item.item_id, is_copied)
    }
    Choice::HistoryItem(id) => {
      copy_history_item(app, &id)?;
      (id, true)
    }
  };

  if is_copied && !is_copy_only {
    paste(app);
  }
  emit_to_main(app, "execMenuItemById", item_id);
  Ok(())
}

fn use_clip(app: &AppHandle, item_id: &str, is_copy_only: bool) {
  let delay = if cfg!(target_os = "windows") { 3 } else { 0 };

  tauri::async_runtime::block_on(async {
    if is_copy_only {
      clipboard_commands::copy_clip_item(app.clone(), item_id.to_string(), true).await;
    } else {
      copy_paste_clip_item_from_menu(app.clone(), item_id.to_string(), delay).await;
    }
  });
}

/// Whether it was copied. Links and paths are opened instead, unless the menu only copies.
fn copy_or_open_menu_item(
  app: &AppHandle,
  item: &AssociatedMenu,
  is_copy_only: bool,
) -> Result<bool, String> {
  let value = item.value.as_deref().unwrap_or("");

  if item.is_link.unwrap_or(false) {
    if !is_copy_only {
      opener::open(ensure_url_or_email_prefix(value))
        .map_err(|e| format!("Failed to open url: {}", e))?;
      return Ok(false);
    }
    copy_text(app, value, true)?;
  } else if item.is_path.unwrap_or(false) {
    if !is_copy_only {
      opener::open(value).map_err(|e| format!("Failed to open path: {}", e))?;
      return Ok(false);
    }
    copy_text(app, value, true)?;
  } else if let (Some(true), Some(path)) = (item.is_image, &item.image_path_full_res) {
    copy_image(path)?;
  } else if value.is_empty() {
    copy_text(app, &item.name, true)?;
  } else {
    copy_text(app, &remove_special_bbcode_tags(value), item.is_code != Some(true))?;
  }
  Ok(true)
}

fn copy_history_item(app: &AppHandle, history_id: &str) -> Result<(), String> {
  let item = history_service::get_clipboard_history_by_id(&history_id.to_string())
    .ok_or("History item not found")?;

  if let (Some(true), Some(false)) = (item.is_image, item.is_link) {
    copy_image(&item.image_path_full_res.ok_or("The image has no file")?)
  } else {
    copy_text(app, &item.value.ok_or("The history item is empty")?, false)
  }
}

fn copy_image(path: &str) -> Result<(), String> {
  let path = crate::db::to_absolute_image_path(path);
  let image = std::fs::read(&path).map_err(|e| format!("Failed to read the image: {}", e))?;
  write_image_to_clipboard(general_purpose::STANDARD.encode(image))
    .map_err(|e| format!("Failed to copy the image: {}", e))
}

fn copy_text(app: &AppHandle, text: &str, has_dates: bool) -> Result<(), String> {
  let settings = app.state::<AppSettings>().all();
  let mut text = apply_global_templates(text, &settings);
  if has_dates {
    text = fill_dates(&text, &settings, &[]);
  }
  app
    .clipboard()
    .write_text(text)
    .map_err(|e| format!("Failed to write to clipboard: {}", e))
}

fn paste(app: &AppHandle) {
  // Time to click into the app that gets it
  #[cfg(target_os = "windows")]
  thread::sleep(Duration::from_secs(3));

  #[cfg(target_os = "macos")]
  if !macos_accessibility_client::accessibility::application_is_trusted_with_prompt() {
    app_windows::spawn_open(app, OpenWindows::MAIN);
    emit_to_main(app, "macosx-permissions-modal", "show");
    return;
  }

  #[cfg(not(target_os = "macos"))]
  let _ = app;

  VKey.press_paste();
}

#[cfg(test)]
mod tests {
  use super::*;

  /// All three values after the start: left click, double click, no menu
  fn after_start(saved: &[(&str, bool)]) -> [bool; 3] {
    let mut values: std::collections::HashMap<&str, bool> = saved.iter().copied().collect();
    let settings = saved
      .iter()
      .map(|(name, value)| {
        let setting = crate::models::Setting {
          name: name.to_string(),
          value_text: None,
          value_bool: Some(*value),
          value_int: None,
        };
        (name.to_string(), setting)
      })
      .collect();
    for (name, value) in missing_click_settings(&settings) {
      assert!(values.insert(name, value).is_none(), "{name} was changed");
    }
    [
      LEFT_CLICK_TOGGLES,
      DOUBLE_CLICK_TOGGLES,
      NO_MENU_ON_LEFT_CLICK,
    ]
    .map(|name| values[name])
  }

  #[test]
  fn a_left_click_toggles_the_windows_by_default() {
    assert_eq!(after_start(&[]), [true, false, false]);
  }

  #[test]
  fn keeps_what_the_user_chose() {
    assert_eq!(
      after_start(&[(DOUBLE_CLICK_TOGGLES, true)]),
      [false, true, false]
    );
    assert_eq!(
      after_start(&[(DOUBLE_CLICK_TOGGLES, false)]),
      [false, false, false]
    );
    assert_eq!(
      after_start(&[(LEFT_CLICK_TOGGLES, true)]),
      [true, false, false]
    );
    // The double click worked, although the settings page did not show it
    assert_eq!(
      after_start(&[(LEFT_CLICK_TOGGLES, false)]),
      [false, true, false]
    );
    assert_eq!(
      after_start(&[(NO_MENU_ON_LEFT_CLICK, true)]),
      [false, true, true]
    );
  }
}

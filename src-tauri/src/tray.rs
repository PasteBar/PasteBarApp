//! The tray icon, its menu and what its clicks do.

use std::collections::HashMap;
use std::sync::atomic::{AtomicBool, Ordering};
use std::sync::Mutex;
use std::thread;
use std::time::Duration;

use inputbot::KeybdKey::VKey;
use serde::Serialize;
use tauri::image::Image;
use tauri::menu::{IsMenuItem, Menu, MenuBuilder, MenuItem, PredefinedMenuItem, Submenu};
#[cfg(target_os = "windows")]
use tauri::tray::{MouseButton, MouseButtonState};
use tauri::tray::{TrayIcon, TrayIconBuilder, TrayIconEvent};
use tauri::{AppHandle, Emitter, Manager, Wry};
use tauri_plugin_clipboard_manager::{Clipboard, ClipboardExt};

use crate::app_windows::{self, OpenWindows};
use crate::commands::clipboard_commands::{
  self, copy_paste_clip_item_from_menu, write_image_to_clipboard,
};
use crate::menu::{DbItems, DbRecentHistoryItems, MenuEntry};
use crate::models::Setting;
use crate::services::history_service;
use crate::services::utils::{
  self, apply_global_templates, debug_output, ensure_url_or_email_prefix,
  remove_special_bbcode_tags,
};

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
  current: Vec<MenuEntry>,
  /// What it will show when the open menu is closed
  next: Option<Vec<MenuEntry>>,
}

static MENU_STATE: Mutex<MenuState> = Mutex::new(MenuState {
  current: Vec::new(),
  next: None,
});

static IS_WAITING_FOR_CLOSE: AtomicBool = AtomicBool::new(false);

pub fn create(app: &AppHandle, entries: Vec<MenuEntry>) -> tauri::Result<()> {
  let menu = build_menu(app, &entries)?;
  MENU_STATE.lock().unwrap().current = entries;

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
pub fn set_menu(app: &AppHandle, entries: Vec<MenuEntry>) {
  MENU_STATE.lock().unwrap().next = Some(entries);
  apply_next_menu(app);
}

fn apply_next_menu(app: &AppHandle) {
  let app_handle = app.clone();
  let result = app.run_on_main_thread(move || {
    if is_menu_open() {
      wait_for_close(&app_handle);
      return;
    }

    let mut state = MENU_STATE.lock().unwrap();
    let Some(next) = state.next.take() else {
      return;
    };
    if next == state.current {
      return;
    }
    let Some(tray) = app_handle.tray_by_id(TRAY_ID) else {
      return;
    };
    match build_menu(&app_handle, &next).and_then(|menu| tray.set_menu(Some(menu))) {
      Ok(()) => state.current = next,
      Err(e) => eprintln!("Failed to update the tray menu: {}", e),
    }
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

/// Must be called on the main thread, which the open menu keeps busy with its own events.
#[cfg(target_os = "macos")]
fn is_menu_open() -> bool {
  use cocoa::appkit::NSEventTrackingRunLoopMode;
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
  let settings = app.state::<Mutex<HashMap<String, Setting>>>();
  let settings = settings.lock().unwrap();
  settings
    .get(name)
    .and_then(|setting| setting.value_bool)
    .unwrap_or(default)
}

#[cfg(target_os = "windows")]
fn is_menu_on_left_click(app: &AppHandle) -> bool {
  !get_bool_setting(app, "isLeftClickTrayDisabledOnWindows", false)
    && !get_bool_setting(app, "isLeftClickTrayToOpenEnabledOnWindows", false)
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
  let app = tray.app_handle();
  match event {
    TrayIconEvent::Click {
      button: MouseButton::Left,
      button_state: MouseButtonState::Up,
      ..
    } => {
      if get_bool_setting(app, "isLeftClickTrayToOpenEnabledOnWindows", false) {
        app_windows::spawn_toggle_from_tray(app);
      }
    }
    TrayIconEvent::DoubleClick {
      button: MouseButton::Left,
      ..
    } => {
      if get_bool_setting(app, "isDoubleClickTrayToOpenEnabledOnWindows", true) {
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

fn write_text(clipboard: &Clipboard<Wry>, text: String) {
  if let Err(e) = clipboard.write_text(text) {
    eprintln!("Failed to write to clipboard: {}", e);
  }
}

fn on_menu_click(app: &AppHandle, id: &str) {
  match id {
    "quit" => crate::quit(app),
    "open" => app_windows::spawn_open(app, OpenWindows::MAIN),
    "open_history" => app_windows::spawn_open(app, OpenWindows::HISTORY),
    "open_both" => app_windows::spawn_open(app, OpenWindows::BOTH),
    "join_windows" => app_windows::spawn_join(app),
    "open_quick_paste" => crate::spawn_open_quickpaste(app),
    "add_first_menu_item" => {
      app_windows::spawn_open(app, OpenWindows::MAIN);
      emit_to_main(app, "menu:add_first_menu_item", ());
    }
    "disable_history_capture" => emit_history_enabled(app, false),
    "enable_history_capture" => emit_history_enabled(app, true),
    item_id => use_item(app, item_id),
  }
}

/// Copies, pastes or opens a clip or history item.
fn use_item(app: &AppHandle, item_id: &str) {
  debug_output(|| {
    println!("system tray received a click on item id{:?} ", item_id);
  });

  let state: tauri::State<DbItems> = app.state::<DbItems>();
  let db_items_state = state.0.lock().unwrap();

  // Get the copy-only setting
  let app_settings = app.state::<Mutex<HashMap<String, Setting>>>();
  let settings_map = app_settings.lock().unwrap();
  let is_copy_only = settings_map
    .get("isMenuItemCopyOnlyEnabled")
    .and_then(|setting| setting.value_bool)
    .unwrap_or(false);

  debug_output(|| {
    println!("Looking for item with item_id: {:?}", item_id);
    println!("is_copy_only: {:?}", is_copy_only);
  });

  let item_opt = db_items_state.iter().find(|&item| item.item_id == item_id);

  if let Some(item) = item_opt {
    debug_output(|| {
      println!(
        "Found item in db_items_state with value: {:?} ",
        &item.value
      );
    });

    let manager = app.clipboard();

    if !item.is_clip {
      if let (Some(true), Some(false)) = (item.is_image, item.is_link) {
        let image_path = match &item.image_path_full_res {
          Some(path) => path,
          None => return (),
        };

        // Convert relative path to absolute path
        let absolute_path = crate::db::to_absolute_image_path(&image_path);
        let img_data = std::fs::read(&absolute_path).expect("Failed to read image from path");
        let base64_image = base64::encode(&img_data);

        write_image_to_clipboard(base64_image).expect("Failed to write image to clipboard");
      }
      if item.is_link.unwrap_or(false) {
        let url = item.value.as_deref().unwrap_or("");
        if is_copy_only {
          // Copy URL to clipboard instead of opening it
          // Apply global templates
          let final_text = apply_global_templates(url, &settings_map);
          debug_output(|| {
            println!("Copying URL to clipboard: {}", final_text);
          });
          write_text(manager, final_text);
        } else {
          let _ = opener::open(ensure_url_or_email_prefix(url))
            .map_err(|e| format!("Failed to open url: {}", e));
        }
      } else if item.is_path.unwrap_or(false) {
        let path = item.value.as_deref().unwrap_or("");
        if is_copy_only {
          // Copy path to clipboard instead of opening it
          // Apply global templates
          let final_text = apply_global_templates(path, &settings_map);
          debug_output(|| {
            println!("Copying path to clipboard: {}", final_text);
          });
          write_text(manager, final_text);
        } else {
          let _ = opener::open(path).map_err(|e| format!("Failed to open path: {}", e));
        }
      } else {
        if item.value.as_deref().unwrap_or("").is_empty() {
          // Apply global templates to item name
          let final_text = apply_global_templates(&item.name, &settings_map);
          debug_output(|| {
            println!("Copying item name to clipboard: {}", final_text);
          });
          write_text(manager, final_text);
        } else if let Some(ref item_value) = item.value {
          let text_to_copy = remove_special_bbcode_tags(item_value);
          // Apply global templates
          let final_text = apply_global_templates(&text_to_copy, &settings_map);
          debug_output(|| {
            println!("Copying item value to clipboard: {}", final_text);
          });
          write_text(manager, final_text);
        }
      }

      #[cfg(target_os = "windows")]
      {
        thread::sleep(Duration::from_secs(3));
      }

      #[cfg(target_os = "macos")]
      fn query_accessibility_permissions() -> bool {
        macos_accessibility_client::accessibility::application_is_trusted_with_prompt()
      }

      #[cfg(target_os = "windows")]
      fn query_accessibility_permissions() -> bool {
        return true;
      }

      // Only auto-paste if not in copy-only mode
      if !is_copy_only {
        #[cfg(any(target_os = "windows", target_os = "macos"))]
        if query_accessibility_permissions() {
          VKey.press_paste();
        } else {
          app_windows::spawn_open(app, OpenWindows::MAIN);
          emit_to_main(app, "macosx-permissions-modal", "show");
        }
      }

      emit_to_main(app, "execMenuItemById", item_id);
    } else {
      let app_clone = app.clone();
      let item_id_string = item_id.to_string();

      thread::spawn(move || {
        let rt = tokio::runtime::Runtime::new().unwrap();

        let delay = if cfg!(target_os = "windows") { 3 } else { 0 };

        rt.block_on(async {
          let app_handle = app_clone.clone();
          let menu_item_id = item_id_string.clone();

          if is_copy_only {
            // For copy-only mode, use copy function instead of copy-paste
            clipboard_commands::copy_clip_item(app_clone, item_id_string, true).await;
          } else {
            copy_paste_clip_item_from_menu(app_clone, item_id_string, delay).await;
          }

          emit_to_main(&app_handle, "execMenuItemById", &menu_item_id);
        });
      });
    }
  } else {
    debug_output(|| {
      println!(
        "Item not found in db_items_state, checking recent history for: {:?}",
        item_id
      );
    });

    let recent_history_state: tauri::State<DbRecentHistoryItems> =
      app.state::<DbRecentHistoryItems>();
    let db_recent_history_items_state = recent_history_state.0.lock().unwrap();

    if let Some(history_item) = db_recent_history_items_state
      .iter()
      .find(|&item| item.history_id == item_id)
    {
      let detailed_history_item =
        history_service::get_clipboard_history_by_id(&history_item.history_id);

      if detailed_history_item.is_none() {
        debug_output(|| {
          println!("History item not found");
        });
      }

      let detailed_history_item = detailed_history_item.unwrap();

      let manager = app.clipboard();

      if let (Some(true), Some(false)) = (
        detailed_history_item.is_image,
        detailed_history_item.is_link,
      ) {
        let image_path = match detailed_history_item.image_path_full_res {
          Some(path) => path,
          None => return (),
        };

        // Convert relative path to absolute path
        let absolute_path = crate::db::to_absolute_image_path(&image_path);
        let img_data = std::fs::read(&absolute_path).expect("Failed to read image from path");
        let base64_image = base64::encode(&img_data);

        write_image_to_clipboard(base64_image).expect("Failed to write image to clipboard");
      } else {
        let value = match detailed_history_item.value {
          Some(val) => val,
          None => return (),
        };
        // Apply global templates
        let final_text = apply_global_templates(&value, &settings_map);
        write_text(manager, final_text);
      }

      #[cfg(target_os = "windows")]
      {
        thread::sleep(Duration::from_secs(3));
      }

      #[cfg(target_os = "macos")]
      fn query_accessibility_permissions() -> bool {
        macos_accessibility_client::accessibility::application_is_trusted_with_prompt()
      }

      #[cfg(target_os = "windows")]
      fn query_accessibility_permissions() -> bool {
        return true;
      }

      // Only auto-paste if not in copy-only mode
      if !is_copy_only {
        #[cfg(any(target_os = "windows", target_os = "macos"))]
        if query_accessibility_permissions() {
          VKey.press_paste();
        } else {
          app_windows::spawn_open(app, OpenWindows::MAIN);
          emit_to_main(app, "macosx-permissions-modal", "show");
        }
      }

      emit_to_main(app, "execMenuItemById", item_id);
    } else {
      debug_output(|| {
        println!("No item found with id: {:?}", item_id);
      });
    }
  }
}

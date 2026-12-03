//! Commands about PasteBar itself: start, settings, autostart and permissions.

use std::env::current_exe;
use std::sync::atomic::{AtomicBool, Ordering};
use std::sync::Arc;

use auto_launch::{AutoLaunch, AutoLaunchBuilder};
use serde::Serialize;
use tauri::{AppHandle, Manager, State, WebviewWindow};

use crate::db::{self, AppConstants};
use crate::models::Setting;
use crate::services::settings_service::{AppSettings, SettingsMap};
use crate::services::utils::debug_output;
use crate::{app_lock, app_windows, hotkeys, main_window, quick_paste, start_log};

#[derive(Serialize)]
struct AppReadyResponse<'a> {
  permissionstrusted: bool,
  constants: &'a AppConstants<'a>,
  settings: Arc<SettingsMap>,
}

#[tauri::command]
pub fn open_path_or_app(path: String) -> Result<(), String> {
  opener::open(path).map_err(|e| format!("Failed to open path: {}", e))
}

#[tauri::command]
pub fn get_device_id() -> Result<String, String> {
  match mid::get("PasteBarApp") {
    Ok(id) => {
      debug_output(|| {
        println!("Device ID: {}", &id[..24]);
      });
      Ok(id[..24].to_string())
    }
    Err(e) => Err(e.to_string()),
  }
}

#[tauri::command]
pub fn get_bool_setting(app_settings: State<AppSettings>, name: String) -> Option<bool> {
  app_settings
    .get(&name)
    .and_then(|setting| setting.value_bool)
}

#[tauri::command]
pub fn update_setting(app_handle: AppHandle, setting: Setting) -> Result<String, String> {
  let app_settings = app_handle.state::<AppSettings>();

  if app_lock::is_locking(&setting) {
    // At once, and also when it cannot be saved
    app_settings.set_in_memory(setting.clone());
    // Quick Paste has no lock screen
    quick_paste::close(&app_handle);
  }

  app_settings.save(&setting).map_err(|e| e.to_string())?;

  if let Err(e) = main_window::update_min_size(&app_handle, &setting.name) {
    eprintln!("Failed to change the minimum size: {}", e);
  }
  Ok("ok".to_string())
}

/// A test build with another name has an entry of its own.
fn auto_launch(app_handle: &AppHandle) -> AutoLaunch {
  let current_exe = current_exe().unwrap();

  AutoLaunchBuilder::new()
    .set_app_name(&app_handle.package_info().name)
    .set_app_path(current_exe.to_str().unwrap())
    .set_use_launch_agent(true)
    .build()
    .unwrap()
}

#[tauri::command]
pub fn is_autostart_enabled(app_handle: AppHandle) -> Result<bool, bool> {
  Ok(auto_launch(&app_handle).is_enabled().unwrap())
}

#[tauri::command]
pub fn autostart(app_handle: AppHandle, enabled: bool) -> Result<bool, bool> {
  let auto_start = auto_launch(&app_handle);

  if enabled {
    auto_start.enable().unwrap();
  } else {
    auto_start.disable().unwrap();
  }

  Ok(auto_start.is_enabled().unwrap())
}

#[tauri::command]
pub fn app_ready(
  app_handle: AppHandle,
  calling_window: WebviewWindow,
) -> Result<String, String> {
  let window = app_handle
    .get_webview_window("main")
    .ok_or("Main window not found")?;

  main_window::fix_size(&window).map_err(|e| e.to_string())?;

  // The history window and a reload of the page call this too. Then a window that the user
  // closed must stay closed.
  static IS_STARTED: AtomicBool = AtomicBool::new(false);
  start_log::set_started();
  if calling_window.label() == "main" && !IS_STARTED.swap(true, Ordering::Relaxed) {
    app_windows::spawn_open_at_start(&app_handle);

    // After the start, and only for those who use it
    #[cfg(target_os = "windows")]
    if hotkeys::has_quick_paste_hotkey(&app_handle) {
      quick_paste::spawn_prepare(&app_handle, std::time::Duration::from_secs(5));
    }
  }
  if calling_window.label() == "main" {
    hotkeys::spawn_sync(&app_handle);
  }

  debug_output(|| {
    println!("app_ready on client");
  });

  let constants = db::APP_CONSTANTS
    .get()
    .ok_or("APP_CONSTANTS not initialized")?;

  let mut is_permissions_trusted = true;

  #[cfg(target_os = "macos")]
  {
    is_permissions_trusted =
      macos_accessibility_client::accessibility::application_is_trusted_with_prompt();

    debug_output(|| {
      println!("Application is trusted: {}", is_permissions_trusted);
    });
  }

  let response = AppReadyResponse {
    constants: constants,
    permissionstrusted: is_permissions_trusted,
    settings: app_handle.state::<AppSettings>().all(),
  };

  let serialized = serde_json::to_string(&response).map_err(|e| e.to_string())?;

  Ok(serialized)
}

#[tauri::command]
pub fn get_app_settings(app_handle: AppHandle) -> Result<String, String> {
  println!("app_settings on client");

  let constants = db::APP_CONSTANTS
    .get()
    .ok_or("APP_CONSTANTS not initialized")?;

  let response = AppReadyResponse {
    constants: constants,
    permissionstrusted: true,
    settings: app_handle.state::<AppSettings>().all(),
  };

  let serialized = serde_json::to_string(&response).map_err(|e| e.to_string())?;

  Ok(serialized)
}

#[tauri::command]
pub fn open_osx_accessibility_preferences() {
  #[cfg(target_os = "macos")]
  {
    let url = "x-apple.systempreferences:com.apple.preference.security?Privacy_Accessibility";
    if let Err(err) = opener::open(url) {
      eprintln!("Failed to open URL: {}", err);
    }
  }
}

#[tauri::command]
pub fn check_osx_accessibility_preferences() -> bool {
  #[cfg(target_os = "macos")]
  {
    macos_accessibility_client::accessibility::application_is_trusted()
  }

  #[cfg(target_os = "windows")]
  {
    true
  }
}

//! Commands about PasteBar itself: start, settings, autostart and permissions.

#[cfg(not(all(target_os = "macos", feature = "app-store")))]
use std::env::current_exe;
use std::sync::atomic::{AtomicBool, Ordering};
use std::sync::Arc;

#[cfg(not(all(target_os = "macos", feature = "app-store")))]
use auto_launch::{AutoLaunch, AutoLaunchBuilder};
use serde::Serialize;
use tauri::{AppHandle, Manager, State, WebviewWindow};
#[cfg(target_os = "macos")]
use tauri::Emitter;

use crate::db::{self, AppConstants};
use crate::models::Setting;
use crate::services::settings_service::{self, AppSettings, SettingsMap};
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

/// Adds the app to the Secret Apps List and turns the list on, in one step with the list as it is saved now: an
/// app that another window adds at the same time stays in it. Then masks the history item `history_id`, here
/// too, so that it is masked also when the window that asked is closed meanwhile; every window is told, as after
/// a mask from the menu. Gives the saved list, and whether the item was masked: the list is saved also when it was
/// not, the windows show it so.
#[tauri::command]
pub fn add_to_secret_app_list(
  app_handle: AppHandle,
  app_name: String,
  history_id: Option<String>,
) -> Result<SecretAppAdded, String> {
  let changed = app_handle
    .state::<AppSettings>()
    .update_with(|map| {
      let saved = map
        .get("historySecretAppList")
        .and_then(|setting| setting.value_text.as_deref())
        .unwrap_or("");
      vec![
        Setting {
          name: "historySecretAppList".to_string(),
          value_text: Some(settings_service::with_app_added(saved, &app_name)),
          value_bool: None,
          value_int: None,
        },
        Setting {
          name: "isSecretAppListEnabled".to_string(),
          value_text: None,
          value_bool: Some(true),
          value_int: None,
        },
      ]
    })
    .map_err(|e| e.to_string())?;
  let list = changed[0].value_text.clone().unwrap_or_default();
  // Every window shows the saved list, as after a change of a setting there (`settings-store-sync`), also when
  // the window that asked is closed meanwhile
  for (setting, value) in [
    ("historySecretAppList", serde_json::json!(list)),
    ("isSecretAppListEnabled", serde_json::json!(true)),
  ] {
    let _ = tauri::Emitter::emit(
      &app_handle,
      "settings-store-sync",
      serde_json::json!({ "windowLabel": "backend", "payload": { "setting": setting, "value": value } }),
    );
  }
  if let Some(history_id) = history_id {
    // Saved, and every window and the tray menu told, as a mask from the menu
    let result = crate::commands::history_commands::set_masked(&app_handle, &history_id, true);
    if result != "ok" {
      eprintln!("Failed to mask the history item: {}", result);
      return Ok(SecretAppAdded {
        list,
        is_masked: false,
      });
    }
  }
  Ok(SecretAppAdded {
    list,
    is_masked: true,
  })
}

/// Removes the app from the Secret Apps List (in any case), in one step with the list as it is saved now, and
/// gives the saved list. Every window is told. The list stays on, and history items that are masked stay masked:
/// only the next copies from the app are no longer Secret.
#[tauri::command]
pub fn remove_from_secret_app_list(
  app_handle: AppHandle,
  app_name: String,
) -> Result<String, String> {
  let changed = app_handle
    .state::<AppSettings>()
    .update_with(|map| {
      let saved = map
        .get("historySecretAppList")
        .and_then(|setting| setting.value_text.as_deref())
        .unwrap_or("");
      vec![Setting {
        name: "historySecretAppList".to_string(),
        value_text: Some(settings_service::with_app_removed(saved, &app_name)),
        value_bool: None,
        value_int: None,
      }]
    })
    .map_err(|e| e.to_string())?;
  let list = changed[0].value_text.clone().unwrap_or_default();
  let _ = tauri::Emitter::emit(
    &app_handle,
    "settings-store-sync",
    serde_json::json!({
      "windowLabel": "backend",
      "payload": { "setting": "historySecretAppList", "value": list }
    }),
  );
  Ok(list)
}

/// What `add_to_secret_app_list` saved
#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
pub struct SecretAppAdded {
  list: String,
  /// The history item is masked; true also when none was given
  is_masked: bool,
}

/// A test build with another name has an entry of its own.
#[cfg(not(all(target_os = "macos", feature = "app-store")))]
fn auto_launch(app_handle: &AppHandle) -> AutoLaunch {
  let current_exe = current_exe().unwrap();

  AutoLaunchBuilder::new()
    .set_app_name(&app_handle.package_info().name)
    .set_app_path(current_exe.to_str().unwrap())
    .set_use_launch_agent(true)
    .build()
    .unwrap()
}

#[cfg(not(all(target_os = "macos", feature = "app-store")))]
#[tauri::command]
pub fn is_autostart_enabled(app_handle: AppHandle) -> Result<bool, bool> {
  Ok(auto_launch(&app_handle).is_enabled().unwrap())
}

/// The Mac App Store build: SMAppService
#[cfg(all(target_os = "macos", feature = "app-store"))]
#[tauri::command]
pub fn is_autostart_enabled(_app_handle: AppHandle) -> Result<bool, bool> {
  Ok(crate::login_item::is_enabled())
}

#[cfg(all(target_os = "macos", feature = "app-store"))]
#[tauri::command]
pub fn autostart(_app_handle: AppHandle, enabled: bool) -> Result<bool, bool> {
  if let Err(e) = crate::login_item::set_enabled(enabled) {
    eprintln!("Failed to change start at login: {}", e);
  }
  Ok(crate::login_item::is_enabled())
}

#[cfg(not(all(target_os = "macos", feature = "app-store")))]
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
    // Only checked: macOS shows its request when the user clicks the button in the dialog of PasteBar
    is_permissions_trusted = is_accessibility_trusted();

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

/// PasteBar asked macOS for the accessibility permission in this run. macOS shows its request only
/// once in a run.
#[cfg(target_os = "macos")]
static IS_ACCESSIBILITY_ASKED: AtomicBool = AtomicBool::new(false);

/// Whether PasteBar has the accessibility permission. If not, macOS adds PasteBar to its list, switched
/// off, and asks the user (once in a run); its button opens that list.
#[cfg(target_os = "macos")]
pub fn ask_for_accessibility() -> bool {
  IS_ACCESSIBILITY_ASKED.store(true, Ordering::SeqCst);
  #[cfg(not(feature = "app-store"))]
  {
    macos_accessibility_client::accessibility::application_is_trusted_with_prompt()
  }
  // Also asks: macOS adds PasteBar to the list and shows its request
  #[cfg(feature = "app-store")]
  unsafe {
    CGRequestPostEventAccess()
  }
}

/// Whether PasteBar may press keys in other apps: the switch of PasteBar in the Accessibility list of
/// System Settings. The direct-download build asks AXIsProcessTrusted. The Mac App Store build also accepts
/// the permission to post keyboard events (CGEventPost, which the paste uses, and which the App Sandbox
/// allows). CGPreflightPostEventAccess keeps its first answer until PasteBar starts again, so it alone would
/// not see the switch turned on while the dialog waits for it; AXIsProcessTrusted sees it at once.
#[cfg(target_os = "macos")]
pub fn is_accessibility_trusted() -> bool {
  let is_trusted = macos_accessibility_client::accessibility::application_is_trusted();
  #[cfg(feature = "app-store")]
  let is_trusted = is_trusted || unsafe { CGPreflightPostEventAccess() };
  is_trusted
}

#[cfg(all(target_os = "macos", feature = "app-store"))]
#[link(name = "CoreGraphics", kind = "framework")]
extern "C" {
  fn CGPreflightPostEventAccess() -> bool;
  fn CGRequestPostEventAccess() -> bool;
}

/// Before PasteBar presses keys in another app: a paste, the keys after a paste, a form fill. Without the
/// accessibility permission macOS drops those keys without a word, so PasteBar opens its main window with
/// its dialog (the picture of the list, checked every second) and lets macOS ask too, once in a run. Checked
/// each time: the user can skip the dialog at the start, or turn the permission off later.
pub fn can_press_keys(app: &AppHandle) -> bool {
  // The live answer first: the request of the App Store build (CGRequestPostEventAccess) keeps its first
  // answer until PasteBar starts again, so after the switch is turned on it alone would still say no, and
  // the dialog would open after each paste
  #[cfg(target_os = "macos")]
  if !is_accessibility_trusted() && !ask_for_accessibility() {
    // A paste from Quick Paste with "auto-close" off: its window stays on top and would cover the dialog
    crate::quick_paste::close_shown_without_hiding(app);
    app_windows::spawn_open(app, app_windows::OpenWindows::MAIN);
    if let Err(e) = app.emit_to("main", "macosx-permissions-modal", "show") {
      eprintln!("Failed to show the accessibility dialog: {}", e);
    }
    return false;
  }

  #[cfg(not(target_os = "macos"))]
  let _ = app;

  true
}

/// The answer of a paste command when nothing was pasted for want of the permission (the dialog is open)
pub const NO_ACCESSIBILITY: &str = "no_accessibility";

/// For the dialog of PasteBar that opens on its own: macOS asks, if it has not in this run. It does not
/// open System Settings, the request of macOS has a button for that.
#[tauri::command]
pub fn ask_osx_accessibility() {
  #[cfg(target_os = "macos")]
  if !IS_ACCESSIBILITY_ASKED.load(Ordering::SeqCst) {
    ask_for_accessibility();
  }
}

#[tauri::command]
pub fn open_osx_accessibility_preferences() {
  #[cfg(target_os = "macos")]
  {
    // The first time, the request of macOS is enough. Then PasteBar is already in the list, and the
    // list is opened: only its switch has to be turned on.
    if !IS_ACCESSIBILITY_ASKED.load(Ordering::SeqCst) && !ask_for_accessibility() {
      return;
    }
    // Since macOS 13 the pane has a new id. The old one also works, but on macOS 27 it sometimes
    // opens another pane (Wi-Fi, Apple Account) or only the top of Privacy & Security.
    let is_ventura_or_later = matches!(
      tauri_plugin_os::version(),
      tauri_plugin_os::Version::Semantic(major, _, _) if major >= 13
    );
    let pane = if is_ventura_or_later {
      "com.apple.settings.PrivacySecurity.extension"
    } else {
      "com.apple.preference.security"
    };
    let url = format!("x-apple.systempreferences:{pane}?Privacy_Accessibility");
    if let Err(err) = opener::open(url) {
      eprintln!("Failed to open URL: {}", err);
    }
  }
}

#[tauri::command]
pub fn check_osx_accessibility_preferences() -> bool {
  #[cfg(target_os = "macos")]
  {
    is_accessibility_trusted()
  }

  #[cfg(target_os = "windows")]
  {
    true
  }
}

//! Whether PasteBar is locked. The pages show the lock screen, and the tray menu, Quick Paste and
//! the hotkeys ask here.

use tauri::{AppHandle, Manager};

use crate::models::Setting;
use crate::services::settings_service::AppSettings;

const LOCKED_SETTING: &str = "isAppLocked";

pub fn is_locked(app: &AppHandle) -> bool {
  app.state::<AppSettings>().get_bool(LOCKED_SETTING, false)
}

pub fn is_locking(setting: &Setting) -> bool {
  setting.name == LOCKED_SETTING && setting.value_bool == Some(true)
}

/// The tray menu exists before the page has loaded and shows the lock screen.
pub fn lock_at_start(app: &AppHandle) {
  let app_settings = app.state::<AppSettings>();
  if !app_settings.get_bool("isScreenLockPassCodeRequireOnStart", false) {
    return;
  }

  let locked = Setting {
    name: LOCKED_SETTING.to_string(),
    value_bool: Some(true),
    value_text: None,
    value_int: None,
  };

  // In memory first, so that it is locked also when it cannot be saved
  app_settings.set_in_memory(locked.clone());
  if let Err(e) = app_settings.save(&locked) {
    eprintln!("Failed to save the lock: {}", e);
  }
}

//! Creates the main window. Opening, hiding and splitting it is in app_windows.

use std::time::Duration;

use fns::debounce;
use tauri::{App, AppHandle, LogicalSize, Manager, WebviewUrl, WebviewWindow, WebviewWindowBuilder, WindowEvent};
use window_state::{AppHandleExt, StateFlags, WindowExt};

use crate::portable;
use crate::services::settings_service::{AppSettings, SettingsMap};
#[cfg(target_os = "macos")]
use crate::window_ext::WindowButtons;

const DEFAULT_SIZE: (f64, f64) = (1100., 730.);
const HISTORY_ONLY: &str = "isHistoryPanelVisibleOnly";
const SMALL_WINDOW: &str = "isSmallWindowAllowed";

fn is_on(settings: &SettingsMap, name: &str) -> bool {
  settings
    .get(name)
    .and_then(|setting| setting.value_bool)
    .unwrap_or(false)
}

fn min_size(settings: &SettingsMap) -> (f64, f64) {
  match (is_on(settings, HISTORY_ONLY), is_on(settings, SMALL_WINDOW)) {
    (true, true) => (300., 400.),
    (true, false) => (310., 620.),
    (false, _) => (720., 620.),
  }
}

/// After a setting was saved. Without the small window, a new limit needs a restart.
pub fn update_min_size(app: &AppHandle, changed_setting: &str) -> tauri::Result<()> {
  let settings = app.state::<AppSettings>().all();
  let is_changed = changed_setting == SMALL_WINDOW
    || (changed_setting == HISTORY_ONLY && is_on(&settings, SMALL_WINDOW));
  let Some(window) = app.get_webview_window("main").filter(|_| is_changed) else {
    return Ok(());
  };

  let (min_width, min_height) = min_size(&settings);
  window.set_min_size(Some(LogicalSize::new(min_width, min_height)))?;
  match size_if_normal(&window)? {
    Some(size) if size.width < min_width - 1. || size.height < min_height - 1. => window
      .set_size(LogicalSize::new(
        size.width.max(min_width),
        size.height.max(min_height),
      )),
    _ => Ok(()),
  }
}

/// Nothing when it is minimized, maximized or in full screen.
fn size_if_normal(window: &WebviewWindow) -> tauri::Result<Option<LogicalSize<f64>>> {
  let is_normal = !window.is_minimized().unwrap_or(false)
    && !window.is_maximized().unwrap_or(false)
    && !window.is_fullscreen().unwrap_or(false);
  if !is_normal {
    return Ok(None);
  }
  let size = window
    .inner_size()?
    .to_logical::<f64>(window.scale_factor()?);
  Ok(Some(size))
}

/// PasteBar has no menu bar on Windows.
#[cfg(target_os = "macos")]
pub fn set_menu(app: &App) -> tauri::Result<()> {
  use tauri::menu::{MenuBuilder, SubmenuBuilder};

  let submenu = SubmenuBuilder::new(app, "PasteBar")
    .close_window()
    .copy()
    .select_all()
    .undo()
    .redo()
    .paste()
    .build()?;
  app.set_menu(MenuBuilder::new(app).item(&submenu).build()?)?;
  Ok(())
}

/// It stays hidden. The windows that were open last are opened when the page has loaded.
pub fn create(app: &App) -> tauri::Result<()> {
  let (min_width, min_height) = min_size(&app.state::<AppSettings>().all());
  let window_builder =
    WebviewWindowBuilder::new(app, "main", WebviewUrl::App("index.html".into()))
      .inner_size(DEFAULT_SIZE.0, DEFAULT_SIZE.1)
      .min_inner_size(min_width, min_height)
      .disable_drag_drop_handler()
      // As in Tauri 1, because the saved data of the page belongs to the address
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

  let window = portable::with_webview_dir(window_builder).build()?;

  window.set_title("PasteBar")?;

  #[cfg(target_os = "windows")]
  window.set_decorations(false)?;

  #[cfg(target_os = "macos")]
  window.hide_window_buttons();

  let app_handle = app.handle().clone();
  // Also whether it is maximized: PasteBar does not get to save when Windows shuts down
  let debounced_save = debounce(
    move |_: ()| {
      app_handle
        .save_window_state(StateFlags::POSITION | StateFlags::SIZE | StateFlags::MAXIMIZED)
        .unwrap_or_else(|e| eprintln!("Failed to save window state: {}", e));
    },
    Duration::from_secs(1),
  );

  let window_clone = window.clone();
  window.on_window_event(move |e| match e {
    WindowEvent::Moved(_) => {
      debounced_save.call(());
    }
    WindowEvent::Resized(_) => {
      // At once, because it can be minimized before the save
      window_clone.remember_state(StateFlags::MAXIMIZED);
      debounced_save.call(());
    }
    _ => {}
  });

  window.hide()
}

/// A window that was saved in the narrow history layout is too small for the full one.
pub fn fix_size(window: &WebviewWindow) -> tauri::Result<()> {
  let Some(size) = size_if_normal(window)? else {
    return Ok(());
  };
  let (min_width, min_height) = min_size(&window.state::<AppSettings>().all());

  // Less than a pixel can be lost in the conversion
  if size.width < min_width - 1. || size.height < min_height - 1. {
    window.set_size(LogicalSize::new(DEFAULT_SIZE.0, DEFAULT_SIZE.1))?;
  }
  Ok(())
}

#[cfg(test)]
mod tests {
  use super::*;
  use crate::models::Setting;

  fn size(on: &[&str]) -> (f64, f64) {
    let settings = on.iter().map(|name| {
      let setting = Setting {
        name: name.to_string(),
        value_text: None,
        value_bool: Some(true),
        value_int: None,
      };
      (name.to_string(), setting)
    });
    min_size(&settings.collect())
  }

  #[test]
  fn only_the_history_can_be_small() {
    assert_eq!(size(&[]), (720., 620.));
    assert_eq!(size(&[HISTORY_ONLY]), (310., 620.));
    assert_eq!(size(&[SMALL_WINDOW]), (720., 620.));
    assert_eq!(size(&[HISTORY_ONLY, SMALL_WINDOW]), (300., 400.));
  }
}

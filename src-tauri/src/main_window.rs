//! Creates the main window. Opening, hiding and splitting it is in app_windows.

use std::time::Duration;

use fns::debounce;
use tauri::{App, LogicalSize, Manager, WebviewUrl, WebviewWindow, WebviewWindowBuilder, WindowEvent};
use window_state::{AppHandleExt, StateFlags, WindowExt};

use crate::services::settings_service::{AppSettings, SettingsMap};
#[cfg(target_os = "macos")]
use crate::window_ext::WindowButtons;

const DEFAULT_SIZE: (f64, f64) = (1100., 730.);
const MIN_HEIGHT: f64 = 620.;

fn min_width(settings: &SettingsMap) -> f64 {
  let is_history_only = settings
    .get("isHistoryPanelVisibleOnly")
    .and_then(|setting| setting.value_bool)
    .unwrap_or(false);

  if is_history_only {
    310.
  } else {
    720.
  }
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
  let window_builder =
    WebviewWindowBuilder::new(app, "main", WebviewUrl::App("index.html".into()))
      .inner_size(DEFAULT_SIZE.0, DEFAULT_SIZE.1)
      .min_inner_size(min_width(&app.state::<AppSettings>().all()), MIN_HEIGHT)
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

  let window = window_builder.build()?;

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
  let is_normal = !window.is_minimized().unwrap_or(false)
    && !window.is_maximized().unwrap_or(false)
    && !window.is_fullscreen().unwrap_or(false);
  if !is_normal {
    return Ok(());
  }

  let min_width = min_width(&window.state::<AppSettings>().all());
  let size = window
    .inner_size()?
    .to_logical::<f64>(window.scale_factor()?);

  // Less than a pixel can be lost in the conversion
  if size.width < min_width - 1. || size.height < MIN_HEIGHT - 1. {
    window.set_size(LogicalSize::new(DEFAULT_SIZE.0, DEFAULT_SIZE.1))?;
  }
  Ok(())
}

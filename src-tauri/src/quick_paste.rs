//! The Quick Paste window. It is made when it opens, and gone when it closes.

use std::sync::atomic::{AtomicBool, Ordering};
#[cfg(target_os = "macos")]
use std::sync::Mutex;
use std::time::Duration;
#[cfg(target_os = "macos")]
use std::time::Instant;

use tauri::{
  AppHandle, Emitter, LogicalSize, Manager, WebviewUrl, WebviewWindowBuilder, WindowEvent,
};
#[cfg(target_os = "macos")]
use tauri_plugin_dialog::DialogExt;
use tokio::time::sleep;
use window_state::{AppHandleExt, StateFlags};

use crate::app_windows::{self, OpenWindows};
use crate::commands::clipboard_commands;
use crate::services::translations::translations::Translations;
use crate::{app_lock, quickpaste_position};

pub const LABEL: &str = "quickpaste";

pub fn close(app: &AppHandle) {
  if let Some(window) = app.get_webview_window(LABEL) {
    if let Err(e) = window.destroy() {
      eprintln!("Failed to close Quick Paste: {}", e);
    }
  }
}

#[cfg(target_os = "macos")]
fn return_focus_to_previous_window(app_handle: &AppHandle) -> Result<(), String> {
  app_handle
    .hide()
    .map_err(|e| format!("Failed to hide application: {}", e))
}

// Upper bound on how long we wait for the main thread to run the application
// hide. If the event loop is wedged rather than gone the oneshot sender is
// never dropped, so without this the caller would await forever.
#[cfg(target_os = "macos")]
const FOCUS_RESTORE_TIMEOUT: Duration = Duration::from_secs(1);

// Set on a Quick Paste window when focus restoration failed. Closing the window
// normally hides the application, which by then could pull away a window the user
// has opened since. Each Quick Paste window has its own flag.
#[cfg(target_os = "macos")]
type SkipHideOnClose = std::sync::Arc<AtomicBool>;

#[cfg(target_os = "macos")]
static QUICKPASTE_SKIP_HIDE: Mutex<Option<SkipHideOnClose>> = Mutex::new(None);

#[cfg(target_os = "macos")]
async fn return_focus_to_previous_window_on_main_thread(
  app_handle: &AppHandle,
) -> Result<(), String> {
  let (sender, receiver) = tokio::sync::oneshot::channel();
  let app_handle_clone = app_handle.clone();
  let requested_at = Instant::now();

  app_handle
    .run_on_main_thread(move || {
      // Too late: hiding the app now would pull away a window the user may have
      // opened in the meantime. Dropping the sender reports the failure.
      if sender.is_closed() || requested_at.elapsed() >= FOCUS_RESTORE_TIMEOUT {
        return;
      }
      let _ = sender.send(return_focus_to_previous_window(&app_handle_clone));
    })
    .map_err(|e| format!("Failed to schedule application hide: {}", e))?;

  match tokio::time::timeout(FOCUS_RESTORE_TIMEOUT, receiver).await {
    Ok(Ok(hide_result)) => hide_result,
    Ok(Err(e)) => Err(format!("Failed to receive application hide result: {}", e)),
    Err(_) => Err(format!(
      "Timed out after {} ms waiting for the application hide to run on the main thread",
      FOCUS_RESTORE_TIMEOUT.as_millis()
    )),
  }
}

#[tauri::command]
pub async fn quickpaste_hide_paste_close(
  app_handle: AppHandle,
  history_id: String,
) -> Result<(), String> {
  // Get the quickpaste window
  let window = app_handle
    .get_webview_window(LABEL)
    .ok_or_else(|| "Failed to get quickpaste window".to_string())?;

  #[cfg(target_os = "macos")]
  let skip_hide_on_close = QUICKPASTE_SKIP_HIDE
    .lock()
    .ok()
    .and_then(|skip_hide| skip_hide.clone());

  // Hide the window
  window
    .hide()
    .map_err(|e| format!("Failed to hide window: {}", e))?;

  // Return focus to the previous window
  #[cfg(target_os = "macos")]
  if let Err(focus_error) = return_focus_to_previous_window_on_main_thread(&app_handle).await {
    // Before the copy, which can take a while for a large image
    if let Some(skip_hide) = skip_hide_on_close {
      skip_hide.store(true, Ordering::SeqCst);
    }

    // Focus was not returned, so a simulated paste would land in the wrong
    // application. Still put the item on the clipboard so the user can paste it
    // manually, then tear the Quick Paste window down so it cannot be orphaned.
    let copy_result = clipboard_commands::copy_history_item(app_handle.clone(), history_id);
    if copy_result != "ok" {
      eprintln!(
        "Failed to copy history item after focus restoration error: {}",
        copy_result
      );
    }

    // The window closes as it does after a paste, so say that nothing was pasted
    app_handle
      .dialog()
      .message(Translations::get(if copy_result == "ok" {
        "quick_paste_copied_only"
      } else {
        "quick_paste_failed"
      }))
      .title("PasteBar")
      .show(|_| {});

    if let Err(close_error) = window.destroy() {
      eprintln!(
        "Failed to close Quick Paste window after focus restoration error: {}",
        close_error
      );
    }

    return Err(focus_error);
  }

  sleep(Duration::from_millis(200)).await;

  // Copy and paste the history item
  clipboard_commands::copy_paste_history_item(app_handle.clone(), history_id, 0);

  window
    .destroy()
    .map_err(|e| format!("Failed to close window: {}", e))?;

  Ok(())
}

#[tauri::command]
pub async fn open_quickpaste_window(app_handle: AppHandle, title: String) -> Result<(), String> {
  if let Some(window) = app_handle.get_webview_window(LABEL) {
    window.destroy().map_err(|e| e.to_string())?;
    return Ok(());
  }
  create_quickpaste_window(app_handle, title).await
}

/// From the tray menu, which never closes it.
pub fn spawn_open(app: &AppHandle) {
  let app = app.clone();
  tauri::async_runtime::spawn(async move {
    let result = match app.get_webview_window(LABEL) {
      Some(window) if !app_lock::is_locked(&app) => {
        app_windows::open_window(&window).map_err(|e| e.to_string())
      }
      _ => create_quickpaste_window(app, Translations::get("quick_paste_title")).await,
    };
    if let Err(e) = result {
      eprintln!("Failed to open Quick Paste: {}", e);
    }
  });
}

async fn create_quickpaste_window(
  app_handle: AppHandle,
  title: String,
) -> Result<(), String> {
  // Quick Paste has no lock screen. The main window asks for the passcode.
  if app_lock::is_locked(&app_handle) {
    return app_windows::open(app_handle, OpenWindows::MAIN).await;
  }

  let (min_width, min_height) = (310.0, 420.0);
  let (max_width, max_height) = (500.0, 800.0);

  let main_window = app_handle.get_webview_window("main").unwrap();

  let target = quickpaste_position::Target::find(&main_window)
    .map_err(|e| eprintln!("Failed to find the Quick Paste position: {}", e))
    .ok();

  // The size from the last time, but not the position: that could be on another monitor.
  // Set before the window exists, because resizing it later does not happen at once.
  let preferred_size = app_handle
    .saved_window_size(LABEL)
    .unwrap_or(LogicalSize::new(min_width, min_height));
  let (mut window_width, mut window_height) = (preferred_size.width, preferred_size.height);
  if let Some(target) = &target {
    (window_width, window_height) = target.limit_size((window_width, window_height));
  }
  window_width = window_width.clamp(min_width, max_width);
  window_height = window_height.clamp(min_height, max_height);

  let is_main_window_visible = main_window.is_visible().unwrap();

  if is_main_window_visible {
    #[cfg(target_os = "macos")]
    main_window.hide().map_err(|e| e.to_string())?;
  }

  let window_builder = WebviewWindowBuilder::new(
    &app_handle,
    LABEL,
    WebviewUrl::App("quickpaste-index".into()),
  )
  .use_https_scheme(true)
  .title(title)
  .always_on_top(true)
  .maximizable(false)
  .resizable(true)
  .max_inner_size(max_width, max_height)
  .min_inner_size(min_width, min_height)
  .minimizable(false)
  .inner_size(window_width, window_height)
  .visible(false);

  let quickpaste_window = window_builder.build().map_err(|e| e.to_string())?;

  if let Some(target) = target {
    if let Err(e) = target.move_window(&quickpaste_window) {
      eprintln!("Failed to move the Quick Paste window: {}", e);
    }
  }

  {
    let app_handle_clone = app_handle.clone();
    let window_clone = quickpaste_window.clone();
    let opened_size = LogicalSize::new(window_width, window_height);
    let is_resized = AtomicBool::new(false);

    #[cfg(target_os = "macos")]
    let skip_hide_on_close = SkipHideOnClose::default();
    #[cfg(target_os = "macos")]
    if let Ok(mut skip_hide) = QUICKPASTE_SKIP_HIDE.lock() {
      *skip_hide = Some(skip_hide_on_close.clone());
    }

    quickpaste_window.on_window_event(move |e| match e {
      WindowEvent::Resized(size) => {
        if let Ok(scale_factor) = window_clone.scale_factor() {
          let size = size.to_logical::<f64>(scale_factor);
          // It can have opened smaller to fit the monitor. Save only what the user changed.
          let choose = |size: f64, opened: f64, preferred: f64| {
            if (size - opened).abs() > 1. {
              size
            } else {
              preferred
            }
          };
          let new_size = LogicalSize::new(
            choose(size.width, opened_size.width, preferred_size.width),
            choose(size.height, opened_size.height, preferred_size.height),
          );
          if new_size != preferred_size {
            is_resized.store(true, Ordering::Relaxed);
          }
          app_handle_clone.set_saved_window_size(LABEL, new_size);
        }
      }
      WindowEvent::Destroyed => {
        if is_resized.load(Ordering::Relaxed) {
          if let Err(e) = app_handle_clone.save_window_state(StateFlags::empty()) {
            eprintln!("Failed to save the Quick Paste window size: {}", e);
          }
        }

        #[cfg(target_os = "macos")]
        {
          if !skip_hide_on_close.load(Ordering::SeqCst) {
            if let Err(e) = return_focus_to_previous_window(&app_handle_clone) {
              eprintln!("Failed to return focus to previous window: {}", e);
            }
          }
          if is_main_window_visible {
            let _ = app_handle_clone
              .get_webview_window("main")
              .unwrap()
              .show()
              .map_err(|e| e.to_string());
          }
        }

        app_handle_clone
          .emit("window-events", "quickpaste-window-closed")
          .unwrap_or_else(|e| eprintln!("Failed to emit window closed event: {}", e));
      }
      _ => {}
    });
  }

  quickpaste_window.show().map_err(|e| e.to_string())?;
  quickpaste_window.set_focus().map_err(|e| e.to_string())?;

  Ok(())
}

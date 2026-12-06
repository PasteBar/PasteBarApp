//! The Quick Paste window. Each one is opened once, and gone when it closes.
//!
//! The next one is already made in the background. It is hidden, and its page has only loaded its
//! program: it starts when the window opens. So it opens faster, and is as new as any other: it has
//! no history before, and nothing old to show. It also gets the letters typed right after the hotkey.

use std::sync::atomic::{AtomicBool, Ordering};
use std::sync::{Mutex, PoisonError};
use std::time::Duration;
use std::time::Instant;

use tauri::{
  AppHandle, Emitter, LogicalSize, Manager, WebviewUrl, WebviewWindow, WebviewWindowBuilder,
  WindowEvent,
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

const MIN_SIZE: (f64, f64) = (310.0, 420.0);
const MAX_SIZE: (f64, f64) = (500.0, 800.0);

/// How long the page of a prepared window can take to start, before another window is made
const START_TIMEOUT: Duration = Duration::from_millis(1000);

#[derive(Clone, Copy, Debug, PartialEq, Eq)]
enum Phase {
  Closed,
  /// Hidden, and waiting to be opened
  Prepared,
  Open,
}

static PHASE: Mutex<Phase> = Mutex::new(Phase::Closed);
static IS_PAGE_STARTED: AtomicBool = AtomicBool::new(false);

/// One change at a time. Two at once could both make the window.
static CHANGE: tokio::sync::Mutex<()> = tokio::sync::Mutex::const_new(());

fn phase() -> Phase {
  *PHASE.lock().unwrap_or_else(PoisonError::into_inner)
}

fn set_phase(phase: Phase) {
  *PHASE.lock().unwrap_or_else(PoisonError::into_inner) = phase;
}

/// Set while Quick Paste has hidden the main window (macOS). It counts as open then, and Quick
/// Paste shows it again when it closes, unless the user opened or hid it in the meantime.
static IS_MAIN_HIDDEN: AtomicBool = AtomicBool::new(false);
/// The same for the history window in its own window
static IS_HISTORY_HIDDEN: AtomicBool = AtomicBool::new(false);

/// The windows that Quick Paste hides while it is open (macOS), when they are open
const HIDDEN_WINDOWS: [&str; 2] = ["main", "history"];

fn hidden_flag(label: &str) -> Option<&'static AtomicBool> {
  match label {
    "main" => Some(&IS_MAIN_HIDDEN),
    "history" => Some(&IS_HISTORY_HIDDEN),
    _ => None,
  }
}

/// A prepared window that does not answer is closed and replaced by a new one. Its close must not
/// hide PasteBar or show the main window again (macOS): the new one opens at once.
#[cfg(target_os = "macos")]
static IS_REPLACED: AtomicBool = AtomicBool::new(false);

/// Where the windows of PasteBar were before Quick Paste opened (macOS)
#[cfg(target_os = "macos")]
static WINDOW_ORDER: Mutex<Option<crate::window_order::Saved>> = Mutex::new(None);

/// Quick Paste has hidden this window, and shows it again when it closes
pub fn is_hidden(label: &str) -> bool {
  hidden_flag(label).is_some_and(|flag| flag.load(Ordering::SeqCst))
}

/// The user opened or hid the window, so Quick Paste must not show it again
pub fn forget_hidden(label: &str) {
  if let Some(flag) = hidden_flag(label) {
    flag.store(false, Ordering::SeqCst);
  }
}

/// The windows that Quick Paste had hidden, and that are to come back now
fn take_hidden() -> Vec<&'static str> {
  HIDDEN_WINDOWS
    .into_iter()
    .filter(|label| hidden_flag(label).is_some_and(|flag| flag.swap(false, Ordering::SeqCst)))
    .collect()
}

fn show_hidden_windows(app: &AppHandle) {
  for label in take_hidden() {
    if let Some(window) = app.get_webview_window(label) {
      let _ = window
        .show()
        .map_err(|e| eprintln!("Failed to show the {} window: {}", label, e));
    }
  }
}

/// Not a prepared one, which shows nothing.
pub fn close(app: &AppHandle) {
  if phase() != Phase::Open {
    return;
  }
  if let Some(window) = app.get_webview_window(LABEL) {
    if let Err(e) = window.destroy() {
      eprintln!("Failed to close Quick Paste: {}", e);
    }
  }
}

/// The page of a prepared window asks this after it has loaded, in case the window was opened
/// before it listened.
#[tauri::command]
pub fn is_quickpaste_open() -> bool {
  phase() == Phase::Open
}

#[tauri::command]
pub fn quickpaste_page_started() {
  IS_PAGE_STARTED.store(true, Ordering::SeqCst);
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

/// Closes a Quick Paste window that is open on the screen, without hiding PasteBar as its close does after a
/// paste: for the accessibility dialog of the main window, which an open Quick Paste window would cover. A
/// prepared window that is not shown stays.
#[cfg(target_os = "macos")]
pub fn close_shown_without_hiding(app_handle: &AppHandle) {
  let Some(window) = app_handle.get_webview_window(LABEL) else {
    return;
  };
  if !window.is_visible().unwrap_or(false) {
    return;
  }
  if let Ok(skip_hide) = QUICKPASTE_SKIP_HIDE.lock() {
    if let Some(skip_hide) = skip_hide.as_ref() {
      skip_hide.store(true, Ordering::SeqCst);
    }
  }
  if let Err(e) = window.destroy() {
    eprintln!("Failed to close Quick Paste: {}", e);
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

  // Without the accessibility permission nothing would be pasted. The item is copied, so it can be pasted by
  // hand, and PasteBar stays in front with the dialog that asks for the permission.
  #[cfg(target_os = "macos")]
  if !macos_accessibility_client::accessibility::application_is_trusted() {
    // Closing it would hide PasteBar, as after a paste
    if let Some(skip_hide) = skip_hide_on_close.as_ref() {
      skip_hide.store(true, Ordering::SeqCst);
    }
    let copy_result = clipboard_commands::copy_history_item(app_handle.clone(), history_id);
    if copy_result != "ok" {
      eprintln!("Failed to copy history item: {}", copy_result);
    }
    window
      .destroy()
      .map_err(|e| format!("Failed to close window: {}", e))?;
    crate::commands::app_commands::can_press_keys(&app_handle);
    return Ok(());
  }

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
  let _change = CHANGE.lock().await;

  if phase() == Phase::Open {
    if let Some(window) = app_handle.get_webview_window(LABEL) {
      window.destroy().map_err(|e| e.to_string())?;
    }
    return Ok(());
  }
  open(app_handle, title).await
}

/// From the tray menu, which never closes it.
pub fn spawn_open(app: &AppHandle) {
  let app = app.clone();
  tauri::async_runtime::spawn(async move {
    let _change = CHANGE.lock().await;

    let open_window = app
      .get_webview_window(LABEL)
      .filter(|_| phase() == Phase::Open && !app_lock::is_locked(&app));
    let result = match open_window {
      Some(window) => app_windows::open_window(&window).map_err(|e| e.to_string()),
      None => open(app, Translations::get("quick_paste_title")).await,
    };
    if let Err(e) = result {
      eprintln!("Failed to open Quick Paste: {}", e);
    }
  });
}

async fn open(app_handle: AppHandle, title: String) -> Result<(), String> {
  let is_prepared = phase() == Phase::Prepared;
  show(&app_handle, &title, false).await?;

  if is_prepared && phase() == Phase::Open && !has_page_started().await {
    eprintln!("The prepared Quick Paste window does not answer");
    if let Some(window) = app_handle.get_webview_window(LABEL) {
      #[cfg(target_os = "macos")]
      IS_REPLACED.store(true, Ordering::SeqCst);
      window.destroy().map_err(|e| e.to_string())?;
      wait_until_gone(&app_handle).await;
      // The windows of PasteBar are still where the first one left them
      return show(&app_handle, &title, true).await;
    }
  }
  Ok(())
}

async fn has_page_started() -> bool {
  let started_at = Instant::now();
  while !IS_PAGE_STARTED.load(Ordering::SeqCst) {
    // The user can have closed it
    if phase() != Phase::Open {
      return true;
    }
    if started_at.elapsed() > START_TIMEOUT {
      return false;
    }
    sleep(Duration::from_millis(20)).await;
  }
  true
}

/// A destroyed window keeps its name for a moment.
async fn wait_until_gone(app: &AppHandle) {
  for _ in 0..50 {
    if app.get_webview_window(LABEL).is_none() {
      return;
    }
    sleep(Duration::from_millis(10)).await;
  }
}

fn build_window(
  app: &AppHandle,
  size: (f64, f64),
  is_prepared: bool,
) -> Result<WebviewWindow, String> {
  IS_PAGE_STARTED.store(false, Ordering::SeqCst);

  let window = WebviewWindowBuilder::new(app, LABEL, WebviewUrl::App("quickpaste-index".into()))
    .use_https_scheme(true)
    // Set when it opens
    .title("")
    .initialization_script(format!("window.isQuickPastePrepared = {}", is_prepared))
    // A prepared one must not take the focus from the app that the user works in
    .focused(!is_prepared)
    .always_on_top(true)
    .maximizable(false)
    .resizable(true)
    .max_inner_size(MAX_SIZE.0, MAX_SIZE.1)
    .min_inner_size(MIN_SIZE.0, MIN_SIZE.1)
    .minimizable(false)
    .inner_size(size.0, size.1)
    .visible(false)
    .build()
    .map_err(|e| e.to_string())?;

  window.on_window_event(|event| {
    if let WindowEvent::Destroyed = event {
      set_phase(Phase::Closed);
    }
  });
  Ok(window)
}

/// Makes the next window, so that it opens faster.
pub fn spawn_prepare(app: &AppHandle, delay: Duration) {
  let app = app.clone();
  tauri::async_runtime::spawn(async move {
    sleep(delay).await;
    let _change = CHANGE.lock().await;

    if phase() != Phase::Closed || app.get_webview_window(LABEL).is_some() {
      return;
    }
    match build_window(&app, MIN_SIZE, true) {
      Ok(_) => set_phase(Phase::Prepared),
      Err(e) => eprintln!("Failed to prepare Quick Paste: {}", e),
    }
  });
}

/// The prepared window, or a new one, with its title, and told that it opens
async fn open_window(
  app_handle: &AppHandle,
  title: &str,
  (width, height): (f64, f64),
) -> Result<WebviewWindow, String> {
  let prepared_window = app_handle
    .get_webview_window(LABEL)
    .filter(|_| phase() == Phase::Prepared);
  let quickpaste_window = match prepared_window {
    Some(window) => {
      window
        .set_size(LogicalSize::new(width, height))
        .map_err(|e| e.to_string())?;
      window
    }
    None => {
      wait_until_gone(app_handle).await;
      build_window(app_handle, (width, height), false)?
    }
  };
  set_phase(Phase::Open);
  quickpaste_window
    .set_title(title)
    .map_err(|e| e.to_string())?;

  // Before it is placed, because the page needs a moment to start
  app_handle
    .emit_to(LABEL, "quickpaste-opened", ())
    .map_err(|e| e.to_string())?;
  Ok(quickpaste_window)
}

/// `is_replacement`: for a prepared window that did not answer, so the order of the windows from
/// before is kept.
async fn show(app_handle: &AppHandle, title: &str, is_replacement: bool) -> Result<(), String> {
  // Quick Paste has no lock screen. The main window asks for the passcode.
  if app_lock::is_locked(app_handle) {
    return app_windows::open(app_handle.clone(), OpenWindows::MAIN).await;
  }

  let main_window = app_handle.get_webview_window("main").unwrap();

  let target = quickpaste_position::Target::find(&main_window)
    .map_err(|e| eprintln!("Failed to find the Quick Paste position: {}", e))
    .ok();

  // The size from the last time, but not the position: that could be on another monitor.
  // Set before the window exists, because resizing it later does not happen at once.
  let preferred_size = app_handle
    .saved_window_size(LABEL)
    .unwrap_or(LogicalSize::new(MIN_SIZE.0, MIN_SIZE.1));
  let (mut window_width, mut window_height) = (preferred_size.width, preferred_size.height);
  if let Some(target) = &target {
    (window_width, window_height) = target.limit_size((window_width, window_height));
  }
  window_width = window_width.clamp(MIN_SIZE.0, MAX_SIZE.0);
  window_height = window_height.clamp(MIN_SIZE.1, MAX_SIZE.1);

  #[cfg(not(target_os = "macos"))]
  let _ = is_replacement;

  // Before the windows are hidden. Empty when no window of PasteBar is open. Not again for a
  // window that replaces one that did not answer: the windows are already hidden then.
  #[cfg(target_os = "macos")]
  if !is_replacement {
    let order = crate::window_order::save(app_handle, LABEL).await;
    *WINDOW_ORDER.lock().unwrap_or_else(PoisonError::into_inner) = Some(order);
  }

  // The main window, and the history in its own window. Only those that are open: a closed one
  // stays closed, also after Quick Paste.
  #[cfg(target_os = "macos")]
  for label in HIDDEN_WINDOWS {
    let Some(window) = app_handle.get_webview_window(label) else {
      continue;
    };
    let Some(flag) = hidden_flag(label) else {
      continue;
    };
    if !window.is_visible().unwrap_or(false) {
      continue;
    }
    // The history window on another space stays there. Shown again, it would come to this one.
    let is_elsewhere = WINDOW_ORDER
      .lock()
      .unwrap_or_else(PoisonError::into_inner)
      .as_ref()
      .is_some_and(|order| order.is_elsewhere(label));
    if label == "history" && is_elsewhere {
      continue;
    }
    // First, so that a save in between counts it as open
    flag.store(true, Ordering::SeqCst);
    if let Err(e) = window.hide() {
      flag.store(false, Ordering::SeqCst);
      show_hidden_windows(app_handle);
      return Err(e.to_string());
    }
  }

  let quickpaste_window = match open_window(app_handle, title, (window_width, window_height)).await
  {
    Ok(window) => window,
    Err(e) => {
      // Nothing will show them again
      show_hidden_windows(app_handle);
      return Err(e);
    }
  };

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
        if !IS_REPLACED.swap(false, Ordering::SeqCst) {
          let saved = WINDOW_ORDER
            .lock()
            .unwrap_or_else(PoisonError::into_inner)
            .take()
            .unwrap_or_default();
          if skip_hide_on_close.load(Ordering::SeqCst) {
            // PasteBar is not hidden, so the windows can simply be shown
            show_hidden_windows(&app_handle_clone);
          } else {
            if let Err(e) = return_focus_to_previous_window(&app_handle_clone) {
              eprintln!("Failed to return focus to previous window: {}", e);
            }
            // Its windows back where they were, without taking the focus
            let app_handle = app_handle_clone.clone();
            tauri::async_runtime::spawn(async move {
              // Quick Paste opens again only after that. Else it would find PasteBar hidden, and
              // leave it hidden when it closes.
              let change = CHANGE.lock().await;
              crate::window_order::show_again(&app_handle, &saved).await;
              let app = app_handle.clone();
              let _ = app_handle.run_on_main_thread(move || {
                let _change = change;
                crate::window_order::restore(&app, &saved, &take_hidden());
              });
            });
          }
        }

        app_handle_clone
          .emit("window-events", "quickpaste-window-closed")
          .unwrap_or_else(|e| eprintln!("Failed to emit window closed event: {}", e));

        // Not at once, because the user is pasting now
        spawn_prepare(&app_handle_clone, Duration::from_secs(1));
      }
      _ => {}
    });
  }

  // It can have been locked in the meantime
  if app_lock::is_locked(app_handle) {
    // Closing it would hide the main window again
    #[cfg(target_os = "macos")]
    if let Ok(skip_hide) = QUICKPASTE_SKIP_HIDE.lock() {
      if let Some(skip_hide) = skip_hide.as_ref() {
        skip_hide.store(true, Ordering::SeqCst);
      }
    }
    quickpaste_window.destroy().map_err(|e| e.to_string())?;
    return app_windows::open(app_handle.clone(), OpenWindows::MAIN).await;
  }

  quickpaste_window.show().map_err(|e| e.to_string())?;
  quickpaste_window.set_focus().map_err(|e| e.to_string())?;

  Ok(())
}

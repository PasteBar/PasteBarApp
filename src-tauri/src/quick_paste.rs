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
#[cfg(any(target_os = "macos", target_os = "windows"))]
use tauri_plugin_dialog::DialogExt;
use tokio::time::sleep;
use window_state::{AppHandleExt, StateFlags};

use crate::app_windows::{self, OpenWindows};
use crate::commands::clipboard_commands;
use crate::services::translations::translations::Translations;
use crate::{app_lock, portable, quickpaste_position};

pub const LABEL: &str = "quickpaste";

const MIN_SIZE: (f64, f64) = (310.0, 420.0);
const MAX_SIZE: (f64, f64) = (500.0, 800.0);

/// What the window shows: the history (Quick Paste), or the clips of the boards (Quick Clip Paste). Both use
/// this window: it opens, is placed and gives the focus back the same way.
#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub enum Mode {
  History,
  Clips,
}

static MODE: Mutex<Mode> = Mutex::new(Mode::History);

fn mode() -> Mode {
  *MODE.lock().unwrap_or_else(PoisonError::into_inner)
}

fn set_mode(mode: Mode) {
  *MODE.lock().unwrap_or_else(PoisonError::into_inner) = mode;
}

impl Mode {
  /// The clips are in columns, side by side: wider
  fn sizes(self) -> ((f64, f64), (f64, f64)) {
    match self {
      Mode::History => (MIN_SIZE, MAX_SIZE),
      // 5 boards and 5 clips by default; the lists scroll inside the window
      Mode::Clips => ((560.0, 220.0), (1200.0, 520.0)),
    }
  }

  fn default_size(self) -> (f64, f64) {
    match self {
      Mode::History => MIN_SIZE,
      Mode::Clips => (780.0, 265.0),
    }
  }

  /// Each mode keeps its own size
  fn size_key(self) -> &'static str {
    match self {
      Mode::History => LABEL,
      Mode::Clips => "quickpaste-clips",
    }
  }

  fn title(self) -> String {
    match self {
      Mode::History => Translations::get("quick_paste_title"),
      Mode::Clips => Translations::get("quick_clip_paste_title"),
    }
  }
}

/// The page asks this when it starts, to show the history or the clips
#[tauri::command]
pub fn get_quickpaste_mode() -> &'static str {
  match mode() {
    Mode::History => "history",
    Mode::Clips => "clips",
  }
}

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

/// The windows that Quick Paste hides while it is open, when they are open: on macOS always, on Windows only
/// with the option `HIDES_WINDOWS`
const HIDDEN_WINDOWS: [&str; 2] = ["main", "history"];

/// Windows: Quick Paste and Quick Clip Paste hide the main and the history window while they are open, as on
/// macOS. Off by default.
#[cfg(not(target_os = "macos"))]
const HIDES_WINDOWS: &str = "isQuickPasteHidesWindows";

/// Windows: the window of PasteBar that had the focus when Quick Paste hid it, which gets it back
#[cfg(target_os = "windows")]
static FOCUSED_HIDDEN: Mutex<Option<&'static str>> = Mutex::new(None);

/// Windows: the window of another app that had the focus last while Quick Paste is open. With auto close off a
/// paste goes there, and Quick Paste stays open, without the focus.
#[cfg(target_os = "windows")]
static OTHER_APP: std::sync::atomic::AtomicIsize = std::sync::atomic::AtomicIsize::new(0);

/// Windows: the hook that tells when another window comes in front, while Quick Paste is open
#[cfg(target_os = "windows")]
static FOREGROUND_HOOK: std::sync::atomic::AtomicIsize = std::sync::atomic::AtomicIsize::new(0);

/// Windows: the open Quick Paste window, the one window of PasteBar that may come in front between pastes
#[cfg(target_os = "windows")]
static QUICK_PASTE_HWND: std::sync::atomic::AtomicIsize = std::sync::atomic::AtomicIsize::new(0);

/// Windows: a window of another app than PasteBar
#[cfg(target_os = "windows")]
fn is_other_app(hwnd: winapi::shared::windef::HWND) -> bool {
  if hwnd.is_null() {
    return false;
  }
  let mut process_id = 0;
  unsafe { winapi::um::winuser::GetWindowThreadProcessId(hwnd, &mut process_id) };
  process_id != 0 && process_id != unsafe { winapi::um::processthreadsapi::GetCurrentProcessId() }
}

#[cfg(target_os = "windows")]
unsafe extern "system" fn on_foreground(
  _hook: winapi::shared::windef::HWINEVENTHOOK,
  _event: u32,
  hwnd: winapi::shared::windef::HWND,
  id_object: i32,
  _id_child: i32,
  _thread: u32,
  _time: u32,
) {
  if id_object != winapi::um::winuser::OBJID_WINDOW || hwnd.is_null() {
    return;
  }
  if is_other_app(hwnd) {
    OTHER_APP.store(hwnd as isize, Ordering::SeqCst);
  } else if hwnd as isize != QUICK_PASTE_HWND.load(Ordering::SeqCst) {
    // Another window of PasteBar, such as the main window: a paste is not for the app before it
    OTHER_APP.store(0, Ordering::SeqCst);
  }
}

/// Windows: starts or ends remembering the app in front. On the main thread, whose message loop the hook needs.
#[cfg(target_os = "windows")]
fn watch_other_app(quick_paste: Option<isize>) {
  use winapi::um::winuser::{
    SetWinEventHook, UnhookWinEvent, EVENT_SYSTEM_FOREGROUND, WINEVENT_OUTOFCONTEXT,
  };
  let old = FOREGROUND_HOOK.swap(0, Ordering::SeqCst);
  if old != 0 {
    unsafe { UnhookWinEvent(old as winapi::shared::windef::HWINEVENTHOOK) };
  }
  if let Some(quick_paste) = quick_paste {
    QUICK_PASTE_HWND.store(quick_paste, Ordering::SeqCst);
    let hook = unsafe {
      SetWinEventHook(
        EVENT_SYSTEM_FOREGROUND,
        EVENT_SYSTEM_FOREGROUND,
        std::ptr::null_mut(),
        Some(on_foreground),
        0,
        0,
        WINEVENT_OUTOFCONTEXT,
      )
    };
    if hook.is_null() {
      // Not told of a change, the app before it could be a wrong target: a paste hides Quick Paste instead
      eprintln!("Failed to watch the app in front");
      OTHER_APP.store(0, Ordering::SeqCst);
    }
    FOREGROUND_HOOK.store(hook as isize, Ordering::SeqCst);
  } else {
    QUICK_PASTE_HWND.store(0, Ordering::SeqCst);
    OTHER_APP.store(0, Ordering::SeqCst);
  }
}

/// Windows, auto close off: pastes into the app that had the focus last, and Quick Paste stays open without the
/// focus, so the next paste goes there too. None when that app cannot be given the focus: then Quick Paste is
/// hidden for the paste, as with auto close on. Only copied when the focus was given but did not stay there.
#[cfg(target_os = "windows")]
async fn paste_staying_open(app_handle: &AppHandle, item: &QuickItem) -> Option<String> {
  use winapi::shared::windef::HWND;
  use winapi::um::winuser::{
    GetForegroundWindow, IsIconic, IsWindow, IsWindowVisible, SetForegroundWindow,
  };
  // A number, not a window handle, which could not be kept over the waits below
  let target = OTHER_APP.load(Ordering::SeqCst);
  let is_given = {
    let hwnd = target as HWND;
    let is_usable = unsafe {
      is_other_app(hwnd) && IsWindow(hwnd) != 0 && IsWindowVisible(hwnd) != 0 && IsIconic(hwnd) == 0
    };
    // Quick Paste has the focus now, so PasteBar may give it away
    is_usable && unsafe { SetForegroundWindow(hwnd) } != 0
  };
  if !is_given {
    return None;
  }
  // From here the focus was given away. When the app did not get it, or another one came in front meanwhile,
  // hiding Quick Paste would paste into that one: only copied, to paste by hand.
  let copied_only = || async {
    let result = item.copy(app_handle).await;
    if result == "ok" {
      clipboard_commands::copied_only(app_handle)
    } else {
      result
    }
  };
  let started = Instant::now();
  while unsafe { GetForegroundWindow() } as isize != target {
    if started.elapsed() > Duration::from_millis(500) {
      return Some(copied_only().await);
    }
    sleep(Duration::from_millis(10)).await;
  }
  // A moment for the app to take keys
  sleep(Duration::from_millis(50)).await;
  if unsafe { GetForegroundWindow() } as isize != target {
    return Some(copied_only().await);
  }
  Some(item.copy_paste(app_handle).await)
}

/// macOS, auto close off: back in front after the paste, without making PasteBar the active app, so the app that
/// got the paste keeps the focus for the next one
#[cfg(target_os = "macos")]
fn show_without_focus(app_handle: &AppHandle) -> Result<(), String> {
  use cocoa::base::id;
  let app = app_handle.clone();
  // AppKit only on the main thread, where the window can also not close in between
  app_handle
    .run_on_main_thread(move || {
      // Closed meanwhile: PasteBar stays hidden
      let Some(window) = app.get_webview_window(LABEL) else {
        return;
      };
      let Ok(ns_window) = window.ns_window() else {
        return;
      };
      unsafe {
        // The paste hid PasteBar, which gave the focus back to the app before it
        let ns_app: id = msg_send![class!(NSApplication), sharedApplication];
        let _: () = msg_send![ns_app, unhideWithoutActivation];
        let _: () = msg_send![ns_window as id, orderFrontRegardless];
      }
    })
    .map_err(|e| e.to_string())
}

fn hidden_flag(label: &str) -> Option<&'static AtomicBool> {
  match label {
    "main" => Some(&IS_MAIN_HIDDEN),
    "history" => Some(&IS_HISTORY_HIDDEN),
    _ => None,
  }
}

/// A prepared window that does not answer is closed and replaced by a new one, and Quick Clip Paste by Quick
/// Paste. Its close must not hide PasteBar (macOS) or show the windows that it hid again: the new one opens at
/// once.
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

#[cfg(target_os = "windows")]
const DWMWA_CLOAK: u32 = 13;

/// Windows: a window that is cloaked is shown, but not seen
#[cfg(target_os = "windows")]
fn set_cloaked(hwnd: winapi::shared::windef::HWND, is_cloaked: bool) -> bool {
  let value: i32 = is_cloaked.into();
  let result = unsafe {
    winapi::um::dwmapi::DwmSetWindowAttribute(
      hwnd,
      DWMWA_CLOAK,
      &value as *const i32 as *const _,
      std::mem::size_of::<i32>() as u32,
    )
  };
  result >= 0
}

/// Windows: seen again. For any window that is opened: a cloak that Quick Paste could not take away would keep it
/// unseen, while it counts as shown.
#[cfg(target_os = "windows")]
pub(crate) fn uncloak(window: &WebviewWindow) {
  if let Ok(hwnd) = window.hwnd() {
    set_cloaked(hwnd.0 as winapi::shared::windef::HWND, false);
  }
}

/// Windows: the windows that Quick Paste hid come back behind the app in front, which the paste went to. The
/// window library gives a window the focus when it shows it, so they are shown unseen (cloaked), the app in front
/// gets the focus back, and then they are seen, behind it: they do not flash in front. Not shown past the
/// library: it would then count a window as hidden, and ignore its next show. One that had the focus before
/// gets it back.
#[cfg(target_os = "windows")]
fn show_hidden_windows(app: &AppHandle) {
  let app_handle = app.clone();
  // There a show is done at once, so the focus can be given back after it
  let result = app.run_on_main_thread(move || {
    use winapi::shared::windef::HWND;
    use winapi::um::winuser::{GetForegroundWindow, SetForegroundWindow};

    let focused = FOCUSED_HIDDEN
      .lock()
      .unwrap_or_else(PoisonError::into_inner)
      .take();
    let foreground = unsafe { GetForegroundWindow() };
    let windows: Vec<_> = take_hidden()
      .into_iter()
      .filter_map(|label| app_handle.get_webview_window(label))
      .collect();
    if windows.is_empty() {
      return;
    }
    let focused = focused.and_then(|label| app_handle.get_webview_window(label));
    // The window in front keeps the focus: another app, or a window of PasteBar that was opened meanwhile
    let is_behind = focused.is_none() && !foreground.is_null();

    let mut cloaked = Vec::new();
    for window in &windows {
      if is_behind {
        if let Ok(hwnd) = window.hwnd() {
          let hwnd = hwnd.0 as HWND;
          if set_cloaked(hwnd, true) {
            cloaked.push(hwnd);
          }
        }
      }
      if let Err(e) = window.show() {
        eprintln!("Failed to show the {} window: {}", window.label(), e);
      }
    }
    if let Some(window) = focused {
      if let Err(e) = window.set_focus() {
        eprintln!("Failed to focus the window: {}", e);
      }
    } else if is_behind && unsafe { SetForegroundWindow(foreground) } != 0 {
      // The app of another thread can take a moment to come in front. Seen before, they would flash.
      let started = Instant::now();
      while unsafe { GetForegroundWindow() } != foreground
        && started.elapsed() < Duration::from_millis(150)
      {
        std::thread::sleep(Duration::from_millis(5));
      }
    }
    // Always, also when the app in front did not take the focus back: a cloaked window would stay unseen
    for hwnd in cloaked {
      if !set_cloaked(hwnd, false) && !set_cloaked(hwnd, false) {
        eprintln!("Failed to uncloak a window after Quick Paste");
      }
    }
  });
  if let Err(e) = result {
    eprintln!("Failed to show the windows again: {}", e);
  }
}

#[cfg(not(target_os = "windows"))]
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
pub(crate) async fn return_focus_to_previous_window_on_main_thread(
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

/// The answer of `paste_and_hide` when the item could only be copied
pub(crate) const COPIED_ONLY: &str = "copied_only";

/// The answer when a form stopped because another app came in front; its message was shown
pub(crate) const FORM_STOPPED: &str = "form_stopped";

/// Alt, Shift, Control or the Windows key still held would make Ctrl + V, and the Tab, Enter or Space of a
/// form, other shortcuts in the app: waits up to 3 seconds until they are released. False when one is still
/// held. On macOS the paste sets its own modifier keys.
pub(crate) async fn are_modifiers_released() -> bool {
  #[cfg(target_os = "windows")]
  {
    use inputbot::KeybdKey::{
      LAltKey, LControlKey, LShiftKey, LSuper, RAltKey, RControlKey, RShiftKey, RSuper,
    };
    let is_held = || {
      [LAltKey, RAltKey, LShiftKey, RShiftKey, LSuper, RSuper, LControlKey, RControlKey]
        .iter()
        .any(|key| key.is_pressed())
    };
    for _ in 0..150 {
      if !is_held() {
        return true;
      }
      sleep(Duration::from_millis(20)).await;
    }
    !is_held()
  }
  #[cfg(not(target_os = "windows"))]
  true
}

/// A paste from the main or the history window when "isPasteHidesPasteBar" is on: as Quick Paste does,
/// PasteBar is hidden first, so that the clip or history item is pasted into the app that was in front of it.
/// The windows stay hidden. Answers as the paste does, or `NO_ACCESSIBILITY` when only copied.
#[tauri::command]
pub async fn paste_and_hide(
  app_handle: AppHandle,
  item_id: Option<String>,
  history_id: Option<String>,
  // A text that is not an item, such as a form field or a transformed history item
  text: Option<String>,
  is_copy_only: Option<bool>,
) -> Result<String, String> {
  // When the paste cannot go to the app that was in front. Not a form: its copy fills the fields with key
  // presses, which would go to the window in front, and it has no value to copy.
  let copy_only = |app_handle: AppHandle| {
    let item_id = item_id.clone();
    let history_id = history_id.clone();
    let text = text.clone();
    async move {
      // Locked meanwhile: nothing is run or copied, also when the paste cannot be made
      if app_lock::is_locked(&app_handle) {
        return clipboard_commands::LOCKED.to_string();
      }
      match (item_id, history_id, text) {
        (Some(item_id), _, _) => clipboard_commands::copy_clip_item_not_form(app_handle, item_id, None).await,
        (None, Some(history_id), _) => clipboard_commands::copy_history_item(app_handle, history_id),
        (None, None, Some(text)) => clipboard_commands::copy_text(app_handle, text),
        (None, None, None) => "Nothing to paste".to_string(),
      }
    }
  };

  // Without the accessibility permission nothing would be pasted. The item is copied, so it can be pasted by
  // hand, and PasteBar stays in front with the dialog that asks for the permission.
  #[cfg(target_os = "macos")]
  if !macos_accessibility_client::accessibility::application_is_trusted()
    && !item_id
      .as_deref()
      .is_some_and(clipboard_commands::is_form_without_keys)
  {
    let copy_result = copy_only(app_handle.clone()).await;
    if copy_result == clipboard_commands::LOCKED {
      return Ok(copy_result);
    }
    if copy_result != "ok" {
      eprintln!("Failed to copy before asking for the permission: {}", copy_result);
    }
    crate::commands::app_commands::can_press_keys(&app_handle);
    return Ok(crate::commands::app_commands::NO_ACCESSIBILITY.to_string());
  }

  // On macOS hiding the app hides its windows, and they come back with it
  #[cfg(not(target_os = "macos"))]
  app_windows::hide_shown(&app_handle).await?;

  #[cfg(target_os = "macos")]
  if let Err(focus_error) = return_focus_to_previous_window_on_main_thread(&app_handle).await {
    // A paste now would go to PasteBar itself: copy only, and say so
    let copy_result = copy_only(app_handle.clone()).await;
    if copy_result == clipboard_commands::LOCKED {
      return Ok(copy_result);
    }
    app_handle
      .dialog()
      .message(Translations::get(if copy_result == "ok" {
        "quick_paste_copied_only"
      } else {
        "quick_paste_failed"
      }))
      .title("PasteBar")
      .show(|_| {});
    return Err(focus_error);
  }

  sleep(Duration::from_millis(200)).await;
  // Locked meanwhile: nothing is run or copied
  if app_lock::is_locked(&app_handle) {
    return Ok(clipboard_commands::LOCKED.to_string());
  }

  // The app that has the focus now, after PasteBar was hidden: the paste is for it
  #[cfg(target_os = "windows")]
  let foreground = || unsafe { winapi::um::winuser::GetForegroundWindow() } as isize;
  #[cfg(target_os = "windows")]
  let target = foreground();
  // The same on macOS, where it is the app
  let destination = clipboard_commands::foreground_target();

  // Alt + click starts this paste: it waits until Alt is released
  #[cfg(target_os = "windows")]
  {
    let is_released = are_modifiers_released().await;
    // Locked during the wait: nothing is run or copied
    if app_lock::is_locked(&app_handle) {
      return Ok(clipboard_commands::LOCKED.to_string());
    }
    // The keys would not paste into the app that was in front: a key is still held, a PasteBar window such
    // as Quick Paste has the focus, or another app came in front during the wait. The item is copied, to
    // paste by hand. Windows, not is_focused(): the focus can be in the web page, a window of its own.
    let is_pastebar = |hwnd: isize| {
      app_handle
        .webview_windows()
        .values()
        .any(|window| window.hwnd().is_ok_and(|own| own.0 as isize == hwnd))
    };
    if !is_released || target == 0 || is_pastebar(target) || foreground() != target {
      // A form that only opens its link does that, it needs no window; one that presses keys stops with its
      // own message. Decided on the clip that is run, which runs once: a command or a request is not repeated.
      let copy_result = match &item_id {
        Some(item_id) => {
          let (result, was_form) =
            clipboard_commands::copy_clip_item_without_keys(app_handle.clone(), item_id.clone(), None).await;
          if was_form {
            return Ok(result);
          }
          result
        }
        None => copy_only(app_handle.clone()).await,
      };
      app_handle
        .dialog()
        .message(Translations::get(if copy_result == "ok" {
          "paste_copied_only_ctrl_v"
        } else {
          "quick_paste_failed"
        }))
        .title("PasteBar")
        .show(|_| {});
      return Ok(if copy_result == "ok" { COPIED_ONLY.to_string() } else { copy_result });
    }
  }

  // The app in front cannot be read (on Windows that was checked above): not pasted, and a form that presses
  // keys not run, also when only its paste after it is left out (isCopyOnly). A form that only opens a link runs.
  if destination.is_none() {
    if let Some(item_id) = &item_id {
      // Decided on the clip that is run: an edit meanwhile cannot make it a form that presses keys
      let (result, was_form) =
        clipboard_commands::copy_clip_item_without_keys(app_handle.clone(), item_id.clone(), None).await;
      return Ok(if result == "ok" && !was_form && !is_copy_only.unwrap_or(false) {
        clipboard_commands::copied_only(&app_handle)
      } else {
        result
      });
    }
  }
  if destination.is_none() && !is_copy_only.unwrap_or(false) {
    let copy_result = copy_only(app_handle.clone()).await;
    return Ok(if copy_result == "ok" { clipboard_commands::copied_only(&app_handle) } else { copy_result });
  }

  Ok(match (item_id, history_id, text) {
    (Some(item_id), _, _) => {
      // Copied first. A web request or a page to scrape can take seconds, and another app can come in front
      // meanwhile: then the result stays on the clipboard, to paste by hand.
      // A form filled its fields with key presses, and has nothing more to paste: known from the clip that ran
      let (result, ran) =
        clipboard_commands::copy_clip_item_for(app_handle.clone(), item_id.clone(), destination, None)
          .await;
      if result != "ok" || is_copy_only.unwrap_or(false) || ran.is_form {
        return Ok(result);
      }
      // A key pressed while a command or a request ran, or another app came in front meanwhile: the result
      // stays on the clipboard, to paste by hand. Checked again right before the keys of the paste.
      if !are_modifiers_released().await || clipboard_commands::is_target_gone(destination) {
        return Ok(clipboard_commands::copied_only(&app_handle));
      }
      // With the keys of the clip that ran
      clipboard_commands::paste_copied_clip_item(
        &app_handle,
        &item_id,
        0,
        destination,
        Some(&ran.item_options),
      )
      .await
    }
    // An image takes a moment to copy: the app in front is checked again after it
    (None, Some(history_id), _) => {
      let result = clipboard_commands::copy_history_item(app_handle.clone(), history_id);
      clipboard_commands::paste_copied(&app_handle, result, destination)
    }
    (None, None, Some(text)) => {
      let result = clipboard_commands::copy_text(app_handle.clone(), text);
      clipboard_commands::paste_copied(&app_handle, result, destination)
    }
    (None, None, None) => "Nothing to paste".to_string(),
  })
}

/// A history item or a clip, from Quick Paste or Quick Clip Paste
enum QuickItem {
  History(String),
  /// The clip, and its fields as the page showed it when it was chosen
  Clip(String, Option<serde_json::Value>),
}

impl QuickItem {
  /// On macOS, where PasteBar may not be allowed to press keys; on Windows, when the app to paste into did not
  /// get the focus
  #[cfg(any(target_os = "macos", target_os = "windows"))]
  async fn copy(&self, app_handle: &AppHandle) -> String {
    // Locked meanwhile: nothing is run or copied, also when the paste cannot be made
    if app_lock::is_locked(app_handle) {
      return clipboard_commands::LOCKED.to_string();
    }
    match self {
      QuickItem::History(history_id) => {
        clipboard_commands::copy_history_item(app_handle.clone(), history_id.clone())
      }
      // A form fills its fields with key presses, which would go to the window in front
      // Not run when it was changed since it was chosen
      QuickItem::Clip(item_id, shown) => {
        clipboard_commands::copy_clip_item_not_form(app_handle.clone(), item_id.clone(), shown.as_ref())
          .await
      }
    }
  }

  async fn copy_paste(&self, app_handle: &AppHandle) -> String {
    match self {
      QuickItem::History(history_id) => {
        // Locked during the wait before it: nothing is copied
        if app_lock::is_locked(app_handle) {
          return clipboard_commands::LOCKED.to_string();
        }
        // The app in front now, after Quick Paste was hidden: the paste is for it. An image takes a moment to copy.
        let target = clipboard_commands::foreground_target();
        let result = clipboard_commands::copy_history_item(app_handle.clone(), history_id.clone());
        // A PasteBar window came in front (the main window, when it opened Quick Paste): only copied. So
        // also when no window in front can be read on Windows. On macOS that pastes as Quick Paste did before.
        if result == "ok"
          && (clipboard_commands::is_pastebar_target(app_handle, target)
            || (cfg!(target_os = "windows") && target.is_none()))
        {
          return clipboard_commands::copied_only(app_handle);
        }
        clipboard_commands::paste_copied(app_handle, result, target)
      }
      QuickItem::Clip(item_id, shown) => {
        // The app in front now, after Quick Paste was hidden: the paste is for it. Read before the wait
        // below: another app that comes in front during it is not taken for this one.
        let target = clipboard_commands::foreground_target();
        // A modifier key of the hotkey still held would make the paste and the key presses of a form
        // other shortcuts
        let is_released =
          are_modifiers_released().await && !clipboard_commands::is_target_gone(target);
        // Locked during the wait: not run
        if app_lock::is_locked(app_handle) {
          return clipboard_commands::LOCKED.to_string();
        }
        // A PasteBar window came in front (the main window, when it opened Quick Clip Paste), the app in
        // front cannot be read, or a key is still held: no key is pressed, and a clip is only copied
        if !is_released
          || target.is_none()
          || clipboard_commands::is_pastebar_target(app_handle, target)
        {
          // A form that only opens its link does that: decided on the clip that is run, which must be as it
          // was shown
          let (result, was_form) = clipboard_commands::copy_clip_item_without_keys(
            app_handle.clone(),
            item_id.clone(),
            shown.as_ref(),
          )
          .await;
          return if result == "ok" && !was_form {
            clipboard_commands::copied_only(app_handle)
          } else {
            result
          };
        }
        // Copied first: a command, a web request or a page to scrape can take seconds. A form fills its
        // fields with key presses here, and has nothing more to paste.
        let (result, ran) =
          clipboard_commands::copy_clip_item_for(app_handle.clone(), item_id.clone(), target, shown.as_ref())
            .await;
        if result != "ok" || ran.is_form {
          return result;
        }
        // A key pressed while a command or a request ran, or another app came in front meanwhile: the result
        // stays on the clipboard, to paste by hand. Checked again right before the keys of the paste.
        if !are_modifiers_released().await || clipboard_commands::is_target_gone(target) {
          return clipboard_commands::copied_only(app_handle);
        }
        // With the keys of the clip that ran, which was the one shown
        clipboard_commands::paste_copied_clip_item(app_handle, item_id, 0, target, Some(&ran.item_options))
          .await
      }
    }
  }
}

/// Copies a clip for Quick Clip Paste with "Copy only" on. A form is not run, its keys would go to the window
/// in front: decided on the clip as it is saved now, also when it became a form in another window meanwhile.
#[tauri::command(async)]
pub async fn quickclip_copy_only(
  app_handle: AppHandle,
  item_id: String,
  shown: Option<serde_json::Value>,
) -> String {
  // Locked since it was chosen: not run, and nothing copied
  if crate::app_lock::is_locked(&app_handle) {
    return clipboard_commands::LOCKED.to_string();
  }
  // Not run when it was changed in another window since it was chosen
  let result =
    clipboard_commands::copy_clip_item_not_form(app_handle.clone(), item_id, shown.as_ref()).await;
  // The window stays open when it does not close itself: without this, a failure would look as if it was
  // copied, and the next paste by hand would paste what was copied before. A lock is no failure.
  if result != "ok" && result != clipboard_commands::LOCKED {
    let mut dialog = app_handle
      .dialog()
      .message(Translations::get("quick_paste_failed"))
      .title("PasteBar");
    if let Some(window) = app_handle.get_webview_window(LABEL) {
      dialog = dialog.parent(&window);
    }
    dialog.show(|_| {});
  }
  result
}

#[tauri::command]
pub async fn quickpaste_hide_paste_close(
  app_handle: AppHandle,
  history_id: Option<String>,
  item_id: Option<String>,
  // The fields of the clip as the page showed it: run only when it is saved so still
  shown: Option<serde_json::Value>,
  // "Auto-close window after action" is off: it comes back after the paste, for the next one
  keep_open: Option<bool>,
  // The result of the paste, when known: "ok", COPIED_ONLY... The window that stays open shows it on the item.
) -> Result<String, String> {
  let item = match (history_id, item_id) {
    (Some(history_id), _) => QuickItem::History(history_id),
    (None, Some(item_id)) => QuickItem::Clip(item_id, shown),
    (None, None) => return Err("Nothing to paste".to_string()),
  };

  // Get the quickpaste window
  let window = app_handle
    .get_webview_window(LABEL)
    .ok_or_else(|| "Failed to get quickpaste window".to_string())?;

  // Windows, auto close off: not hidden, so it does not flash, and the app keeps the focus for the next paste
  #[cfg(target_os = "windows")]
  if keep_open == Some(true) {
    if let Some(result) = paste_staying_open(&app_handle, &item).await {
      if result == "ok" {
        *FOCUSED_HIDDEN.lock().unwrap_or_else(PoisonError::into_inner) = None;
      }
      if result != "ok"
        && result != COPIED_ONLY
        && result != FORM_STOPPED
        && result != clipboard_commands::LOCKED
      {
        eprintln!("Failed to paste from Quick Paste: {}", result);
        app_handle
          .dialog()
          .message(Translations::get("quick_paste_failed"))
          .title("PasteBar")
          .show(|_| {});
      }
      // Locked meanwhile: it closes, the main window asks for the passcode
      if result == clipboard_commands::LOCKED || app_lock::is_locked(&app_handle) {
        let _ = window.destroy();
      }
      return Ok(result);
    }
  }

  #[cfg(target_os = "macos")]
  let skip_hide_on_close = QUICKPASTE_SKIP_HIDE
    .lock()
    .ok()
    .and_then(|skip_hide| skip_hide.clone());

  // Without the accessibility permission nothing would be pasted. The item is copied, so it can be pasted by
  // hand, and PasteBar stays in front with the dialog that asks for the permission.
  #[cfg(target_os = "macos")]
  if !macos_accessibility_client::accessibility::application_is_trusted()
    && !matches!(&item, QuickItem::Clip(item_id, _) if clipboard_commands::is_form_without_keys(item_id))
  {
    // Closing it would hide PasteBar, as after a paste
    if let Some(skip_hide) = skip_hide_on_close.as_ref() {
      skip_hide.store(true, Ordering::SeqCst);
    }
    let copy_result = item.copy(&app_handle).await;
    if copy_result != "ok" {
      eprintln!("Failed to copy history item: {}", copy_result);
    }
    window
      .destroy()
      .map_err(|e| format!("Failed to close window: {}", e))?;
    // Locked: no permission asked for
    if copy_result == clipboard_commands::LOCKED {
      return Ok(copy_result);
    }
    crate::commands::app_commands::can_press_keys(&app_handle);
    // Not pasted
    return Ok(if copy_result == "ok" { COPIED_ONLY.to_string() } else { copy_result });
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
    let copy_result = item.copy(&app_handle).await;
    if copy_result != "ok" {
      eprintln!(
        "Failed to copy history item after focus restoration error: {}",
        copy_result
      );
    }

    // The window closes as it does after a paste, so say that nothing was pasted. Locked: nothing to say.
    if copy_result != clipboard_commands::LOCKED {
      app_handle
        .dialog()
        .message(Translations::get(if copy_result == "ok" {
          "quick_paste_copied_only"
        } else {
          "quick_paste_failed"
        }))
        .title("PasteBar")
        .show(|_| {});
    }

    if let Err(close_error) = window.destroy() {
      eprintln!(
        "Failed to close Quick Paste window after focus restoration error: {}",
        close_error
      );
    }

    return Err(focus_error);
  }

  sleep(Duration::from_millis(200)).await;

  // Copy and paste the history item or the clip
  let result = item.copy_paste(&app_handle).await;
  // Pasted into another app, which keeps the focus: the window of PasteBar that had it does not take it back
  #[cfg(target_os = "windows")]
  if result == "ok" {
    *FOCUSED_HIDDEN.lock().unwrap_or_else(PoisonError::into_inner) = None;
  }
  // Copied only was said already. Otherwise the window would close as if it had pasted.
  // Locked meanwhile: the lock screen shows it
  if result != "ok"
    && result != COPIED_ONLY
    && result != FORM_STOPPED
    && result != clipboard_commands::LOCKED
  {
    eprintln!("Failed to paste from Quick Paste: {}", result);
    app_handle
      .dialog()
      .message(Translations::get("quick_paste_failed"))
      .title("PasteBar")
      .show(|_| {});
  }

  // Back for the next paste, where it was and with the same item selected: it was only hidden. Not when it was
  // closed or PasteBar locked meanwhile.
  if keep_open == Some(true)
    && phase() == Phase::Open
    && result != clipboard_commands::LOCKED
    && !app_lock::is_locked(&app_handle)
    && app_handle.get_webview_window(LABEL).is_some()
  {
    #[cfg(target_os = "macos")]
    return show_without_focus(&app_handle)
      .map(|_| result)
      .map_err(|e| format!("Failed to show Quick Paste again: {}", e));
    // Windows, when the app could not be given the focus: Quick Paste takes it, for the keyboard
    #[cfg(not(target_os = "macos"))]
    {
      window
        .show()
        .and_then(|_| window.set_focus())
        .map_err(|e| format!("Failed to show Quick Paste again: {}", e))?;
      return Ok(result);
    }
  }

  window
    .destroy()
    .map_err(|e| format!("Failed to close window: {}", e))?;

  Ok(result)
}

#[tauri::command]
pub async fn open_quickpaste_window(app_handle: AppHandle, title: String) -> Result<(), String> {
  toggle(app_handle, Mode::History, Some(title)).await
}

/// Quick Clip Paste: the clips of the boards in the Quick Paste window. From its hotkey and the View menu.
#[tauri::command]
pub async fn open_quickclip_window(app_handle: AppHandle) -> Result<(), String> {
  toggle(app_handle, Mode::Clips, None).await
}

/// The hotkey closes the window when it is open, also in the other mode
async fn toggle(app_handle: AppHandle, mode: Mode, title: Option<String>) -> Result<(), String> {
  let _change = CHANGE.lock().await;

  if phase() == Phase::Open {
    if let Some(window) = app_handle.get_webview_window(LABEL) {
      // Auto close off: open without the focus after a paste. The hotkey gives it the focus, for the keyboard;
      // pressed again, it closes it.
      if !app_handle
        .state::<crate::services::settings_service::AppSettings>()
        .get_bool("isQuickPasteAutoClose", true)
        && !app_windows::has_focus(&app_handle, LABEL)
        && window.is_visible().unwrap_or(false)
      {
        return window.set_focus().map_err(|e| e.to_string());
      }
      window.destroy().map_err(|e| e.to_string())?;
    }
    return Ok(());
  }
  set_mode(mode);
  let title = title.unwrap_or_else(|| mode.title());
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
      Some(window) if mode() == Mode::History => {
        app_windows::open_window(&window).map_err(|e| e.to_string())
      }
      // Quick Clip Paste is open: replaced by Quick Paste, in the same place
      Some(window) => {
        IS_REPLACED.store(true, Ordering::SeqCst);
        match window.destroy() {
          Ok(()) => {
            wait_until_gone(&app).await;
            set_mode(Mode::History);
            show(&app, &Translations::get("quick_paste_title"), true).await
          }
          Err(e) => Err(e.to_string()),
        }
      }
      None => {
        set_mode(Mode::History);
        open(app, Translations::get("quick_paste_title")).await
      }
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

/// `min_size`: the minimum of the mode, or less where the work area is smaller.
fn build_window(
  app: &AppHandle,
  size: (f64, f64),
  min_size: (f64, f64),
  is_prepared: bool,
) -> Result<WebviewWindow, String> {
  IS_PAGE_STARTED.store(false, Ordering::SeqCst);

  let window_builder = WebviewWindowBuilder::new(app, LABEL, WebviewUrl::App("quickpaste-index".into()))
    .use_https_scheme(true)
    // Set when it opens
    .title("")
    // The mode of a window opened at once: its page starts with it. A prepared one gets it when it opens, the
    // mode now would be the one of a hotkey pressed before.
    .initialization_script(if is_prepared {
      "window.isQuickPastePrepared = true".to_string()
    } else {
      format!(
        "window.isQuickPastePrepared = false; window.quickPasteMode = {:?}",
        get_quickpaste_mode()
      )
    })
    // A prepared one must not take the focus from the app that the user works in
    .focused(!is_prepared)
    .always_on_top(true)
    // macOS: a click on it while another app has the focus, after a paste with auto close off, already selects
    .accept_first_mouse(true)
    .maximizable(false)
    .resizable(true)
    // A prepared window gets the sizes of its mode when it opens
    .max_inner_size(mode().sizes().1 .0, mode().sizes().1 .1)
    .min_inner_size(min_size.0, min_size.1)
    .minimizable(false)
    .inner_size(size.0, size.1)
    .visible(false);

  let window = portable::with_webview_dir(window_builder)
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
    match build_window(&app, MIN_SIZE, mode().sizes().0, true) {
      Ok(_) => set_phase(Phase::Prepared),
      Err(e) => eprintln!("Failed to prepare Quick Paste: {}", e),
    }
  });
}

/// The prepared window, or a new one, with its title, and told that it opens
/// `min_size`: the minimum of the mode, or less where the work area is smaller. Set before the size, which
/// it would limit.
async fn open_window(
  app_handle: &AppHandle,
  title: &str,
  (width, height): (f64, f64),
  min_size: (f64, f64),
) -> Result<WebviewWindow, String> {
  let prepared_window = app_handle
    .get_webview_window(LABEL)
    .filter(|_| phase() == Phase::Prepared);
  let quickpaste_window = match prepared_window {
    Some(window) => {
      let (_, max_size) = mode().sizes();
      window
        .set_min_size(Some(LogicalSize::new(min_size.0, min_size.1)))
        .map_err(|e| e.to_string())?;
      window
        .set_max_size(Some(LogicalSize::new(max_size.0, max_size.1)))
        .map_err(|e| e.to_string())?;
      window
        .set_size(LogicalSize::new(width, height))
        .map_err(|e| e.to_string())?;
      window
    }
    None => {
      wait_until_gone(app_handle).await;
      build_window(app_handle, (width, height), min_size, false)?
    }
  };
  set_phase(Phase::Open);
  quickpaste_window
    .set_title(title)
    .map_err(|e| e.to_string())?;

  // Before it is placed, because the page needs a moment to start
  app_handle
    // With its mode: the page starts with it, and a key pressed at once is not lost while it would read it
    .emit_to(LABEL, "quickpaste-opened", get_quickpaste_mode())
    .map_err(|e| e.to_string())?;
  Ok(quickpaste_window)
}

/// `is_replacement`: for a prepared window that did not answer, so the order of the windows from
/// before is kept.
async fn show(app_handle: &AppHandle, title: &str, is_replacement: bool) -> Result<(), String> {
  // Quick Paste has no lock screen. The main window asks for the passcode. Windows that a Quick Paste window it
  // replaces had hidden come back.
  if app_lock::is_locked(app_handle) {
    show_hidden_windows(app_handle);
    return app_windows::open(app_handle.clone(), OpenWindows::MAIN).await;
  }

  let main_window = app_handle.get_webview_window("main").unwrap();

  // The app in front before it opens, where a paste goes while it stays open; then the one that comes in front
  #[cfg(target_os = "windows")]
  {
    let foreground = unsafe { winapi::um::winuser::GetForegroundWindow() };
    if is_other_app(foreground) {
      OTHER_APP.store(foreground as isize, Ordering::SeqCst);
    } else if !is_replacement {
      OTHER_APP.store(0, Ordering::SeqCst);
    }
  }

  let target = quickpaste_position::Target::find(&main_window)
    .map_err(|e| eprintln!("Failed to find the Quick Paste position: {}", e))
    .ok();

  // The size from the last time, but not the position: that could be on another monitor.
  // Set before the window exists, because resizing it later does not happen at once.
  let mode = mode();
  let (min_size, max_size) = mode.sizes();
  let size_key = mode.size_key();
  let preferred_size = app_handle
    .saved_window_size(size_key)
    .unwrap_or(LogicalSize::new(mode.default_size().0, mode.default_size().1));
  let (mut window_width, mut window_height) = (preferred_size.width, preferred_size.height);
  // A work area smaller than the minimum size, such as a narrow monitor with a large scale: the window fits it
  let (mut min_width, mut min_height) = min_size;
  if let Some(target) = &target {
    (window_width, window_height) = target.limit_size((window_width, window_height));
    let (area_width, area_height) = target.limit_size((f64::MAX, f64::MAX));
    min_width = min_width.min(area_width.max(1.0));
    min_height = min_height.min(area_height.max(1.0));
  }
  window_width = window_width.clamp(min_width, max_size.0.max(min_width));
  window_height = window_height.clamp(min_height, max_size.1.max(min_height));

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
  // stays closed, also after Quick Paste. On Windows only with the option.
  #[cfg(target_os = "macos")]
  let is_hiding = true;
  #[cfg(not(target_os = "macos"))]
  let is_hiding = app_handle
    .state::<crate::services::settings_service::AppSettings>()
    .get_bool(HIDES_WINDOWS, false);
  // Before any is hidden: hiding the one with the focus can give it to the other
  #[cfg(target_os = "windows")]
  let focused_label = HIDDEN_WINDOWS
    .into_iter()
    .find(|label| is_hiding && app_windows::has_focus(app_handle, label));
  for label in HIDDEN_WINDOWS.into_iter().filter(|_| is_hiding) {
    let Some(window) = app_handle.get_webview_window(label) else {
      continue;
    };
    let Some(flag) = hidden_flag(label) else {
      continue;
    };
    if !window.is_visible().unwrap_or(false) {
      continue;
    }
    // Minimized, it stays so. Shown again, it would come up.
    #[cfg(not(target_os = "macos"))]
    if window.is_minimized().unwrap_or(false) {
      continue;
    }
    // The history window on another space stays there. Shown again, it would come to this one.
    #[cfg(target_os = "macos")]
    {
      let is_elsewhere = WINDOW_ORDER
        .lock()
        .unwrap_or_else(PoisonError::into_inner)
        .as_ref()
        .is_some_and(|order| order.is_elsewhere(label));
      if label == "history" && is_elsewhere {
        continue;
      }
    }
    #[cfg(target_os = "windows")]
    if focused_label == Some(label) {
      *FOCUSED_HIDDEN.lock().unwrap_or_else(PoisonError::into_inner) = Some(label);
    }
    // First, so that a save in between counts it as open
    flag.store(true, Ordering::SeqCst);
    if let Err(e) = window.hide() {
      flag.store(false, Ordering::SeqCst);
      show_hidden_windows(app_handle);
      return Err(e.to_string());
    }
  }

  let quickpaste_window = match open_window(
    app_handle,
    title,
    (window_width, window_height),
    (min_width, min_height),
  )
  .await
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
          app_handle_clone.set_saved_window_size(size_key, new_size);
        }
      }
      WindowEvent::Destroyed => {
        if is_resized.load(Ordering::Relaxed) {
          if let Err(e) = app_handle_clone.save_window_state(StateFlags::empty()) {
            eprintln!("Failed to save the Quick Paste window size: {}", e);
          }
        }

        // The windows that it hid come back, behind the app that it pasted into
        #[cfg(not(target_os = "macos"))]
        if !IS_REPLACED.swap(false, Ordering::SeqCst) {
          #[cfg(target_os = "windows")]
          watch_other_app(None);
          show_hidden_windows(&app_handle_clone);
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

  // Only now, when its close ends it
  #[cfg(target_os = "windows")]
  match quickpaste_window.hwnd() {
    Ok(hwnd) => {
      let hwnd = hwnd.0 as isize;
      if let Err(e) = app_handle.run_on_main_thread(move || watch_other_app(Some(hwnd))) {
        eprintln!("Failed to watch the app in front: {}", e);
        OTHER_APP.store(0, Ordering::SeqCst);
      }
    }
    Err(_) => OTHER_APP.store(0, Ordering::SeqCst),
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
    // The lock can have closed it already, before its close showed the windows again
    if let Err(e) = quickpaste_window.destroy() {
      eprintln!("Failed to close Quick Paste: {}", e);
    }
    show_hidden_windows(app_handle);
    return app_windows::open(app_handle.clone(), OpenWindows::MAIN).await;
  }

  quickpaste_window.show().map_err(|e| e.to_string())?;
  quickpaste_window.set_focus().map_err(|e| e.to_string())?;

  Ok(())
}

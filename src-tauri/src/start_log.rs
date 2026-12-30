//! Writes down why PasteBar could not start or ended, and says so when that happens at the start.
//! Without it, there is nothing to see: no window, no message and no console.

use std::backtrace::Backtrace;
use std::fs::{create_dir_all, File, OpenOptions};
use std::io::Write;
use std::panic::PanicHookInfo;
use std::path::PathBuf;
use std::sync::atomic::{AtomicU8, Ordering};
use std::sync::{Mutex, PoisonError};

const MAX_SIZE: u64 = 200 * 1024;

/// Until Tauri has read its configuration, which names it
const IDENTIFIER: &str = "app.anothervision.pasteBar";

static PATH: Mutex<Option<PathBuf>> = Mutex::new(None);

const LOADING: u8 = 0;
const STARTING: u8 = 1;
const DONE: u8 = 2;
static STATE: AtomicU8 = AtomicU8::new(LOADING);

/// The first thing that PasteBar does.
pub fn init() {
  set_path(log_path(IDENTIFIER));

  let previous_hook = std::panic::take_hook();
  std::panic::set_hook(Box::new(move |info| {
    previous_hook(info);

    let message = message(info);
    let location = info
      .location()
      .map(|location| location.to_string())
      .unwrap_or_default();
    write_line(&format!(
      "Error: {} ({})\n{}",
      message,
      location,
      Backtrace::force_capture()
    ));

    // Other threads can fail while PasteBar works. Only the configuration is read on one, and
    // macOS shows messages only from the main one.
    let state = STATE.load(Ordering::SeqCst);
    let is_main_thread = std::thread::current().name() == Some("main");
    let can_show = is_main_thread || (state == LOADING && cfg!(target_os = "windows"));
    if state != DONE && can_show {
      STATE.store(DONE, Ordering::SeqCst);
      show(&message);
    }
  }));
}

pub fn set_starting(identifier: &str, version: &str) {
  let path = log_path(identifier);
  if let Some(path) = &path {
    if std::fs::metadata(path).map_or(false, |file| file.len() > MAX_SIZE) {
      let _ = std::fs::remove_file(path);
    }
  }
  set_path(path);
  STATE.store(STARTING, Ordering::SeqCst);
  write_line(&format!(
    "PasteBar {} starts on {} {}",
    version,
    std::env::consts::OS,
    std::env::consts::ARCH
  ));
}

/// From now on, there is a window or a tray icon.
pub fn set_started() {
  STATE.store(DONE, Ordering::SeqCst);
}

fn set_path(path: Option<PathBuf>) {
  *PATH.lock().unwrap_or_else(PoisonError::into_inner) = path;
}

fn get_path() -> Option<PathBuf> {
  PATH.lock().unwrap_or_else(PoisonError::into_inner).clone()
}

fn log_path(identifier: &str) -> Option<PathBuf> {
  let dir = if let Some(portable_dir) = crate::portable::data_dir() {
    portable_dir.join("logs")
  } else if cfg!(target_os = "macos") {
    dirs::home_dir()?.join("Library/Logs").join(identifier)
  } else {
    dirs::data_local_dir()?.join(identifier).join("logs")
  };
  Some(dir.join("pastebar.log"))
}

fn write_line(line: &str) {
  // The folder is made here: before set_starting it is not known yet whether PasteBar is portable
  let file: Option<File> = get_path().and_then(|path| {
    create_dir_all(path.parent()?).ok()?;
    OpenOptions::new().create(true).append(true).open(path).ok()
  });
  if let Some(mut file) = file {
    let time = chrono::Local::now().format("%Y-%m-%d %H:%M:%S");
    let _ = writeln!(file, "{} {}", time, line);
  }
}

fn message(info: &PanicHookInfo) -> String {
  let payload = info.payload();
  payload
    .downcast_ref::<&str>()
    .map(|text| text.to_string())
    .or_else(|| payload.downcast_ref::<String>().cloned())
    .unwrap_or_else(|| "Unknown error".to_string())
}

fn show(message: &str) {
  let details = get_path()
    .filter(|path| path.exists())
    .map(|path| format!("\n\nMore details are in {}", path.display()))
    .unwrap_or_default();
  rfd::MessageDialog::new()
    .set_level(rfd::MessageLevel::Error)
    .set_title("PasteBar")
    .set_description(format!("PasteBar could not start.\n\n{}{}", message, details))
    .show();
}

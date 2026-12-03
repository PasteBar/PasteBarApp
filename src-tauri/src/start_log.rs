//! Writes down why PasteBar could not start or ended, and says so when that happens at the start.
//! Without it, there is nothing to see: no window, no message and no console.

use std::backtrace::Backtrace;
use std::fs::{create_dir_all, File, OpenOptions};
use std::io::Write;
use std::panic::PanicHookInfo;
use std::path::PathBuf;
use std::sync::atomic::{AtomicBool, Ordering};

const MAX_SIZE: u64 = 200 * 1024;

static IS_STARTED: AtomicBool = AtomicBool::new(false);

pub fn init(identifier: &str, version: &str) {
  let path = log_path(identifier);
  if let Some(path) = &path {
    if std::fs::metadata(path).map_or(false, |file| file.len() > MAX_SIZE) {
      let _ = std::fs::remove_file(path);
    }
  }
  write_line(
    &path,
    &format!(
      "PasteBar {} starts on {} {}",
      version,
      std::env::consts::OS,
      std::env::consts::ARCH
    ),
  );

  let previous_hook = std::panic::take_hook();
  std::panic::set_hook(Box::new(move |info| {
    previous_hook(info);

    let message = message(info);
    let location = info
      .location()
      .map(|location| location.to_string())
      .unwrap_or_default();
    write_line(
      &path,
      &format!(
        "Error: {} ({})\n{}",
        message,
        location,
        Backtrace::force_capture()
      ),
    );

    // Other threads can fail while PasteBar works
    let is_main_thread = std::thread::current().name() == Some("main");
    if is_main_thread && !IS_STARTED.swap(true, Ordering::SeqCst) {
      show(&message, &path);
    }
  }));
}

/// From now on, an error has a window or a tray icon where the user can see that PasteBar runs.
pub fn set_started() {
  IS_STARTED.store(true, Ordering::SeqCst);
}

fn log_path(identifier: &str) -> Option<PathBuf> {
  let dir = if cfg!(target_os = "macos") {
    dirs::home_dir()?.join("Library/Logs").join(identifier)
  } else {
    dirs::data_local_dir()?.join(identifier).join("logs")
  };
  create_dir_all(&dir).ok()?;
  Some(dir.join("pastebar.log"))
}

fn write_line(path: &Option<PathBuf>, line: &str) {
  let file: Option<File> = path
    .as_ref()
    .and_then(|path| OpenOptions::new().create(true).append(true).open(path).ok());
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

fn show(message: &str, path: &Option<PathBuf>) {
  let details = path
    .as_ref()
    .map(|path| format!("\n\nMore details are in {}", path.display()))
    .unwrap_or_default();
  rfd::MessageDialog::new()
    .set_level(rfd::MessageLevel::Error)
    .set_title("PasteBar")
    .set_description(format!("PasteBar could not start.\n\n{}{}", message, details))
    .show();
}

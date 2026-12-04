//! Links that start with pastebar://

use tauri::{App, AppHandle, Emitter};
use tauri_plugin_deep_link::DeepLinkExt;

use crate::app_windows::{self, OpenWindows};
use crate::services::utils::debug_output;

const PREFIX: &str = "pastebar://";

/// A test build with another identifier must not take the links from the installed PasteBar
#[cfg(target_os = "windows")]
const RELEASE_IDENTIFIER: &str = "app.anothervision.pasteBar";

pub fn is_link(text: &str) -> bool {
  text.starts_with(PREFIX)
}

pub fn init(app: &App) {
  let deep_link = app.deep_link();

  // The installer does this too, but not for a portable or moved PasteBar. On macOS the links are
  // in Info.plist.
  #[cfg(target_os = "windows")]
  if app.config().identifier == RELEASE_IDENTIFIER {
    if let Err(e) = deep_link.register("pastebar") {
      eprintln!("Failed to register pastebar:// links: {}", e);
    }
  }

  let app_handle = app.handle().clone();
  deep_link.on_open_url(move |event| {
    for url in event.urls() {
      open(&app_handle, url.as_str());
    }
  });

  // PasteBar was started by a link
  if let Ok(Some(urls)) = deep_link.get_current() {
    for url in urls {
      open(app.handle(), url.as_str());
    }
  }
}

fn open(app: &AppHandle, link: &str) {
  debug_output(|| println!("Link: {}", link));
  if is_link(link) {
    app_windows::spawn_open(app, OpenWindows::MAIN);
    if let Err(e) = app.emit("scheme-request-received", link) {
      eprintln!("Failed to emit the link: {}", e);
    }
  }
}

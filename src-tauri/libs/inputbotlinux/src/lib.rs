//! Presses the keys that PasteBar needs in the app in front, on Linux and without root.
//!
//! It has the same names as the part of `inputbot` that PasteBar uses on macOS and Windows, so the code
//! that pastes is the same on all systems. `inputbot` itself writes to `/dev/uinput`, which only root can
//! do on most distributions.
//!
//! - **Wayland:** the RemoteDesktop portal, which every desktop shows in its own dialog. The user allows it
//!   once, and the desktop gives PasteBar a token to do it again without asking. Tried on GNOME 50. KDE has
//!   the portal too, but nobody tried it there yet.
//! - **X11:** the XTest extension, which needs no permission.
//! - **Neither:** nothing is pressed, and `access` says so. The text is on the clipboard, for Ctrl+V.
#![cfg(target_os = "linux")]

mod keys;
mod portal;
mod x11;

use std::path::PathBuf;
use std::sync::OnceLock;

pub use portal::register_app;

/// Where the permission of the desktop is kept, and the name of the app in its dialog
struct Config {
  token_file: PathBuf,
  app_id: String,
}

static CONFIG: OnceLock<Config> = OnceLock::new();

/// Must be called once, before the first key.
pub fn init(token_file: PathBuf, app_id: &str) {
  let _ = CONFIG.set(Config {
    token_file,
    app_id: app_id.to_string(),
  });
}

/// Whether keys can be pressed in other apps
#[derive(Clone, Copy, Debug, Eq, PartialEq)]
pub enum Access {
  Allowed,
  /// The desktop can do it, but the user has to allow it first: `ask_for_access`
  NotAsked,
  /// This desktop has no way to do it
  Unavailable,
}

/// Why no key was pressed
#[derive(Clone, Copy, Debug, Eq, PartialEq)]
pub enum Error {
  /// The user has not allowed it, or not any more
  NotAllowed,
  /// It is allowed, but the answer took too long: the dialog was open, and the user can be in another
  /// window now.
  JustAllowed,
  Failed,
}

#[derive(Clone, Copy, Debug, Eq, PartialEq)]
enum Backend {
  Portal,
  XTest,
}

fn choose_backend(is_wayland: bool, has_x11: bool) -> Option<Backend> {
  match (is_wayland, has_x11) {
    // XTest exists there too, through Xwayland, but it only reaches X11 apps or asks each time
    (true, _) => Some(Backend::Portal),
    (false, true) => Some(Backend::XTest),
    (false, false) => None,
  }
}

fn backend() -> Option<Backend> {
  let is_set = |name| std::env::var_os(name).is_some_and(|value| !value.is_empty());
  let is_wayland =
    is_set("WAYLAND_DISPLAY") || std::env::var("XDG_SESSION_TYPE").is_ok_and(|t| t == "wayland");
  choose_backend(is_wayland, is_set("DISPLAY"))
}

/// Does not ask the user.
pub fn access() -> Access {
  match backend() {
    Some(Backend::Portal) => portal::access(),
    Some(Backend::XTest) if x11::is_available() => Access::Allowed,
    _ => Access::Unavailable,
  }
}

/// Shows the dialog of the desktop, if the user has not allowed it yet, and waits for the answer. The dialog
/// opens in front of the X11 window `parent`. Without one, it can open behind the others.
pub fn ask_for_access(parent: Option<u32>) -> Access {
  match backend() {
    Some(Backend::Portal) => portal::ask(parent),
    _ => access(),
  }
}

#[derive(Clone, Copy, Debug, Eq, PartialEq)]
pub enum KeybdKey {
  VKey,
}

impl KeybdKey {
  /// Presses Ctrl+V.
  pub fn press_paste(self) {
    log_error(try_paste());
  }

  pub fn press_enter(self) {
    log_error(press(&[keys::ENTER]));
  }

  pub fn press_tab(self) {
    log_error(press(&[keys::TAB]));
  }

  pub fn press_space(self) {
    log_error(press(&[keys::SPACE]));
  }
}

pub fn try_paste() -> Result<(), Error> {
  press(&[keys::CONTROL, keys::V])
}

/// Presses the keys one after the other, and releases them in the opposite order.
fn press(keys: &[keys::Key]) -> Result<(), Error> {
  match backend() {
    Some(Backend::Portal) => portal::press(keys),
    Some(Backend::XTest) => x11::press(keys),
    None => Err(Error::Failed),
  }
}

fn log_error(result: Result<(), Error>) {
  if let Err(e) = result {
    eprintln!("Failed to press a key: {:?}", e);
  }
}

#[cfg(test)]
mod tests {
  use super::*;

  #[test]
  fn wayland_uses_the_portal_also_when_xwayland_runs() {
    assert_eq!(choose_backend(true, true), Some(Backend::Portal));
    assert_eq!(choose_backend(true, false), Some(Backend::Portal));
  }

  #[test]
  fn x11_uses_xtest() {
    assert_eq!(choose_backend(false, true), Some(Backend::XTest));
  }

  #[test]
  fn no_desktop_has_no_way() {
    assert_eq!(choose_backend(false, false), None);
  }
}

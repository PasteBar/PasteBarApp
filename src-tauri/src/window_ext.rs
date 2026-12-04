//! PasteBar draws its own window buttons, so the red, yellow and green ones of macOS are hidden.
//!
//! The title bar container that holds them is hidden, because AppKit makes new buttons when the
//! style mask changes, for example when a window leaves full screen. The container stays. Each
//! button is hidden too, because AppKit shows the container while a sheet is open. In full
//! screen they are shown, because the buttons are the way out there.

use cocoa::appkit::{NSWindow, NSWindowButton, NSWindowStyleMask};
use cocoa::base::{id, nil, BOOL, NO, YES};
use objc::runtime::Class;
use tauri::{Runtime, WebviewWindow, Window};

pub trait WindowButtons {
  /// Must be called on the main thread, and again when AppKit can have reset the title bar.
  fn hide_window_buttons(&self);
}

impl<R: Runtime> WindowButtons for WebviewWindow<R> {
  fn hide_window_buttons(&self) {
    self.as_ref().window().hide_window_buttons()
  }
}

impl<R: Runtime> WindowButtons for Window<R> {
  fn hide_window_buttons(&self) {
    let ns_window = match self.ns_window() {
      Ok(ns_window) => ns_window as id,
      Err(_) => return,
    };

    unsafe {
      update_title_bar(ns_window);

      // tao changes the style mask later, on the main queue, for example after full screen.
      // This runs after it. The window is retained, because it can be closed in between.
      let _: id = msg_send![ns_window, retain];
      let ns_window = MainThreadWindow(ns_window);
      dispatch::Queue::main().exec_async(move || {
        let ns_window = ns_window;
        update_title_bar(ns_window.0);
        let _: () = msg_send![ns_window.0, release];
      });
    }
  }
}

/// Only used on the main queue
struct MainThreadWindow(id);
unsafe impl Send for MainThreadWindow {}

const BUTTONS: [NSWindowButton; 3] = [
  NSWindowButton::NSWindowCloseButton,
  NSWindowButton::NSWindowMiniaturizeButton,
  NSWindowButton::NSWindowZoomButton,
];

unsafe fn update_title_bar(ns_window: id) {
  let is_fullscreen = ns_window
    .styleMask()
    .contains(NSWindowStyleMask::NSFullScreenWindowMask);
  let hidden: BOOL = if is_fullscreen { NO } else { YES };

  // Another version of macOS can arrange the title bar differently
  if let Some(container) = title_bar_container(ns_window) {
    set_hidden(container, hidden);
  }

  // Also each button: while a sheet such as the folder picker is open, AppKit shows the title
  // bar container of the window it belongs to
  for button in BUTTONS {
    let button = ns_window.standardWindowButton_(button);
    if button != nil {
      set_hidden(button, hidden);
    }
  }
}

/// The view that holds the buttons, two levels above them
unsafe fn title_bar_container(ns_window: id) -> Option<id> {
  let close = ns_window.standardWindowButton_(NSWindowButton::NSWindowCloseButton);
  if close == nil {
    return None;
  }
  let title_bar: id = msg_send![close, superview];
  if title_bar == nil {
    return None;
  }
  let container: id = msg_send![title_bar, superview];
  let class = Class::get("NSTitlebarContainerView")?;
  if container == nil {
    return None;
  }
  let is_container: BOOL = msg_send![container, isKindOfClass: class];
  (is_container != NO).then_some(container)
}

unsafe fn set_hidden(view: id, hidden: BOOL) {
  let is_hidden: BOOL = msg_send![view, isHidden];
  if is_hidden != hidden {
    let _: () = msg_send![view, setHidden: hidden];
  }
}

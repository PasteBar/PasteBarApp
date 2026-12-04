//! macOS: Quick Paste hides PasteBar when it closes, so that the app from before has the focus
//! again and gets the paste. That also hides the windows of PasteBar that were open next to that
//! app, and a hidden app does not show a window. So PasteBar is shown again without being
//! activated, and each of its windows is put back where it was in the order on the screen: below
//! the window that was right above it. A window that was behind another app stays behind it.

use cocoa::base::{id, nil};
use tauri::{AppHandle, Manager};

#[link(name = "CoreGraphics", kind = "framework")]
extern "C" {
  fn CGWindowListCopyWindowInfo(option: u32, relative_to_window: u32) -> id;
  static kCGWindowNumber: id;
  static kCGWindowLayer: id;
  static kCGWindowOwnerPID: id;
}

const ON_SCREEN_ONLY: u32 = 1 << 0;
const EXCLUDE_DESKTOP_ELEMENTS: u32 = 1 << 4;
/// NSWindowOrderingMode
const BELOW: i64 = -1;
const ABOVE: i64 = 1;
/// Normal windows. The menu bar, the Dock and floating windows are on other layers.
const NORMAL_LAYER: i64 = 0;

#[derive(Clone, Copy, Debug, PartialEq)]
struct OnScreen {
  number: i64,
  layer: i64,
  pid: i64,
}

/// A window of PasteBar, and the window of any app that was right above it
#[derive(Clone, Debug, PartialEq)]
pub struct Place {
  label: String,
  number: i64,
  above: Option<i64>,
}

/// Where the windows of PasteBar are now, the front one first. Empty when none is on the screen.
pub fn save(app: &AppHandle, except: &str) -> Vec<Place> {
  let own: Vec<(String, i64)> = app
    .webview_windows()
    .into_iter()
    .filter(|(label, _)| label != except)
    .filter_map(|(label, window)| {
      let ns_window = window.ns_window().ok()? as id;
      let number: i64 = unsafe { msg_send![ns_window, windowNumber] };
      Some((label, number))
    })
    .collect();
  places(&on_screen(), std::process::id() as i64, &own)
}

/// After PasteBar was hidden. Must be called on the main thread.
/// `is_main_back`: the main window too, which Quick Paste had hidden itself.
pub fn restore(app: &AppHandle, saved: &[Place], is_main_back: bool) {
  if saved.is_empty() {
    return;
  }
  unsafe {
    let ns_app: id = msg_send![class!(NSApplication), sharedApplication];
    let is_hidden: bool = msg_send![ns_app, isHidden];
    if is_hidden {
      let _: () = msg_send![ns_app, unhideWithoutActivation];
    }
  }

  let pid = std::process::id() as i64;
  for place in saved {
    let Some(window) = app.get_webview_window(&place.label) else {
      continue;
    };
    let Ok(ns_window) = window.ns_window() else {
      continue;
    };
    let ns_window = ns_window as id;
    if place.label == "main" {
      if !is_main_back {
        continue;
      }
    } else {
      // Closed or hidden in the meantime
      let is_visible: bool = unsafe { msg_send![ns_window, isVisible] };
      if !is_visible {
        continue;
      }
    }
    let (mode, relative_to) = match anchor(place, &on_screen(), pid) {
      Some(number) => (BELOW, number),
      None => (ABOVE, 0),
    };
    unsafe {
      let _: () = msg_send![ns_window, orderWindow: mode relativeTo: relative_to];
    }
  }
}

fn places(list: &[OnScreen], pid: i64, own: &[(String, i64)]) -> Vec<Place> {
  let mut result = Vec::new();
  let mut above = None;
  for window in list.iter().filter(|window| window.layer == NORMAL_LAYER) {
    if window.pid == pid {
      if let Some((label, _)) = own.iter().find(|(_, number)| *number == window.number) {
        result.push(Place {
          label: label.clone(),
          number: window.number,
          above,
        });
      }
    }
    above = Some(window.number);
  }
  result
}

/// The window to put it below: the one from before, if it is still there, or else the front
/// window of another app, which now has the focus. None: in front.
fn anchor(place: &Place, list: &[OnScreen], pid: i64) -> Option<i64> {
  let normal = || list.iter().filter(|window| window.layer == NORMAL_LAYER);
  place
    .above
    .filter(|above| normal().any(|window| window.number == *above))
    .or_else(|| {
      normal()
        .find(|window| window.pid != pid)
        .map(|window| window.number)
    })
}

fn on_screen() -> Vec<OnScreen> {
  let mut result = Vec::new();
  unsafe {
    let list = CGWindowListCopyWindowInfo(ON_SCREEN_ONLY | EXCLUDE_DESKTOP_ELEMENTS, 0);
    if list == nil {
      return result;
    }
    let count: usize = msg_send![list, count];
    for i in 0..count {
      let info: id = msg_send![list, objectAtIndex: i];
      let number = |key: id| -> Option<i64> {
        let value: id = msg_send![info, objectForKey: key];
        (value != nil).then(|| msg_send![value, longLongValue])
      };
      if let (Some(number), Some(layer), Some(pid)) = (
        number(kCGWindowNumber),
        number(kCGWindowLayer),
        number(kCGWindowOwnerPID),
      ) {
        result.push(OnScreen { number, layer, pid });
      }
    }
    let _: () = msg_send![list, release];
  }
  result
}

#[cfg(test)]
mod tests {
  use super::*;

  const OWN: i64 = 7;
  const OTHER: i64 = 9;

  fn window(number: i64, layer: i64, pid: i64) -> OnScreen {
    OnScreen { number, layer, pid }
  }

  fn place(label: &str, number: i64, above: Option<i64>) -> Place {
    Place {
      label: label.to_string(),
      number,
      above,
    }
  }

  fn own() -> Vec<(String, i64)> {
    vec![("main".to_string(), 10), ("history".to_string(), 11)]
  }

  #[test]
  fn remembers_the_window_above_each_one() {
    let list = [
      window(1, 25, OTHER), // the menu bar
      window(2, 0, OTHER),  // the app in front
      window(10, 0, OWN),
      window(3, 0, OTHER),
      window(11, 0, OWN),
    ];
    assert_eq!(
      places(&list, OWN, &own()),
      [place("main", 10, Some(2)), place("history", 11, Some(3))]
    );
  }

  #[test]
  fn in_front_has_none_above() {
    let list = [window(1, 25, OTHER), window(10, 0, OWN), window(11, 0, OWN)];
    assert_eq!(
      places(&list, OWN, &own()),
      [place("main", 10, None), place("history", 11, Some(10))]
    );
  }

  #[test]
  fn not_quick_paste_or_other_windows() {
    let list = [window(12, 0, OWN), window(10, 0, OTHER)];
    assert!(places(&list, OWN, &own()).is_empty());
  }

  #[test]
  fn goes_below_the_window_from_before() {
    let now = [window(2, 0, OTHER), window(3, 0, OTHER)];
    assert_eq!(anchor(&place("main", 10, Some(3)), &now, OWN), Some(3));
  }

  #[test]
  fn else_below_the_app_that_has_the_focus() {
    let now = [
      window(1, 25, OTHER),
      window(11, 0, OWN),
      window(2, 0, OTHER),
    ];
    // The window from before is gone
    assert_eq!(anchor(&place("main", 10, Some(5)), &now, OWN), Some(2));
    // It was in front
    assert_eq!(anchor(&place("main", 10, None), &now, OWN), Some(2));
    // No other window at all
    assert_eq!(
      anchor(&place("main", 10, None), &[window(11, 0, OWN)], OWN),
      None
    );
  }
}

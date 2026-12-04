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

#[derive(Clone, Debug, PartialEq)]
enum Position {
  /// The window of any app that was right above it
  Below(Option<i64>),
  /// Above the normal windows, with "Always on Top"
  OnTop,
  /// Open, but not on this screen: on another space
  Elsewhere,
}

/// A window of PasteBar
#[derive(Clone, Debug, PartialEq)]
pub struct Place {
  label: String,
  position: Position,
}

/// Where the windows of PasteBar are now, the front one first. Empty when none is open.
pub async fn save(app: &AppHandle, except: &'static str) -> Vec<Place> {
  let (sender, receiver) = tokio::sync::oneshot::channel();
  let app_handle = app.clone();
  // Windows of AppKit are only for the main thread
  let task = move || {
    let _ = sender.send(save_on_main_thread(&app_handle, except));
  };
  if let Err(e) = app.run_on_main_thread(task) {
    eprintln!("Failed to save the order of the windows: {}", e);
    return Vec::new();
  }
  receiver.await.unwrap_or_default()
}

fn save_on_main_thread(app: &AppHandle, except: &str) -> Vec<Place> {
  let own: Vec<(String, i64)> = app
    .webview_windows()
    .into_iter()
    .filter(|(label, _)| label != except)
    .filter_map(|(label, window)| {
      let ns_window = window.ns_window().ok()? as id;
      let is_visible: bool = unsafe { msg_send![ns_window, isVisible] };
      let number: i64 = unsafe { msg_send![ns_window, windowNumber] };
      is_visible.then_some((label, number))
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
  let mut last_on_top = None;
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
    let above = match place.position {
      Position::Below(above) => anchor(above, &on_screen(), pid),
      // The front one first, and each other one below it
      Position::OnTop => last_on_top.replace(unsafe { msg_send![ns_window, windowNumber] }),
      // Showing PasteBar again also shows it, but not the main window, which was hidden itself
      Position::Elsewhere if place.label != "main" => continue,
      Position::Elsewhere => anchor(None, &on_screen(), pid),
    };
    let (mode, relative_to) = match above {
      Some(number) => (BELOW, number),
      None => (ABOVE, 0),
    };
    unsafe {
      let _: () = msg_send![ns_window, orderWindow: mode relativeTo: relative_to];
    }
  }
}

fn places(list: &[OnScreen], pid: i64, own: &[(String, i64)]) -> Vec<Place> {
  let mut result: Vec<Place> = Vec::new();
  let mut above = None;
  for window in list {
    let is_normal = window.layer == NORMAL_LAYER;
    let label = own
      .iter()
      .find(|(_, number)| window.pid == pid && *number == window.number)
      .map(|(label, _)| label.clone());
    if let Some(label) = label {
      let position = if is_normal {
        Position::Below(above)
      } else {
        Position::OnTop
      };
      result.push(Place { label, position });
    }
    if is_normal {
      above = Some(window.number);
    }
  }
  for (label, _) in own {
    if !result.iter().any(|place| place.label == *label) {
      result.push(Place {
        label: label.clone(),
        position: Position::Elsewhere,
      });
    }
  }
  result
}

/// The window to put it below: the one from before, if it is still there, or else the front
/// window of another app, which now has the focus. None: in front.
fn anchor(above: Option<i64>, list: &[OnScreen], pid: i64) -> Option<i64> {
  let normal = || list.iter().filter(|window| window.layer == NORMAL_LAYER);
  above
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

  fn place(label: &str, position: Position) -> Place {
    Place {
      label: label.to_string(),
      position,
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
      [
        place("main", Position::Below(Some(2))),
        place("history", Position::Below(Some(3)))
      ]
    );
  }

  #[test]
  fn in_front_has_none_above() {
    let list = [window(1, 25, OTHER), window(10, 0, OWN), window(11, 0, OWN)];
    assert_eq!(
      places(&list, OWN, &own()),
      [
        place("main", Position::Below(None)),
        place("history", Position::Below(Some(10)))
      ]
    );
  }

  #[test]
  fn always_on_top_and_on_another_space() {
    let list = [window(10, 3, OWN), window(2, 0, OTHER)];
    assert_eq!(
      places(&list, OWN, &own()),
      [
        place("main", Position::OnTop),
        place("history", Position::Elsewhere)
      ]
    );
  }

  #[test]
  fn not_quick_paste_or_other_windows() {
    let list = [window(12, 0, OWN), window(10, 0, OTHER)];
    assert!(places(&list, OWN, &own()[1..])
      .iter()
      .all(|place| place.position == Position::Elsewhere));
    assert!(places(&list, OWN, &[]).is_empty());
  }

  #[test]
  fn goes_below_the_window_from_before() {
    let now = [window(2, 0, OTHER), window(3, 0, OTHER)];
    assert_eq!(anchor(Some(3), &now, OWN), Some(3));
  }

  #[test]
  fn else_below_the_app_that_has_the_focus() {
    let now = [
      window(1, 25, OTHER),
      window(11, 0, OWN),
      window(2, 0, OTHER),
    ];
    // The window from before is gone
    assert_eq!(anchor(Some(5), &now, OWN), Some(2));
    // It was in front
    assert_eq!(anchor(None, &now, OWN), Some(2));
    // No other window at all
    assert_eq!(anchor(None, &[window(11, 0, OWN)], OWN), None);
  }
}

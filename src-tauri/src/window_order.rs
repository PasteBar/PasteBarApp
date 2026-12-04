//! macOS: Quick Paste hides PasteBar when it closes, so that the app from before has the focus
//! again and gets the paste. That also hides the windows of PasteBar that were open next to that
//! app, and a hidden app does not show a window. So PasteBar is shown again without being
//! activated, and each of its windows is put back where it was in the order on the screen: below
//! the window that was right above it. A window that was behind another app stays behind it.

use cocoa::base::{id, nil};
use objc::runtime::{BOOL, NO};
use std::time::{Duration, Instant};
use tauri::{AppHandle, Manager};
use tokio::time::sleep;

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

const MAIN: &str = "main";
/// How long macOS may take to hide or show PasteBar
const MAX_WAIT: Duration = Duration::from_secs(1);

/// Where the windows of PasteBar were before Quick Paste opened
#[derive(Clone, Debug, Default)]
pub struct Saved {
  /// PasteBar was hidden (Cmd+H). Then it stays hidden.
  was_hidden: bool,
  /// The front one first. Empty when none was on the screen.
  places: Vec<Place>,
}

/// Must be called on the main thread.
pub fn save(app: &AppHandle, except: &str) -> Saved {
  let was_hidden = is_app_hidden();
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
  Saved {
    was_hidden,
    places: places(&on_screen(), std::process::id() as i64, &own),
  }
}

/// After PasteBar was hidden. Must be called on the main thread.
/// `is_main_back`: the main window too, which Quick Paste had hidden itself.
/// After Quick Paste hid PasteBar: shows it again without activating it, unless it was hidden
/// before. macOS hides and shows an app a moment after it is asked to, so this waits for each.
pub async fn show_again(app: &AppHandle, saved: &Saved) {
  if saved.was_hidden {
    return;
  }
  wait_until_hidden(app, true).await;
  // Also with no window on the screen before: one the user opened meanwhile is shown again
  on_main_thread(app, || unsafe {
    let ns_app: id = msg_send![class!(NSApplication), sharedApplication];
    let _: () = msg_send![ns_app, unhideWithoutActivation];
  })
  .await;
  wait_until_hidden(app, false).await;
}

/// Puts the windows back where they were, after `show_again()`. Must be called on the main thread.
/// `is_main_back`: the main window too, which Quick Paste had hidden itself.
pub fn restore(app: &AppHandle, saved: &Saved, is_main_back: bool) {
  if saved.was_hidden {
    return;
  }
  let places = to_restore(&saved.places, is_main_back);

  let pid = std::process::id() as i64;
  // Not on the list of the screen yet right after they are put back
  let mut placed = Vec::new();
  for place in &places {
    let Some(window) = app.get_webview_window(&place.label) else {
      continue;
    };
    let Ok(ns_window) = window.ns_window() else {
      continue;
    };
    let ns_window = ns_window as id;
    if place.label == MAIN {
      if !is_main_back {
        continue;
      }
    } else {
      // Closed or hidden in the meantime
      let is_visible: BOOL = unsafe { msg_send![ns_window, isVisible] };
      if is_visible == NO {
        continue;
      }
    }
    let (mode, relative_to) = match anchor(place, &on_screen(), pid, &placed) {
      Some(number) => (BELOW, number),
      None => (ABOVE, 0),
    };
    unsafe {
      let _: () = msg_send![ns_window, orderWindow: mode relativeTo: relative_to];
      let number: i64 = msg_send![ns_window, windowNumber];
      placed.push(number);
    }
  }
}

fn is_app_hidden() -> bool {
  unsafe {
    let ns_app: id = msg_send![class!(NSApplication), sharedApplication];
    let is_hidden: BOOL = msg_send![ns_app, isHidden];
    is_hidden != NO
  }
}

async fn wait_until_hidden(app: &AppHandle, hidden: bool) {
  let started_at = Instant::now();
  while started_at.elapsed() < MAX_WAIT {
    if on_main_thread(app, is_app_hidden).await == Some(hidden) {
      return;
    }
    sleep(Duration::from_millis(10)).await;
  }
  eprintln!(
    "PasteBar was not {} in time",
    if hidden { "hidden" } else { "shown" }
  );
}

async fn on_main_thread<T: Send + 'static>(
  app: &AppHandle,
  job: impl FnOnce() -> T + Send + 'static,
) -> Option<T> {
  let (sender, receiver) = tokio::sync::oneshot::channel();
  app
    .run_on_main_thread(move || {
      let _ = sender.send(job());
    })
    .ok()?;
  receiver.await.ok()
}

/// The main window also when it was not on this screen, for example on another desktop: then it
/// was hidden too, and nothing else would show it again.
fn to_restore(saved: &[Place], is_main_back: bool) -> Vec<Place> {
  let mut places = saved.to_vec();
  if is_main_back && !places.iter().any(|place| place.label == MAIN) {
    places.push(Place {
      label: MAIN.to_string(),
      number: 0,
      above: None,
    });
  }
  places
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
fn anchor(place: &Place, list: &[OnScreen], pid: i64, placed: &[i64]) -> Option<i64> {
  let normal = || list.iter().filter(|window| window.layer == NORMAL_LAYER);
  place
    .above
    .filter(|above| placed.contains(above) || normal().any(|window| window.number == *above))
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
  fn the_main_window_also_from_another_desktop() {
    let history = place("history", 11, Some(3));
    assert_eq!(
      to_restore(&[history.clone()], true),
      [history.clone(), place("main", 0, None)]
    );
    assert_eq!(to_restore(&[], true), [place("main", 0, None)]);
    // Not twice, and not when it is not to come back
    let main = place("main", 10, Some(2));
    assert_eq!(to_restore(&[main.clone()], true), [main]);
    assert_eq!(to_restore(&[history.clone()], false), [history]);
  }

  #[test]
  fn goes_below_the_window_from_before() {
    let now = [window(2, 0, OTHER), window(3, 0, OTHER)];
    assert_eq!(anchor(&place("main", 10, Some(3)), &now, OWN, &[]), Some(3));
  }

  #[test]
  fn below_a_window_that_was_just_put_back() {
    // The main window is not on the list yet
    let now = [window(2, 0, OTHER)];
    assert_eq!(
      anchor(&place("history", 11, Some(10)), &now, OWN, &[10]),
      Some(10)
    );
  }

  #[test]
  fn else_below_the_app_that_has_the_focus() {
    let now = [
      window(1, 25, OTHER),
      window(11, 0, OWN),
      window(2, 0, OTHER),
    ];
    // The window from before is gone
    assert_eq!(anchor(&place("main", 10, Some(5)), &now, OWN, &[]), Some(2));
    // It was in front
    assert_eq!(anchor(&place("main", 10, None), &now, OWN, &[]), Some(2));
    // No other window at all
    assert_eq!(
      anchor(&place("main", 10, None), &[window(11, 0, OWN)], OWN, &[]),
      None
    );
  }
}

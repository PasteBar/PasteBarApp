//! macOS: Quick Paste hides PasteBar when it closes, so that the app from before has the focus
//! again and gets the paste. That also hides the windows of PasteBar that were open next to that
//! app, and a hidden app does not show a window. So PasteBar is shown again without being
//! activated, and each of its windows is put back where it was in the order on the screen: below
//! the window that was right above it. A window that was behind another app stays behind it.

use std::time::{Duration, Instant};

use cocoa::base::{id, nil};
use objc::runtime::{BOOL, NO};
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
/// How long macOS may take to hide or show PasteBar
const MAX_WAIT: Duration = Duration::from_secs(1);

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

/// Where the windows of PasteBar were before Quick Paste opened
#[derive(Clone, Debug, Default)]
pub struct Saved {
  /// PasteBar was hidden (Cmd+H). Then it stays hidden.
  was_hidden: bool,
  /// The front one first. Empty when none was open.
  places: Vec<Place>,
}

impl Saved {
  /// Open on another space
  pub fn is_elsewhere(&self, label: &str) -> bool {
    self
      .places
      .iter()
      .any(|place| place.label == label && place.position == Position::Elsewhere)
  }
}

/// Where the windows of PasteBar are now
pub async fn save(app: &AppHandle, except: &'static str) -> Saved {
  let app_handle = app.clone();
  // Windows of AppKit are only for the main thread
  on_main_thread(app, move || save_on_main_thread(&app_handle, except))
    .await
    .unwrap_or_else(|| {
      eprintln!("Failed to save the order of the windows");
      Saved::default()
    })
}

fn save_on_main_thread(app: &AppHandle, except: &str) -> Saved {
  let own: Vec<(String, i64)> = app
    .webview_windows()
    .into_iter()
    .filter(|(label, _)| label != except)
    .filter_map(|(label, window)| {
      let ns_window = window.ns_window().ok()? as id;
      let is_visible: BOOL = unsafe { msg_send![ns_window, isVisible] };
      let number: i64 = unsafe { msg_send![ns_window, windowNumber] };
      (is_visible != NO).then_some((label, number))
    })
    .collect();
  Saved {
    was_hidden: is_app_hidden(),
    places: places(&on_screen(), std::process::id() as i64, &own),
  }
}

/// After Quick Paste hid PasteBar: shows it again without activating it, unless it was hidden
/// before. macOS hides and shows an app a moment after it is asked to, so this waits for each.
pub async fn show_again(app: &AppHandle, saved: &Saved) {
  // Also when it stays hidden: Quick Paste that opens next has to find it hidden
  wait_until_hidden(app, true).await;
  if saved.was_hidden {
    return;
  }
  // Also with no window open before: one the user opened meanwhile is shown again
  on_main_thread(app, || unsafe {
    let ns_app: id = msg_send![class!(NSApplication), sharedApplication];
    let _: () = msg_send![ns_app, unhideWithoutActivation];
  })
  .await;
  wait_until_hidden(app, false).await;
}

/// Puts the windows back where they were, after `show_again()`. Must be called on the main thread.
/// `back`: the windows that Quick Paste had hidden itself, the main window and the history window.
pub fn restore(app: &AppHandle, saved: &Saved, back: &[&str]) {
  if saved.was_hidden {
    return;
  }
  let places = to_restore(&saved.places, back);

  let pid = std::process::id() as i64;
  // Not on the list of the screen yet right after they are put back
  let mut placed = Vec::new();
  let mut last_on_top = None;
  for place in &places {
    let Some(window) = app.get_webview_window(&place.label) else {
      continue;
    };
    let Ok(ns_window) = window.ns_window() else {
      continue;
    };
    let ns_window = ns_window as id;
    let is_back = back.contains(&place.label.as_str());
    // Hidden by Quick Paste, or else closed or hidden in the meantime
    if !is_back {
      let is_visible: BOOL = unsafe { msg_send![ns_window, isVisible] };
      if is_visible == NO {
        continue;
      }
    }
    let number: i64 = unsafe { msg_send![ns_window, windowNumber] };
    let above = match place.position {
      Position::Below(above) => anchor(above, &on_screen(), pid, &placed),
      // The front one first, and each other one below it
      Position::OnTop => last_on_top.replace(number),
      // Showing PasteBar again also shows it, but not a window that Quick Paste had hidden itself
      Position::Elsewhere if !is_back => continue,
      Position::Elsewhere => anchor(None, &on_screen(), pid, &placed),
    };
    let (mode, relative_to) = match above {
      Some(number) => (BELOW, number),
      None => (ABOVE, 0),
    };
    unsafe {
      let _: () = msg_send![ns_window, orderWindow: mode relativeTo: relative_to];
    }
    placed.push(number);
  }
}

/// The windows that Quick Paste had hidden, also when they were not saved, so that nothing leaves
/// them hidden
fn to_restore(saved: &[Place], back: &[&str]) -> Vec<Place> {
  let mut places = saved.to_vec();
  for label in back {
    if !places.iter().any(|place| place.label == *label) {
      places.push(Place {
        label: label.to_string(),
        position: Position::Elsewhere,
      });
    }
  }
  places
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
fn anchor(above: Option<i64>, list: &[OnScreen], pid: i64, placed: &[i64]) -> Option<i64> {
  let normal = || list.iter().filter(|window| window.layer == NORMAL_LAYER);
  above
    .filter(|above| placed.contains(above) || normal().any(|window| window.number == *above))
    .or_else(|| {
      normal()
        .find(|window| window.pid != pid)
        .map(|window| window.number)
    })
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
  fn a_window_on_another_space_is_elsewhere() {
    let saved = Saved {
      was_hidden: false,
      places: vec![
        place("main", Position::Below(Some(3))),
        place("history", Position::Elsewhere),
      ],
    };
    assert!(saved.is_elsewhere("history"));
    assert!(!saved.is_elsewhere("main"));
    assert!(!Saved::default().is_elsewhere("history"));
  }

  #[test]
  fn the_hidden_windows_always_come_back() {
    let history = place("history", Position::Below(Some(3)));
    let main_back = place("main", Position::Elsewhere);
    let history_back = place("history", Position::Elsewhere);
    assert_eq!(
      to_restore(&[history.clone()], &["main"]),
      [history.clone(), main_back.clone()]
    );
    assert_eq!(to_restore(&[], &["main"]), [main_back.clone()]);
    assert_eq!(
      to_restore(&[], &["main", "history"]),
      [main_back, history_back]
    );
    // Not twice, and not when it is not to come back, such as a window the user had closed
    let main = place("main", Position::Below(Some(2)));
    assert_eq!(
      to_restore(&[main.clone(), history.clone()], &["main", "history"]),
      [main.clone(), history.clone()]
    );
    assert_eq!(to_restore(&[history.clone()], &[]), [history]);
    assert_eq!(to_restore(&[main.clone()], &["main"]), [main]);
  }

  #[test]
  fn goes_below_the_window_from_before() {
    let now = [window(2, 0, OTHER), window(3, 0, OTHER)];
    assert_eq!(anchor(Some(3), &now, OWN, &[]), Some(3));
  }

  #[test]
  fn below_a_window_that_was_just_put_back() {
    // The main window is not on the list yet
    let now = [window(2, 0, OTHER)];
    assert_eq!(anchor(Some(10), &now, OWN, &[10]), Some(10));
  }

  #[test]
  fn else_below_the_app_that_has_the_focus() {
    let now = [
      window(1, 25, OTHER),
      window(11, 0, OWN),
      window(2, 0, OTHER),
    ];
    // The window from before is gone
    assert_eq!(anchor(Some(5), &now, OWN, &[]), Some(2));
    // It was in front
    assert_eq!(anchor(None, &now, OWN, &[]), Some(2));
    // No other window at all
    assert_eq!(anchor(None, &[window(11, 0, OWN)], OWN, &[]), None);
  }
}

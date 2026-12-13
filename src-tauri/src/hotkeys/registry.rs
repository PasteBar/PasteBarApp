//! Which hotkeys are active. The system is behind a trait, so that this can be tested.

use std::collections::BTreeMap;

use serde::{Deserialize, Serialize};
use tauri_plugin_global_shortcut::Shortcut;

use super::Problem;

#[derive(Clone, Copy, Debug, Eq, Ord, PartialEq, PartialOrd, Deserialize, Serialize)]
#[serde(rename_all = "camelCase")]
pub enum HotkeyAction {
  ToggleWindows,
  QuickPaste,
  QuickClipPaste,
}

impl HotkeyAction {
  pub const ALL: [Self; 3] = [Self::ToggleWindows, Self::QuickPaste, Self::QuickClipPaste];

  pub fn setting_name(self) -> &'static str {
    match self {
      Self::ToggleWindows => "hotKeysShowHideMainAppWindow",
      Self::QuickPaste => "hotKeysShowHideQuickPasteWindow",
      Self::QuickClipPaste => "hotKeysShowHideQuickClipPasteWindow",
    }
  }
}

pub trait HotkeyBackend {
  fn register(&mut self, action: HotkeyAction, shortcut: Shortcut) -> Result<(), Problem>;
  fn unregister(&mut self, shortcut: Shortcut);
}

pub struct Registry<B> {
  backend: B,
  active: BTreeMap<HotkeyAction, Shortcut>,
  is_paused: bool,
}

impl<B: HotkeyBackend> Registry<B> {
  pub fn new(backend: B) -> Self {
    Self {
      backend,
      active: BTreeMap::new(),
      is_paused: false,
    }
  }

  /// When this fails, the old hotkey stays active: the new one is registered before the old one
  /// is released.
  pub fn change(&mut self, action: HotkeyAction, next: Option<Shortcut>) -> Result<(), Problem> {
    let previous = self.active.get(&action).copied();
    if previous == next {
      return Ok(());
    }
    if let Some(next) = next {
      let is_used = self
        .active
        .iter()
        .any(|(other, active)| *other != action && *active == next);
      if is_used {
        return Err(Problem::UsedByOtherHotkey);
      }
      self.backend.register(action, next)?;
    }
    if let Some(previous) = previous {
      self.backend.unregister(previous);
    }
    match next {
      Some(next) => self.active.insert(action, next),
      None => self.active.remove(&action),
    };
    Ok(())
  }

  /// Makes these the active hotkeys, and tries those again that did not work before. Returns the
  /// ones that do not work now.
  pub fn sync(
    &mut self,
    wanted: &[(HotkeyAction, Option<Shortcut>)],
  ) -> Vec<(HotkeyAction, Problem)> {
    // First release everything that changes, because two actions can swap their hotkeys
    for (action, shortcut) in wanted {
      if self.active.get(action) != shortcut.as_ref() {
        if let Some(previous) = self.active.remove(action) {
          self.backend.unregister(previous);
        }
      }
    }
    wanted
      .iter()
      .filter_map(|(action, shortcut)| {
        let problem = self.change(*action, *shortcut).err()?;
        Some((*action, problem))
      })
      .collect()
  }

  /// Releases all hotkeys, so that the page gets the keys while a new one is recorded.
  pub fn pause(&mut self) {
    for shortcut in std::mem::take(&mut self.active).into_values() {
      self.backend.unregister(shortcut);
    }
    self.is_paused = true;
  }

  /// The hotkeys are active again after the next sync.
  pub fn resume(&mut self) {
    self.is_paused = false;
  }

  pub fn is_paused(&self) -> bool {
    self.is_paused
  }
}

#[cfg(test)]
mod tests {
  use super::HotkeyAction::{QuickPaste, ToggleWindows};
  use super::*;

  #[derive(Default)]
  struct FakeBackend {
    calls: Vec<(&'static str, Shortcut)>,
    used_by_other_app: Option<Shortcut>,
  }

  impl HotkeyBackend for FakeBackend {
    fn register(&mut self, _action: HotkeyAction, shortcut: Shortcut) -> Result<(), Problem> {
      if self.used_by_other_app == Some(shortcut) {
        return Err(Problem::Unavailable);
      }
      self.calls.push(("register", shortcut));
      Ok(())
    }

    fn unregister(&mut self, shortcut: Shortcut) {
      self.calls.push(("release", shortcut));
    }
  }

  fn keys(text: &str) -> Shortcut {
    text.parse().unwrap()
  }

  fn registry() -> Registry<FakeBackend> {
    Registry::new(FakeBackend::default())
  }

  #[test]
  fn registers_the_new_hotkey_before_it_releases_the_old_one() {
    let mut registry = registry();
    let (first, second) = (keys("Ctrl+M"), keys("Ctrl+Shift+M"));
    registry.change(ToggleWindows, Some(first)).unwrap();
    registry.change(ToggleWindows, Some(second)).unwrap();
    registry.change(ToggleWindows, None).unwrap();
    assert_eq!(
      registry.backend.calls,
      [
        ("register", first),
        ("register", second),
        ("release", first),
        ("release", second),
      ]
    );
    assert!(registry.active.is_empty());
  }

  #[test]
  fn keeps_the_old_hotkey_when_another_app_uses_the_new_one() {
    let mut registry = registry();
    let (first, second) = (keys("Ctrl+M"), keys("Ctrl+X"));
    registry.change(ToggleWindows, Some(first)).unwrap();
    registry.backend.used_by_other_app = Some(second);
    assert_eq!(
      registry.change(ToggleWindows, Some(second)),
      Err(Problem::Unavailable)
    );
    assert_eq!(registry.active.get(&ToggleWindows), Some(&first));
    assert_eq!(registry.backend.calls, [("register", first)]);
  }

  #[test]
  fn does_not_use_one_hotkey_twice() {
    let mut registry = registry();
    registry
      .change(ToggleWindows, Some(keys("Ctrl+Alt+M")))
      .unwrap();
    assert_eq!(
      registry.change(QuickPaste, Some(keys("option+control+m"))),
      Err(Problem::UsedByOtherHotkey)
    );
    assert_eq!(registry.backend.calls.len(), 1);
  }

  #[test]
  fn does_nothing_when_the_hotkey_stays_the_same() {
    let mut registry = registry();
    registry
      .change(ToggleWindows, Some(keys("Ctrl+M")))
      .unwrap();
    registry
      .change(ToggleWindows, Some(keys("control+KeyM")))
      .unwrap();
    registry.sync(&[(ToggleWindows, Some(keys("Ctrl+M"))), (QuickPaste, None)]);
    assert_eq!(registry.backend.calls, [("register", keys("Ctrl+M"))]);
  }

  #[test]
  fn swaps_two_hotkeys() {
    let mut registry = registry();
    let (first, second) = (Some(keys("Ctrl+M")), Some(keys("Ctrl+Q")));
    let problems = registry.sync(&[(ToggleWindows, first), (QuickPaste, second)]);
    assert!(problems.is_empty());
    let problems = registry.sync(&[(ToggleWindows, second), (QuickPaste, first)]);
    assert!(problems.is_empty());
    assert_eq!(registry.active.get(&ToggleWindows).copied(), second);
    assert_eq!(registry.active.get(&QuickPaste).copied(), first);
  }

  #[test]
  fn reports_what_does_not_work_and_tries_it_again() {
    let mut registry = registry();
    let (first, second) = (keys("Ctrl+M"), keys("Ctrl+Q"));
    registry.backend.used_by_other_app = Some(first);
    let wanted = [(ToggleWindows, Some(first)), (QuickPaste, Some(second))];
    assert_eq!(
      registry.sync(&wanted),
      [(ToggleWindows, Problem::Unavailable)]
    );
    assert_eq!(registry.active.get(&QuickPaste), Some(&second));

    registry.backend.used_by_other_app = None;
    assert!(registry.sync(&wanted).is_empty());

    let twice = [(ToggleWindows, Some(first)), (QuickPaste, Some(first))];
    assert_eq!(
      registry.sync(&twice),
      [(QuickPaste, Problem::UsedByOtherHotkey)]
    );
  }

  #[test]
  fn releases_everything_while_paused() {
    let mut registry = registry();
    let wanted = [
      (ToggleWindows, Some(keys("Ctrl+M"))),
      (QuickPaste, Some(keys("Ctrl+Q"))),
    ];
    registry.sync(&wanted);
    registry.pause();
    registry.pause();
    assert!(registry.is_paused());
    assert!(registry.active.is_empty());
    assert_eq!(registry.backend.calls.len(), 4);

    registry.resume();
    assert!(registry.sync(&wanted).is_empty());
    assert_eq!(registry.active.len(), 2);
  }
}

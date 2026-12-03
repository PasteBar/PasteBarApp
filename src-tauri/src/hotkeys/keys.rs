//! Reads, checks and names hotkeys.
//!
//! They are saved as in earlier versions, for example "Ctrl+Shift+V", so that these can still
//! read them.

use serde::Deserialize;
use tauri_plugin_global_shortcut::{Code, Modifiers, Shortcut};

use super::Problem;

/// Other names that can be saved, but that the parser does not know
const MODIFIER_NAMES: [(&str, &str); 4] = [
  ("META", "Super"),
  ("WIN", "Super"),
  ("WINDOWS", "Super"),
  ("OPT", "Alt"),
];

/// Not possible for a typed character such as "√", which earlier versions could save.
pub fn parse(text: &str) -> Option<Shortcut> {
  let tokens: Vec<&str> = text
    .split('+')
    .map(str::trim)
    .map(|token| {
      MODIFIER_NAMES
        .iter()
        .find(|(name, _)| token.eq_ignore_ascii_case(name))
        .map_or(token, |(_, replacement)| replacement)
    })
    .collect();
  tokens.join("+").parse().ok()
}

/// The keys of a keyboard event in the page
#[derive(Debug, Default, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct RecordedKeys {
  pub ctrl: bool,
  pub shift: bool,
  pub alt: bool,
  pub meta: bool,
  /// The place of the key on the keyboard
  pub code: String,
  /// The key that Windows sees, which depends on the layout
  pub key_code: u32,
}

impl RecordedKeys {
  /// None for a key that cannot be a hotkey
  pub fn to_shortcut(&self) -> Option<Shortcut> {
    // Windows registers the key with this name on the layout of the user, and macOS the place.
    // On a French keyboard, the key next to Tab is A for Windows and KeyQ for macOS.
    // A text input method hides the key from the page, but not its place.
    let is_hidden = matches!(self.key_code, 0 | 229);
    let key = if cfg!(target_os = "windows") && !is_hidden {
      code_of_windows_key(self.key_code)?
    } else {
      self.code.parse::<Code>().ok()?
    };
    if !is_supported(key) {
      return None;
    }

    let mut modifiers = Modifiers::empty();
    modifiers.set(Modifiers::CONTROL, self.ctrl);
    modifiers.set(Modifiers::SHIFT, self.shift);
    modifiers.set(Modifiers::ALT, self.alt);
    modifiers.set(Modifiers::SUPER, self.meta);
    Some(Shortcut::new(Some(modifiers), key))
  }
}

/// Media keys are left out. They belong to the player, and need more permissions on macOS.
fn is_supported(key: Code) -> bool {
  let name = key.to_string();
  let is_lock = matches!(key, Code::CapsLock | Code::NumLock | Code::ScrollLock);
  let is_media = name.starts_with("Media") || name.starts_with("Audio");
  // The same key must come back from the saved text
  !is_lock && !is_media && parse(&key_to_text(key)).map(|shortcut| shortcut.key) == Some(key)
}

const PUNCTUATION: [(Code, u32, &str); 11] = [
  (Code::Semicolon, 0xBA, ";"),
  (Code::Equal, 0xBB, "="),
  (Code::Comma, 0xBC, ","),
  (Code::Minus, 0xBD, "-"),
  (Code::Period, 0xBE, "."),
  (Code::Slash, 0xBF, "/"),
  (Code::Backquote, 0xC0, "`"),
  (Code::BracketLeft, 0xDB, "["),
  (Code::Backslash, 0xDC, "\\"),
  (Code::BracketRight, 0xDD, "]"),
  (Code::Quote, 0xDE, "'"),
];

const NAMED_WINDOWS_KEYS: [(u32, Code); 22] = [
  (0x08, Code::Backspace),
  (0x09, Code::Tab),
  (0x0D, Code::Enter),
  (0x13, Code::Pause),
  (0x1B, Code::Escape),
  (0x20, Code::Space),
  (0x21, Code::PageUp),
  (0x22, Code::PageDown),
  (0x23, Code::End),
  (0x24, Code::Home),
  (0x25, Code::ArrowLeft),
  (0x26, Code::ArrowUp),
  (0x27, Code::ArrowRight),
  (0x28, Code::ArrowDown),
  (0x2C, Code::PrintScreen),
  (0x2D, Code::Insert),
  (0x2E, Code::Delete),
  (0x6A, Code::NumpadMultiply),
  (0x6B, Code::NumpadAdd),
  (0x6D, Code::NumpadSubtract),
  (0x6E, Code::NumpadDecimal),
  (0x6F, Code::NumpadDivide),
];

fn code_of_windows_key(key: u32) -> Option<Code> {
  let name = match key {
    0x30..=0x39 => format!("Digit{}", key - 0x30),
    0x41..=0x5A => format!("Key{}", char::from_u32(key)?),
    0x60..=0x69 => format!("Numpad{}", key - 0x60),
    0x70..=0x87 => format!("F{}", key - 0x70 + 1),
    _ => {
      return PUNCTUATION
        .iter()
        .map(|(code, windows_key, _)| (*windows_key, *code))
        .chain(NAMED_WINDOWS_KEYS)
        .find(|(windows_key, _)| *windows_key == key)
        .map(|(_, code)| code)
    }
  };
  name.parse().ok()
}

fn is_function_key(key: Code) -> bool {
  key
    .to_string()
    .strip_prefix('F')
    .is_some_and(|number| number.parse::<u8>().is_ok())
}

/// Not for hotkeys that are already saved. They stay as they are.
pub fn check(shortcut: &Shortcut) -> Result<(), Problem> {
  let modifiers = shortcut.mods;

  // Shift alone is for typing
  if (modifiers - Modifiers::SHIFT).is_empty() && !is_function_key(shortcut.key) {
    return Err(Problem::NeedsModifier);
  }

  // Every app needs these, and PasteBar itself pastes with one of them
  let is_editing = matches!(
    shortcut.key,
    Code::KeyA | Code::KeyC | Code::KeyV | Code::KeyX | Code::KeyZ
  ) && (modifiers == Modifiers::CONTROL
    || (cfg!(target_os = "macos") && modifiers == Modifiers::SUPER));

  let is_for_the_system = if cfg!(target_os = "macos") {
    modifiers == Modifiers::SUPER && matches!(shortcut.key, Code::KeyQ | Code::KeyW | Code::Tab)
  } else {
    modifiers == Modifiers::ALT && matches!(shortcut.key, Code::F4 | Code::Tab)
  };

  if is_editing || is_for_the_system {
    Err(Problem::Reserved)
  } else {
    Ok(())
  }
}

fn key_to_text(key: Code) -> String {
  // Earlier versions take "\" for another key
  let punctuation = PUNCTUATION
    .iter()
    .find(|(code, ..)| *code == key && *code != Code::Backslash);
  if let Some((_, _, character)) = punctuation {
    return character.to_string();
  }
  let name = key.to_string();
  name
    .strip_prefix("Key")
    .or(name.strip_prefix("Digit"))
    .unwrap_or(&name)
    .to_string()
}

fn modifier_names<'a>(shortcut: &Shortcut, names: [(Modifiers, &'a str); 4]) -> Vec<&'a str> {
  names
    .into_iter()
    .filter(|(modifier, _)| shortcut.mods.contains(*modifier))
    .map(|(_, name)| name)
    .collect()
}

/// For the settings
pub fn to_text(shortcut: &Shortcut) -> String {
  let names = [
    (Modifiers::CONTROL, "Ctrl"),
    (Modifiers::SHIFT, "Shift"),
    (Modifiers::ALT, "Alt"),
    (Modifiers::SUPER, "Cmd"),
  ];
  let key = key_to_text(shortcut.key);
  let mut tokens = modifier_names(shortcut, names);
  tokens.push(&key);
  tokens.join("+")
}

/// For the user
pub fn to_label(shortcut: &Shortcut) -> String {
  let key = key_label(shortcut.key);
  if cfg!(target_os = "macos") {
    let names = [
      (Modifiers::CONTROL, "⌃"),
      (Modifiers::ALT, "⌥"),
      (Modifiers::SHIFT, "⇧"),
      (Modifiers::SUPER, "⌘"),
    ];
    return modifier_names(shortcut, names).concat() + &key;
  }

  let names = [
    (Modifiers::CONTROL, "Ctrl"),
    (Modifiers::SHIFT, "Shift"),
    (Modifiers::ALT, "Alt"),
    (Modifiers::SUPER, "Win"),
  ];
  let mut tokens = modifier_names(shortcut, names);
  tokens.push(&key);
  tokens.join("+")
}

fn key_label(key: Code) -> String {
  let name = match key {
    Code::ArrowLeft => "←",
    Code::ArrowUp => "↑",
    Code::ArrowRight => "→",
    Code::ArrowDown => "↓",
    Code::PageUp => "Page Up",
    Code::PageDown => "Page Down",
    Code::PrintScreen => "Print Screen",
    Code::NumpadAdd => "Num +",
    Code::NumpadSubtract => "Num -",
    Code::NumpadMultiply => "Num *",
    Code::NumpadDivide => "Num /",
    Code::NumpadDecimal => "Num .",
    _ => {
      return match PUNCTUATION.iter().find(|(code, ..)| *code == key) {
        Some((_, windows_key, character)) => {
          label_on_layout(*windows_key).unwrap_or_else(|| character.to_string())
        }
        None => key_to_text(key).replace("Numpad", "Num "),
      }
    }
  };
  name.to_string()
}

/// What is printed on the key, for example "ù" on a French keyboard
#[cfg(target_os = "windows")]
fn label_on_layout(windows_key: u32) -> Option<String> {
  use winapi::um::winuser::{MapVirtualKeyW, MAPVK_VK_TO_CHAR};

  // The highest bit is set for a key that puts an accent on the next letter
  let character = unsafe { MapVirtualKeyW(windows_key, MAPVK_VK_TO_CHAR) } & 0x7FFF_FFFF;
  char::from_u32(character)
    .filter(|character| !character.is_control() && !character.is_whitespace())
    .map(|character| character.to_uppercase().to_string())
}

#[cfg(not(target_os = "windows"))]
fn label_on_layout(_windows_key: u32) -> Option<String> {
  None
}

#[cfg(test)]
mod tests {
  use super::*;

  fn text(saved: &str) -> Option<String> {
    parse(saved).map(|shortcut| to_text(&shortcut))
  }

  #[test]
  fn reads_what_earlier_versions_saved() {
    for (saved, expected) in [
      ("Ctrl+Shift+V", "Ctrl+Shift+V"),
      ("Cmd+Ctrl+V", "Ctrl+Cmd+V"),
      ("control+option+v", "Ctrl+Alt+V"),
      ("Meta+Shift+P", "Shift+Cmd+P"),
      ("Win+Alt+1", "Alt+Cmd+1"),
      ("Ctrl + Alt + Space", "Ctrl+Alt+Space"),
      ("Ctrl+ArrowUp", "Ctrl+ArrowUp"),
      ("Ctrl+PageDown", "Ctrl+PageDown"),
      ("Alt+,", "Alt+,"),
      ("Ctrl+`", "Ctrl+`"),
      ("Ctrl+\\", "Ctrl+Backslash"),
      ("Ctrl+F12", "Ctrl+F12"),
      ("F9", "F9"),
      ("Ctrl+Numpad5", "Ctrl+Numpad5"),
    ] {
      assert_eq!(text(saved).as_deref(), Some(expected), "{saved}");
    }
    let expected = if cfg!(target_os = "macos") {
      "Cmd+V"
    } else {
      "Ctrl+V"
    };
    assert_eq!(text("CmdOrCtrl+V").as_deref(), Some(expected));
  }

  #[test]
  fn does_not_read_typed_characters() {
    for saved in [
      "Alt+√",
      "Ctrl+Ù",
      "Ctrl++",
      "Ctrl+Shift+!",
      "Ctrl+Shift",
      "Ctrl",
      "",
    ] {
      assert_eq!(text(saved), None, "{saved}");
    }
  }

  #[test]
  fn saves_keys_so_that_they_can_be_read_again() {
    let mut count = 0;
    for key in (0x08..=0xFF).filter_map(code_of_windows_key) {
      let shortcut = Shortcut::new(Some(Modifiers::CONTROL | Modifiers::ALT), key);
      assert_eq!(parse(&to_text(&shortcut)), Some(shortcut), "{key}");
      assert!(!to_label(&shortcut).is_empty());
      count += 1;
    }
    assert!(count > 95, "{count}");
  }

  fn record(code: &str, key_code: u32) -> Option<String> {
    RecordedKeys {
      ctrl: true,
      alt: true,
      code: code.to_string(),
      key_code,
      ..Default::default()
    }
    .to_shortcut()
    .map(|shortcut| to_text(&shortcut))
  }

  #[test]
  fn records_keys() {
    assert_eq!(record("KeyV", 86).as_deref(), Some("Ctrl+Alt+V"));
    assert_eq!(record("F11", 122).as_deref(), Some("Ctrl+Alt+F11"));
    // With a text input method
    assert_eq!(record("KeyV", 229).as_deref(), Some("Ctrl+Alt+V"));
    assert_eq!(record("AudioVolumeUp", 175), None);
    assert_eq!(record("CapsLock", 20), None);
    assert_eq!(record("", 0), None);
  }

  #[test]
  #[cfg(target_os = "windows")]
  fn records_the_key_that_windows_will_register() {
    // The keys with A and ù on a French keyboard
    assert_eq!(record("KeyQ", 65).as_deref(), Some("Ctrl+Alt+A"));
    assert_eq!(record("Quote", 192).as_deref(), Some("Ctrl+Alt+`"));
  }

  #[test]
  #[cfg(target_os = "macos")]
  fn records_the_place_of_the_key() {
    assert_eq!(record("KeyQ", 65).as_deref(), Some("Ctrl+Alt+Q"));
    assert_eq!(record("KeyV", 8730).as_deref(), Some("Ctrl+Alt+V"));
  }

  #[test]
  fn refuses_hotkeys_that_break_other_apps() {
    let check = |text: &str| check(&parse(text).unwrap());
    for text in ["Ctrl+V", "Ctrl+C", "Ctrl+X", "Ctrl+A", "Ctrl+Z"] {
      assert_eq!(check(text), Err(Problem::Reserved), "{text}");
    }
    for text in ["V", "Shift+V", "Shift+1", "Space", "Shift+Enter"] {
      assert_eq!(check(text), Err(Problem::NeedsModifier), "{text}");
    }
    for text in [
      "Ctrl+Shift+V",
      "Alt+V",
      "Ctrl+Alt+C",
      "Cmd+Ctrl+V",
      "F9",
      "Shift+F9",
      "Ctrl+Space",
    ] {
      assert_eq!(check(text), Ok(()), "{text}");
    }
    let system = if cfg!(target_os = "macos") {
      ["Cmd+Q", "Cmd+V"]
    } else {
      ["Alt+F4", "Alt+Tab"]
    };
    for text in system {
      assert_eq!(check(text), Err(Problem::Reserved), "{text}");
    }
  }

  #[test]
  fn names_keys() {
    let label = |text: &str| to_label(&parse(text).unwrap());
    if cfg!(target_os = "macos") {
      assert_eq!(label("Cmd+Shift+V"), "⇧⌘V");
      assert_eq!(label("Alt+Ctrl+ArrowUp"), "⌃⌥↑");
    } else {
      assert_eq!(label("Cmd+Shift+V"), "Shift+Win+V");
      assert_eq!(label("Alt+Ctrl+ArrowUp"), "Ctrl+Alt+↑");
      assert_eq!(label("Ctrl+Numpad5"), "Ctrl+Num 5");
    }
  }
}

//! Keys on X11, with the XTest extension.

use std::error::Error as StdError;
use std::thread::sleep;
use std::time::Duration;

use x11rb::connection::Connection;
use x11rb::protocol::xproto::{ConnectionExt as _, Keycode, KEY_PRESS_EVENT, KEY_RELEASE_EVENT};
use x11rb::protocol::xtest::ConnectionExt as _;
use x11rb::rust_connection::RustConnection;

use crate::keys::Key;
use crate::Error;

type Result<T> = std::result::Result<T, Box<dyn StdError>>;

/// How long the keys stay down, because some apps miss shorter ones
const HOLD_TIME: Duration = Duration::from_millis(20);

/// X11 counts the keys from 8.
const X11_CODE_OFFSET: u8 = 8;

/// The rows of the modifier map that lock: Caps Lock is on or off, not held. Num Lock is one of the
/// others, and is found by its key.
const LOCK_ROW: usize = 1;
const NUM_LOCK_KEYSYM: u32 = 0xff7f;

pub fn is_available() -> bool {
  connect().is_ok()
}

pub fn press(keys: &[Key]) -> std::result::Result<(), Error> {
  try_press(keys).map_err(|e| {
    eprintln!("Failed to press a key with XTest: {}", e);
    Error::Failed
  })
}

/// Also on Wayland, where Xwayland knows the layouts. Without it the answer is no.
pub fn first_layout_lacks(key: &Key) -> bool {
  connect()
    .and_then(|(connection, _)| Layout::read(&connection))
    .is_ok_and(|layout| layout.find(key).is_none())
}

fn connect() -> Result<(RustConnection, u32)> {
  let (connection, screen) = x11rb::connect(None)?;
  connection.xtest_get_version(2, 2)?.reply()?;
  let root = connection.setup().roots[screen].root;
  Ok((connection, root))
}

fn try_press(keys: &[Key]) -> Result<()> {
  let (connection, root) = connect()?;
  let layout = Layout::read(&connection)?;
  let send = |kind: u8, code: Keycode| -> Result<()> {
    connection
      .xtest_fake_input(kind, code, x11rb::CURRENT_TIME, root, 0, 0, 0)?
      .check()?;
    Ok(())
  };

  // The user can still hold the keys of the hotkey, and the app would get Ctrl+Shift+V
  let pressed = connection.query_keymap()?.reply()?.keys;
  for code in layout.held_modifiers(&pressed) {
    send(KEY_RELEASE_EVENT, code)?;
  }

  let codes: Vec<Keycode> = keys.iter().map(|key| layout.code_of(key)).collect();
  let mut result = Ok(());
  let mut down = 0;
  for code in &codes {
    result = send(KEY_PRESS_EVENT, *code);
    if result.is_err() {
      break;
    }
    down += 1;
  }
  sleep(HOLD_TIME);
  // Also after an error, so that no key stays down
  for code in codes[..down].iter().rev() {
    result = send(KEY_RELEASE_EVENT, *code).and(result);
  }
  connection.flush()?;
  result
}

struct Layout {
  first_code: Keycode,
  keysyms_per_code: usize,
  keysyms: Vec<u32>,
  /// 8 rows, one for each modifier
  modifiers: Vec<Keycode>,
}

impl Layout {
  fn read(connection: &RustConnection) -> Result<Self> {
    let setup = connection.setup();
    let (first, last) = (setup.min_keycode, setup.max_keycode);
    let mapping = connection
      .get_keyboard_mapping(first, last - first + 1)?
      .reply()?;
    let modifiers = connection.get_modifier_mapping()?.reply()?;
    Ok(Self {
      first_code: first,
      keysyms_per_code: mapping.keysyms_per_keycode.into(),
      keysyms: mapping.keysyms,
      modifiers: modifiers.keycodes,
    })
  }

  fn keysyms_of(&self, code: Keycode) -> &[u32] {
    let start = usize::from(code.saturating_sub(self.first_code)) * self.keysyms_per_code;
    self
      .keysyms
      .get(start..start + self.keysyms_per_code)
      .unwrap_or_default()
  }

  /// The place depends on the layout: on Dvorak, V is where a US keyboard has the period. A layout
  /// without Latin letters, such as Russian, has none, and apps then go by the place of a US keyboard.
  fn code_of(&self, key: &Key) -> Keycode {
    self.find(key).unwrap_or(key.code + X11_CODE_OFFSET)
  }

  fn find(&self, key: &Key) -> Option<Keycode> {
    self
      .keysyms
      .chunks(self.keysyms_per_code.max(1))
      .position(|keysyms| keysyms.first() == Some(&key.keysym))
      .map(|index| self.first_code + index as u8)
  }

  fn held_modifiers(&self, pressed: &[u8; 32]) -> Vec<Keycode> {
    let is_pressed = |code: Keycode| pressed[usize::from(code / 8)] & (1 << (code % 8)) != 0;
    let row_length = (self.modifiers.len() / 8).max(1);
    self
      .modifiers
      .chunks(row_length)
      .enumerate()
      .filter(|(row, _)| *row != LOCK_ROW)
      .flat_map(|(_, codes)| codes.iter().copied())
      .filter(|code| *code != 0 && is_pressed(*code))
      .filter(|code| !self.keysyms_of(*code).contains(&NUM_LOCK_KEYSYM))
      .collect()
  }
}

#[cfg(test)]
mod tests {
  use super::*;
  use crate::keys;

  /// Keys 8 to 255, with these keysyms
  fn layout(keysyms: &[(Keycode, u32)], modifiers: &[(usize, Keycode)]) -> Layout {
    let mut all = vec![0; 248];
    for (code, keysym) in keysyms {
      all[usize::from(code - 8)] = *keysym;
    }
    let mut rows = vec![0; 8];
    for (row, code) in modifiers {
      rows[*row] = *code;
    }
    Layout {
      first_code: 8,
      keysyms_per_code: 1,
      keysyms: all,
      modifiers: rows,
    }
  }

  fn pressed(codes: &[Keycode]) -> [u8; 32] {
    let mut keys = [0; 32];
    for code in codes {
      keys[usize::from(code / 8)] |= 1 << (code % 8);
    }
    keys
  }

  #[test]
  fn finds_v_where_the_layout_has_it() {
    assert_eq!(layout(&[(55, 0x76)], &[]).code_of(&keys::V), 55);
    // Dvorak
    assert_eq!(layout(&[(60, 0x76), (55, 0x6b)], &[]).code_of(&keys::V), 60);
  }

  #[test]
  fn uses_the_place_of_v_on_a_layout_without_it() {
    // Russian: "м" is there
    assert_eq!(layout(&[(55, 0x6cd)], &[]).code_of(&keys::V), 55);
  }

  #[test]
  fn releases_held_modifiers_but_not_locks() {
    let layout = layout(
      &[
        (50, 0xffe1),
        (66, 0xffe5),
        (77, NUM_LOCK_KEYSYM),
        (64, 0xffe9),
      ],
      &[(0, 50), (1, 66), (3, 64), (4, 77)],
    );
    let all = pressed(&[50, 66, 64, 77]);
    assert_eq!(layout.held_modifiers(&all), [50, 64]);
    assert!(layout.held_modifiers(&pressed(&[])).is_empty());
  }
}

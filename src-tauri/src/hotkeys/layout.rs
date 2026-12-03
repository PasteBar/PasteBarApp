//! What is printed on a key, for example "ù" on a French keyboard. Must be asked on the main
//! thread: Windows has a layout for each thread, and macOS allows nothing else.

use tauri_plugin_global_shortcut::Code;

/// Windows registers a key by its name there, which is the same on all layouts for letters and
/// digits, and macOS by its place.
pub fn label(key: Code) -> Option<String> {
  // Tests do not run on the main thread
  if cfg!(all(test, target_os = "macos")) {
    return None;
  }
  let character = character(key)?;
  (!character.is_control() && !character.is_whitespace())
    .then(|| character.to_uppercase().to_string())
}

#[cfg(target_os = "windows")]
fn character(key: Code) -> Option<char> {
  use winapi::um::winuser::{MapVirtualKeyW, MAPVK_VK_TO_CHAR};

  let windows_key = super::keys::windows_key_of_punctuation(key)?;
  // The highest bit is set for a key that puts an accent on the next letter
  char::from_u32(unsafe { MapVirtualKeyW(windows_key, MAPVK_VK_TO_CHAR) } & 0x7FFF_FFFF)
}

#[cfg(target_os = "macos")]
fn character(key: Code) -> Option<char> {
  use std::ffi::c_void;

  const DISPLAY: u16 = 3;
  const NO_DEAD_KEYS: u32 = 1;

  #[link(name = "Carbon", kind = "framework")]
  extern "C" {
    static kTISPropertyUnicodeKeyLayoutData: *const c_void;
    // The one for Latin letters, because shortcuts have these also with a Cyrillic layout
    fn TISCopyCurrentASCIICapableKeyboardLayoutInputSource() -> *const c_void;
    fn TISGetInputSourceProperty(source: *const c_void, property: *const c_void) -> *const c_void;
    fn LMGetKbdType() -> u8;
    fn UCKeyTranslate(
      layout: *const u8,
      key: u16,
      action: u16,
      modifiers: u32,
      keyboard: u32,
      options: u32,
      dead_key_state: *mut u32,
      max_length: usize,
      length: *mut usize,
      text: *mut u16,
    ) -> i32;
  }

  #[link(name = "CoreFoundation", kind = "framework")]
  extern "C" {
    fn CFDataGetBytePtr(data: *const c_void) -> *const u8;
    fn CFRelease(object: *const c_void);
  }

  let key = mac_key(key)?;
  let mut text = [0u16; 4];
  let mut length = 0usize;
  let mut dead_key_state = 0u32;

  unsafe {
    let source = TISCopyCurrentASCIICapableKeyboardLayoutInputSource();
    if source.is_null() {
      return None;
    }
    // Belongs to the source
    let layout = TISGetInputSourceProperty(source, kTISPropertyUnicodeKeyLayoutData);
    let mut status = -1;
    if !layout.is_null() {
      status = UCKeyTranslate(
        CFDataGetBytePtr(layout),
        key,
        DISPLAY,
        0,
        LMGetKbdType() as u32,
        NO_DEAD_KEYS,
        &mut dead_key_state,
        text.len(),
        &mut length,
        text.as_mut_ptr(),
      );
    }
    CFRelease(source);
    if status != 0 {
      return None;
    }
  }

  char::decode_utf16(text.iter().take(length).copied())
    .next()?
    .ok()
}

#[cfg(not(any(target_os = "windows", target_os = "macos")))]
fn character(_key: Code) -> Option<char> {
  None
}

/// The places of the keys that depend on the layout. Without the digits: some layouts need Shift
/// for them, but people know the keys by them.
#[cfg(target_os = "macos")]
fn mac_key(key: Code) -> Option<u16> {
  Some(match key {
    Code::KeyA => 0x00,
    Code::KeyS => 0x01,
    Code::KeyD => 0x02,
    Code::KeyF => 0x03,
    Code::KeyH => 0x04,
    Code::KeyG => 0x05,
    Code::KeyZ => 0x06,
    Code::KeyX => 0x07,
    Code::KeyC => 0x08,
    Code::KeyV => 0x09,
    Code::KeyB => 0x0B,
    Code::KeyQ => 0x0C,
    Code::KeyW => 0x0D,
    Code::KeyE => 0x0E,
    Code::KeyR => 0x0F,
    Code::KeyY => 0x10,
    Code::KeyT => 0x11,
    Code::Equal => 0x18,
    Code::Minus => 0x1B,
    Code::BracketRight => 0x1E,
    Code::KeyO => 0x1F,
    Code::KeyU => 0x20,
    Code::BracketLeft => 0x21,
    Code::KeyI => 0x22,
    Code::KeyP => 0x23,
    Code::KeyL => 0x25,
    Code::KeyJ => 0x26,
    Code::Quote => 0x27,
    Code::KeyK => 0x28,
    Code::Semicolon => 0x29,
    Code::Backslash => 0x2A,
    Code::Comma => 0x2B,
    Code::Slash => 0x2C,
    Code::KeyN => 0x2D,
    Code::KeyM => 0x2E,
    Code::Period => 0x2F,
    Code::Backquote => 0x32,
    _ => return None,
  })
}

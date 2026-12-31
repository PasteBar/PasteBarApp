/// A key by its character or name (keysym), and by its place on the keyboard (Linux key code)
#[derive(Clone, Copy, Debug, Eq, PartialEq)]
pub struct Key {
  pub keysym: u32,
  pub code: u8,
}

pub const CONTROL: Key = Key {
  keysym: 0xffe3,
  code: 29,
};
pub const V: Key = Key {
  keysym: 0x76,
  code: 47,
};
pub const ENTER: Key = Key {
  keysym: 0xff0d,
  code: 28,
};
pub const TAB: Key = Key {
  keysym: 0xff09,
  code: 15,
};
pub const SPACE: Key = Key {
  keysym: 0x20,
  code: 57,
};

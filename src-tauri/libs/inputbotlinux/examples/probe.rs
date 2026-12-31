//! For `checks/run.sh`: does the steps given as arguments, one after the other, and prints the answers.
//! A number waits that many milliseconds. The permission is kept in the file `TOKEN`.

#[cfg(target_os = "linux")]
fn main() {
  use inputbotlinux::{access, ask_for_access, init, try_paste, KeybdKey::VKey};
  use std::{env, thread, time::Duration};

  let token_file = env::var_os("TOKEN").expect("TOKEN is not set");
  init(token_file.into(), "app.anothervision.pasteBar");
  for step in env::args().skip(1) {
    match step.as_str() {
      "access" => println!("access={:?}", access()),
      "ask" => println!("ask={:?}", ask_for_access(None)),
      "paste" => println!("paste={:?}", try_paste()),
      "space" => VKey.press_space(),
      // As PasteBar fills in a form
      "form" => {
        VKey.press_paste();
        VKey.press_tab();
        VKey.press_paste();
        VKey.press_enter();
      }
      // While it waits, the next step goes on
      "background-paste" => {
        thread::spawn(|| println!("background-paste={:?}", try_paste()));
        thread::sleep(Duration::from_millis(100));
      }
      wait => thread::sleep(Duration::from_millis(wait.parse().expect("unknown step"))),
    }
  }
}

#[cfg(not(target_os = "linux"))]
fn main() {}

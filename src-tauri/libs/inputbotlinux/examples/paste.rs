//! Tries it without PasteBar: `paste access`, `paste ask`, or `paste` and click into another app within
//! 3 seconds.

#[cfg(target_os = "linux")]
fn main() {
  // Only the user can read this folder. It is emptied at logout, and then the desktop asks again.
  let folder = std::env::var_os("XDG_RUNTIME_DIR").map_or_else(std::env::temp_dir, Into::into);
  let token_file = folder.join("inputbotlinux-example/token");
  inputbotlinux::init(token_file, "app.anothervision.pasteBar");
  match std::env::args().nth(1).as_deref() {
    Some("access") => println!("{:?}", inputbotlinux::access()),
    Some("ask") => println!("{:?}", inputbotlinux::ask_for_access(None)),
    _ => {
      let wait = std::env::var("WAIT_MS").ok().and_then(|ms| ms.parse().ok());
      std::thread::sleep(std::time::Duration::from_millis(wait.unwrap_or(3000)));
      let started_at = std::time::Instant::now();
      println!(
        "{:?} in {:?}",
        inputbotlinux::try_paste(),
        started_at.elapsed()
      );
    }
  }
}

#[cfg(not(target_os = "linux"))]
fn main() {}

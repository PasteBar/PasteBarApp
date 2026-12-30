//! Portable mode on Windows: with a folder "pastebar-data" next to PasteBar.exe, everything that
//! PasteBar saves is in it, and nothing in AppData.

use std::path::{Path, PathBuf};

use once_cell::sync::OnceCell;
use tauri::{Manager, WebviewWindowBuilder, Wry};

use crate::db;
use crate::services::data_folder_service;
use crate::services::user_settings_service::load_user_config_from;

const FOLDER: &str = "pastebar-data";

/// The installer puts it next to PasteBar.exe
const UNINSTALLER: &str = "uninstall.exe";

/// macOS can start a downloaded app from another, read-only folder, and files inside of the app
/// break its signature.
const IS_SUPPORTED: bool = cfg!(target_os = "windows");

/// Made by PasteBar in the folder, but only in portable mode
const PORTABLE_FILES: [&str; 3] = ["logs", "webview", window_state::STATE_FILENAME];

static DATA_DIR: OnceCell<Option<PathBuf>> = OnceCell::new();

/// Decides once whether PasteBar is portable, before it reads or saves anything.
pub fn init(identifier: &str) {
  let _ = DATA_DIR.set(if IS_SUPPORTED {
    std::env::current_exe()
      .ok()
      .and_then(|exe| find_data_dir(&exe))
      .filter(|data_dir| {
        dirs::data_dir().is_none_or(|dir| !is_old_copy(data_dir, &dir.join(identifier)))
      })
  } else {
    None
  });
}

/// The folder with all data, only in portable mode. It stays the same until PasteBar ends.
pub fn data_dir() -> Option<&'static Path> {
  DATA_DIR.get()?.as_deref()
}

pub fn is_on() -> bool {
  data_dir().is_some()
}

/// An installed PasteBar is not portable: someone can have chosen such a folder for its data.
fn find_data_dir(exe: &Path) -> Option<PathBuf> {
  let program_dir = exe.parent()?;
  let data_dir = program_dir.join(FOLDER);
  (data_dir.is_dir() && !program_dir.join(UNINSTALLER).exists()).then_some(data_dir)
}

/// Such a folder can be a custom data folder that is no longer used: the settings make one with this
/// name, and leave it there when the user goes back to the default one. Its old data must not come back
/// instead of the data that PasteBar uses on this computer.
fn is_old_copy(data_dir: &Path, app_data_dir: &Path) -> bool {
  let is_new = !data_dir.join(db::DB_NAME).exists();
  let was_portable = PORTABLE_FILES.iter().any(|name| data_dir.join(name).exists());
  if is_new || was_portable {
    return false;
  }
  match load_user_config_from(&app_data_dir.join(db::CONFIG_NAME)).custom_db_path {
    Some(custom_dir) => {
      let custom_dir = PathBuf::from(custom_dir);
      custom_dir != data_dir && custom_dir.canonicalize().ok() != data_dir.canonicalize().ok()
    }
    None => app_data_dir.join(db::DB_NAME).exists(),
  }
}

/// WebView2 keeps the theme, the layout and its cache in a folder of its own.
pub fn with_webview_dir<'a, M: Manager<Wry>>(
  builder: WebviewWindowBuilder<'a, Wry, M>,
) -> WebviewWindowBuilder<'a, Wry, M> {
  match data_dir() {
    Some(dir) => builder.data_directory(dir.join("webview")),
    None => builder,
  }
}

/// Before the database is opened. The first time, it offers to copy the data that PasteBar has on
/// this computer. The error is for the user.
pub fn prepare(data_dir: &Path, app_data_dir: &Path) -> Result<(), String> {
  prepare_with(data_dir, app_data_dir, ask)
}

fn prepare_with(
  data_dir: &Path,
  app_data_dir: &Path,
  ask: impl FnOnce(&str) -> bool,
) -> Result<(), String> {
  tempfile::NamedTempFile::new_in(data_dir).map_err(|e| {
    format!(
      "PasteBar cannot write to its data folder {}: {}",
      data_dir.display(),
      e
    )
  })?;

  let Some(from) = data_to_copy(data_dir, app_data_dir) else {
    return Ok(());
  };
  let is_copy = ask(&format!(
    "PasteBar is in portable mode and saves its data in\n{}\n\nCopy your clips, history and settings from this computer into it?\n{}\n\nThe data on this computer is not changed. With No, PasteBar starts empty.",
    data_dir.display(),
    db::adjust_canonicalization(&from)
  ));
  if is_copy {
    data_folder_service::copy_data(&from, data_dir, db::DB_NAME)?;
  }
  Ok(())
}

/// None when the portable folder is used already, or when there is nothing to copy.
fn data_to_copy(data_dir: &Path, app_data_dir: &Path) -> Option<PathBuf> {
  if data_dir.join(db::DB_NAME).exists() {
    return None;
  }
  let config = load_user_config_from(&app_data_dir.join(db::CONFIG_NAME));
  let from = config
    .custom_db_path
    .map(PathBuf::from)
    .unwrap_or_else(|| app_data_dir.to_path_buf());
  from.join(db::DB_NAME).is_file().then_some(from)
}

/// Before there is a window, and before the language of the user is known.
pub fn ask(question: &str) -> bool {
  rfd::MessageDialog::new()
    .set_level(rfd::MessageLevel::Info)
    .set_title("PasteBar")
    .set_description(question)
    .set_buttons(rfd::MessageButtons::YesNo)
    .show()
    == rfd::MessageDialogResult::Yes
}

#[cfg(test)]
mod tests {
  use super::*;
  use std::fs;

  fn folders() -> (tempfile::TempDir, PathBuf, PathBuf) {
    let dir = tempfile::tempdir().unwrap();
    let (data, app_data) = (dir.path().join(FOLDER), dir.path().join("AppData"));
    fs::create_dir_all(&data).unwrap();
    fs::create_dir_all(&app_data).unwrap();
    (dir, data, app_data)
  }

  #[test]
  fn is_portable_only_with_the_folder_and_without_the_uninstaller() {
    let dir = tempfile::tempdir().unwrap();
    let exe = dir.path().join("PasteBar.exe");
    let data = dir.path().join(FOLDER);
    assert_eq!(find_data_dir(&exe), None);

    fs::write(&data, "a file").unwrap();
    assert_eq!(find_data_dir(&exe), None);

    fs::remove_file(&data).unwrap();
    fs::create_dir(&data).unwrap();
    assert_eq!(find_data_dir(&exe), Some(data));

    fs::write(dir.path().join(UNINSTALLER), "").unwrap();
    assert_eq!(find_data_dir(&exe), None);
  }

  #[test]
  fn an_old_copy_does_not_replace_the_data_of_this_computer() {
    let (dir, data, app_data) = folders();
    fs::write(app_data.join(db::DB_NAME), "database").unwrap();
    // A new folder: it asks whether to copy
    assert!(!is_old_copy(&data, &app_data));

    fs::write(data.join(db::DB_NAME), "old copy").unwrap();
    assert!(is_old_copy(&data, &app_data));

    let config = app_data.join(db::CONFIG_NAME);
    let set_custom_dir =
      |path: &Path| fs::write(&config, format!("custom_db_path: '{}'\n", path.display())).unwrap();
    // Another folder is used, also when its drive is not connected now
    set_custom_dir(&dir.path().join("other"));
    assert!(is_old_copy(&data, &app_data));
    // This one is used already
    set_custom_dir(&data);
    assert!(!is_old_copy(&data, &app_data));

    fs::remove_file(&config).unwrap();
    for name in PORTABLE_FILES {
      fs::create_dir(data.join(name)).unwrap();
      assert!(!is_old_copy(&data, &app_data), "{name}");
      fs::remove_dir(data.join(name)).unwrap();
    }

    // On another computer, without data of PasteBar
    fs::remove_file(app_data.join(db::DB_NAME)).unwrap();
    assert!(!is_old_copy(&data, &app_data));
  }

  #[test]
  fn offers_the_data_of_this_computer_once() {
    let (_dir, data, app_data) = folders();
    assert_eq!(data_to_copy(&data, &app_data), None);

    fs::write(app_data.join(db::DB_NAME), "database").unwrap();
    assert_eq!(data_to_copy(&data, &app_data), Some(app_data.clone()));

    fs::write(data.join(db::DB_NAME), "portable").unwrap();
    assert_eq!(data_to_copy(&data, &app_data), None);
  }

  #[test]
  fn offers_the_data_from_the_custom_folder() {
    let (dir, data, app_data) = folders();
    let custom = dir.path().join("custom");
    fs::create_dir(&custom).unwrap();
    fs::write(app_data.join(db::DB_NAME), "old database").unwrap();
    fs::write(
      app_data.join(db::CONFIG_NAME),
      format!("custom_db_path: '{}'\n", custom.display()),
    )
    .unwrap();
    // Not the old one, which the user no longer sees
    assert_eq!(data_to_copy(&data, &app_data), None);

    fs::write(custom.join(db::DB_NAME), "database").unwrap();
    assert_eq!(data_to_copy(&data, &app_data), Some(custom));
  }

  #[test]
  fn copies_the_data_only_after_a_yes() {
    let (_dir, data, app_data) = folders();
    let image = Path::new("clip-images").join("abc").join("1.png");
    fs::create_dir_all(app_data.join(&image).parent().unwrap()).unwrap();
    fs::write(app_data.join(&image), "image").unwrap();
    fs::write(app_data.join(db::DB_NAME), "database").unwrap();

    prepare_with(&data, &app_data, |_| false).unwrap();
    assert_eq!(fs::read_dir(&data).unwrap().count(), 0);

    prepare_with(&data, &app_data, |question| {
      assert!(question.contains(&data.display().to_string()), "{question}");
      assert!(question.contains(&app_data.display().to_string()), "{question}");
      true
    })
    .unwrap();
    assert_eq!(fs::read_to_string(data.join(db::DB_NAME)).unwrap(), "database");
    assert_eq!(fs::read_to_string(data.join(&image)).unwrap(), "image");
    assert_eq!(
      fs::read_to_string(app_data.join(db::DB_NAME)).unwrap(),
      "database"
    );
  }

  #[test]
  fn does_not_ask_when_there_is_nothing_to_copy_and_leaves_no_file() {
    let (_dir, data, app_data) = folders();
    prepare_with(&data, &app_data, |_| panic!("asked")).unwrap();
    assert_eq!(fs::read_dir(&data).unwrap().count(), 0);
  }

  #[test]
  fn says_that_the_folder_cannot_be_used() {
    let (dir, _data, app_data) = folders();
    let missing = dir.path().join("missing");
    let error = prepare_with(&missing, &app_data, |_| panic!("asked")).unwrap_err();
    assert!(error.contains(&missing.display().to_string()), "{error}");
  }
}

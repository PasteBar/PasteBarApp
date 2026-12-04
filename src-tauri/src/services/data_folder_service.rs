//! Copies the database and the images to another folder.

use std::fs;
use std::path::{Path, PathBuf};
use std::time::Duration;

use fs_extra::dir::{copy, CopyOptions};
use tempfile::NamedTempFile;

const IMAGE_FOLDERS: [&str; 2] = ["clip-images", "clipboard-images"];

/// The old folder is not changed. When something cannot be copied, the new folder keeps the
/// database that it had.
pub fn copy_data(from: &Path, to: &Path, db_name: &str) -> Result<(), String> {
  if is_inside_data(from, to) {
    return Err("The new folder is inside the images of the old one".to_string());
  }
  fs::create_dir_all(to).map_err(|e| format!("Failed to create new data directory: {}", e))?;
  if canonical(from) == canonical(to) {
    return Err("The data is already in this folder".to_string());
  }

  // The database first, because an image is saved before its history item: then all images of
  // this copy exist. It gets its name last, when everything else worked.
  let new_db = copy_db(from, to, db_name)?;
  let mut new_folders: Vec<PathBuf> = Vec::new();
  let result = copy_images(from, to, &mut new_folders).and_then(|_| match new_db {
    Some(new_db) => new_db
      .persist(to.join(db_name))
      .map(|_| ())
      .map_err(|e| format!("Failed to copy the database: {}", e)),
    None => Ok(()),
  });
  if result.is_err() {
    for folder in new_folders {
      let _ = remove(&folder);
    }
  }
  result
}

/// Call it when nothing uses the folder any more. Returns what could not be removed.
pub fn remove_data(from: &Path, db_name: &str) -> Vec<PathBuf> {
  [db_name, IMAGE_FOLDERS[0], IMAGE_FOLDERS[1]]
    .iter()
    .map(|name| from.join(name))
    .filter(|path| {
      // The last connection to the database can be open for a moment
      let is_removed = (0..10).any(|attempt| {
        if attempt > 0 {
          std::thread::sleep(Duration::from_millis(100));
        }
        remove(path).is_ok()
      });
      !is_removed
    })
    .collect()
}

fn canonical(path: &Path) -> PathBuf {
  path.canonicalize().unwrap_or_else(|_| path.to_path_buf())
}

/// Such a folder would be deleted together with the old images. It does not have to exist yet.
fn is_inside_data(from: &Path, to: &Path) -> bool {
  let existing_parent = to
    .ancestors()
    .find_map(|parent| parent.canonicalize().ok())
    .unwrap_or_else(|| to.to_path_buf());
  IMAGE_FOLDERS
    .iter()
    .any(|name| existing_parent.starts_with(canonical(&from.join(name))))
}

fn copy_images(from: &Path, to: &Path, new_folders: &mut Vec<PathBuf>) -> Result<(), String> {
  for name in IMAGE_FOLDERS {
    let (source, copy_path) = (from.join(name), to.join(name));
    if !source.exists() {
      continue;
    }
    if !copy_path.exists() {
      new_folders.push(copy_path);
    }
    let mut options = CopyOptions::new();
    // One that is there can be from before the image of a clip was replaced
    options.overwrite = true;
    // Into the folder, because the folder of the same name does not exist there yet
    copy(&source, to, &options).map_err(|e| format!("Failed to copy {}: {}", name, e))?;
  }
  Ok(())
}

/// Removed again if it does not get its name.
fn copy_db(from: &Path, to: &Path, db_name: &str) -> Result<Option<NamedTempFile>, String> {
  let source = from.join(db_name);
  if !source.exists() {
    return Ok(None);
  }
  let copy = || {
    let mut new_db = NamedTempFile::new_in(to)?;
    std::io::copy(&mut fs::File::open(&source)?, &mut new_db)?;
    new_db.as_file().sync_all()?;
    Ok(Some(new_db))
  };
  copy().map_err(|e: std::io::Error| format!("Failed to copy the database: {}", e))
}

fn remove(path: &Path) -> std::io::Result<()> {
  if path.is_dir() {
    fs::remove_dir_all(path)
  } else if path.exists() {
    fs::remove_file(path)
  } else {
    Ok(())
  }
}

#[cfg(test)]
mod tests {
  use super::*;

  const DB: &str = "test.data";

  fn example() -> (tempfile::TempDir, PathBuf, PathBuf) {
    let dir = tempfile::tempdir().unwrap();
    let (from, to) = (dir.path().join("from"), dir.path().join("new").join("to"));
    fs::create_dir_all(from.join("clip-images").join("abc")).unwrap();
    fs::write(from.join(DB), "database").unwrap();
    fs::write(from.join("clip-images").join("abc").join("1.png"), "image").unwrap();
    (dir, from, to)
  }

  fn image(dir: &Path) -> PathBuf {
    dir.join("clip-images").join("abc").join("1.png")
  }

  #[test]
  fn copies_the_database_and_images_into_a_new_folder() {
    let (_dir, from, to) = example();
    copy_data(&from, &to, DB).unwrap();
    assert_eq!(fs::read_to_string(to.join(DB)).unwrap(), "database");
    assert_eq!(fs::read_to_string(image(&to)).unwrap(), "image");
    assert!(image(&from).exists());

    assert!(remove_data(&from, DB).is_empty());
    assert!(!from.join(DB).exists() && !from.join("clip-images").exists());
    assert!(image(&to).exists());
  }

  #[test]
  fn adds_images_to_those_that_are_there() {
    let (_dir, from, to) = example();
    let other = to.join("clip-images").join("def");
    fs::create_dir_all(&other).unwrap();
    copy_data(&from, &to, DB).unwrap();
    assert!(image(&to).exists() && other.exists());
  }

  #[test]
  fn leaves_everything_as_it_was_when_it_fails() {
    let (_dir, from, to) = example();
    fs::create_dir_all(from.join("clipboard-images").join("x")).unwrap();
    // A file where the folder has to be, and another database
    fs::create_dir_all(&to).unwrap();
    fs::write(to.join("clipboard-images"), "").unwrap();
    fs::write(to.join(DB), "other database").unwrap();

    assert!(copy_data(&from, &to, DB).is_err());
    assert_eq!(fs::read_to_string(to.join(DB)).unwrap(), "other database");
    assert!(!to.join("clip-images").exists());
    assert_eq!(fs::read_dir(&to).unwrap().count(), 2);
    assert!(from.join(DB).exists() && image(&from).exists());
  }

  #[test]
  fn does_not_copy_into_the_images_that_are_removed_later() {
    let (_dir, from, _) = example();
    let inside = from.join("clip-images").join("new").join("data");
    assert!(copy_data(&from, &inside, DB).is_err());
    assert!(!inside.exists() && image(&from).exists());
    // Next to them is fine
    assert!(copy_data(&from, &from.join("new"), DB).is_ok());
  }

  #[test]
  fn does_not_copy_a_folder_to_itself() {
    let (_dir, from, _) = example();
    assert!(copy_data(&from, &from.join("."), DB).is_err());
    assert_eq!(fs::read_to_string(from.join(DB)).unwrap(), "database");
  }
}

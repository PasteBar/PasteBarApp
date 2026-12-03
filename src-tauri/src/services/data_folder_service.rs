//! Copies the database and the images to another folder.

use std::fs;
use std::path::{Path, PathBuf};

use fs_extra::dir::{copy, CopyOptions};

const IMAGE_FOLDERS: [&str; 2] = ["clip-images", "clipboard-images"];

fn data_names(db_name: &str) -> [&str; 3] {
  [db_name, IMAGE_FOLDERS[0], IMAGE_FOLDERS[1]]
}

/// When something cannot be copied, the copies are removed again. The old folder is not changed.
pub fn copy_data(from: &Path, to: &Path, db_name: &str) -> Result<(), String> {
  fs::create_dir_all(to).map_err(|e| format!("Failed to create new data directory: {}", e))?;
  if is_same_folder(from, to) {
    return Err("The data is already in this folder".to_string());
  }

  let mut new_copies: Vec<PathBuf> = Vec::new();
  for name in data_names(db_name) {
    let (source, copy) = (from.join(name), to.join(name));
    if !source.exists() {
      continue;
    }
    if !copy.exists() {
      new_copies.push(copy.clone());
    }
    if let Err(e) = copy_item(&source, to) {
      for copy in new_copies {
        remove(&copy);
      }
      return Err(format!("Failed to copy {}: {}", name, e));
    }
  }
  Ok(())
}

/// Call it when nothing uses the folder any more.
pub fn remove_data(from: &Path, db_name: &str) {
  for name in data_names(db_name) {
    remove(&from.join(name));
  }
}

fn is_same_folder(a: &Path, b: &Path) -> bool {
  match (a.canonicalize(), b.canonicalize()) {
    (Ok(a), Ok(b)) => a == b,
    _ => a == b,
  }
}

fn copy_item(source: &Path, to: &Path) -> Result<(), String> {
  if source.is_dir() {
    let mut options = CopyOptions::new();
    options.overwrite = true;
    // Into the folder, because the folder of the same name does not exist there yet
    copy(source, to, &options)
      .map(|_| ())
      .map_err(|e| e.to_string())
  } else {
    let name = source.file_name().ok_or("It has no name")?;
    fs::copy(source, to.join(name))
      .map(|_| ())
      .map_err(|e| e.to_string())
  }
}

fn remove(path: &Path) {
  let result = if path.is_dir() {
    fs::remove_dir_all(path)
  } else if path.exists() {
    fs::remove_file(path)
  } else {
    Ok(())
  };
  if let Err(e) = result {
    eprintln!("Failed to remove {}: {}", path.display(), e);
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

    remove_data(&from, DB);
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
    // A file where the folder has to be
    fs::create_dir_all(&to).unwrap();
    fs::write(to.join("clip-images"), "").unwrap();
    assert!(copy_data(&from, &to, DB).is_err());
    assert!(!to.join(DB).exists());
    assert!(from.join(DB).exists() && image(&from).exists());
  }

  #[test]
  fn does_not_copy_a_folder_to_itself() {
    let (_dir, from, _) = example();
    assert!(copy_data(&from, &from.join("."), DB).is_err());
    assert_eq!(fs::read_to_string(from.join(DB)).unwrap(), "database");
  }
}

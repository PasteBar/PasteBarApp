use std::collections::HashSet;
use std::path::{Path, PathBuf};
use std::time::SystemTime;

use diesel::prelude::*;

use crate::db;
use crate::schema::{clipboard_history, items};
use crate::services::utils::delete_file_and_maybe_parent;

const IMAGE_FOLDERS: [&str; 2] = ["clip-images", "clipboard-images"];

/// Deletes the image files of rows that were just deleted or cleared.
///
/// Call it after the database change, with the paths as they were stored. A file is
/// kept when another clip or history item still uses it: duplicated clips share one
/// file. Files outside PasteBar's image folders are never touched.
pub fn delete_unused_image_files(connection: &mut SqliteConnection, stored_paths: &[String]) {
  if stored_paths.is_empty() {
    return;
  }

  let used_file_names = match load_used_file_names(connection) {
    Ok(used_file_names) => used_file_names,
    Err(e) => {
      eprintln!("Keeping image files, could not check which are in use: {}", e);
      return;
    }
  };

  let data_dir = db::get_data_dir();
  for path in find_unused_image_files(&data_dir, stored_paths, &used_file_names) {
    if !is_inside_image_folder(&data_dir, &path) {
      continue;
    }
    if let Err(e) = delete_file_and_maybe_parent(&path) {
      eprintln!("Error deleting image file {}: {}", path.display(), e);
    }
  }
}

/// Deletes the files of earlier history images that nothing uses any more. Newer files stay,
/// because an image is saved before its history item.
pub fn delete_old_history_images(connection: &mut SqliteConnection, before: SystemTime) {
  let mut paths = Vec::new();
  collect_old_files(&db::get_clipboard_images_dir(), before, &mut paths);
  delete_unused_image_files(connection, &paths);
}

fn collect_old_files(dir: &Path, before: SystemTime, paths: &mut Vec<String>) {
  let Ok(entries) = std::fs::read_dir(dir) else {
    return;
  };
  for entry in entries.flatten() {
    // Does not follow links
    let Ok(metadata) = entry.metadata() else {
      continue;
    };
    if metadata.is_dir() {
      collect_old_files(&entry.path(), before, paths);
    } else if metadata.modified().map_or(false, |time| time < before) {
      paths.push(entry.path().to_string_lossy().to_string());
    }
  }
}

/// File names contain the id of the item they were created for, so they are unique.
/// The stored paths are not comparable: duplicated clips have an absolute path.
fn load_used_file_names(connection: &mut SqliteConnection) -> QueryResult<HashSet<String>> {
  let mut stored_paths = items::table
    .filter(items::image_path_full_res.is_not_null())
    .select(items::image_path_full_res)
    .load::<Option<String>>(connection)?;

  stored_paths.extend(
    clipboard_history::table
      .filter(clipboard_history::image_path_full_res.is_not_null())
      .select(clipboard_history::image_path_full_res)
      .load::<Option<String>>(connection)?,
  );

  Ok(
    stored_paths
      .iter()
      .flatten()
      .map(|stored_path| file_name(stored_path).to_string())
      .collect(),
  )
}

fn file_name(stored_path: &str) -> &str {
  stored_path
    .rsplit(|c| c == '/' || c == '\\')
    .next()
    .unwrap_or(stored_path)
}

fn find_unused_image_files(
  data_dir: &Path,
  stored_paths: &[String],
  used_file_names: &HashSet<String>,
) -> HashSet<PathBuf> {
  stored_paths
    .iter()
    .filter(|stored_path| !used_file_names.contains(file_name(stored_path)))
    .filter_map(|stored_path| managed_image_path(data_dir, stored_path))
    .collect()
}

/// The file in the current data folder that a stored path stands for.
///
/// Stored paths start with {{base_folder}}, or are absolute for duplicated clips. An
/// absolute path can still point to a previous data folder, so only the part from the
/// image folder on is used. Returns None for anything that is not in an image folder.
fn managed_image_path(data_dir: &Path, stored_path: &str) -> Option<PathBuf> {
  let parts: Vec<&str> = stored_path.split(|c| c == '/' || c == '\\').collect();
  let folder_index = parts
    .iter()
    .rposition(|part| IMAGE_FOLDERS.contains(part))?;

  let (folder, inside) = (parts[folder_index], &parts[folder_index + 1..]);
  if inside.is_empty()
    || inside
      .iter()
      .any(|part| part.is_empty() || *part == "." || *part == ".." || part.contains(':'))
  {
    return None;
  }

  let mut path = data_dir.join(folder);
  path.extend(inside);
  Some(path)
}

/// Whether the file is really inside an image folder, also when a folder is a link.
fn is_inside_image_folder(data_dir: &Path, path: &Path) -> bool {
  let parent = match path.parent().map(|parent| parent.canonicalize()) {
    Some(Ok(parent)) => parent,
    _ => return false,
  };

  IMAGE_FOLDERS.iter().any(|folder| {
    data_dir
      .join(folder)
      .canonicalize()
      .map_or(false, |image_folder| parent.starts_with(image_folder))
  })
}

#[cfg(test)]
mod tests {
  use super::*;
  use diesel::connection::SimpleConnection;

  fn unused(data_dir: &Path, stored: &[&str], used: &[&str]) -> Vec<PathBuf> {
    let stored: Vec<String> = stored.iter().map(|s| s.to_string()).collect();
    let used = used.iter().map(|s| s.to_string()).collect();
    let mut found: Vec<PathBuf> = find_unused_image_files(data_dir, &stored, &used)
      .into_iter()
      .collect();
    found.sort();
    found
  }

  #[test]
  fn resolves_stored_paths_inside_the_image_folders() {
    let dir = Path::new("data");
    assert_eq!(
      unused(
        dir,
        &[
          "{{base_folder}}/clipboard-images\\abc\\1.png",
          "C:\\previous data folder\\clip-images\\def\\2.png",
          "/Users/me/data/clip-images/ghi/3.png",
        ],
        &[]
      ),
      [
        dir.join("clip-images").join("def").join("2.png"),
        dir.join("clip-images").join("ghi").join("3.png"),
        dir.join("clipboard-images").join("abc").join("1.png"),
      ]
    );
  }

  #[test]
  fn finds_old_files_in_all_folders() {
    let dir = tempfile::tempdir().unwrap();
    let inside = dir.path().join("abc");
    std::fs::create_dir(&inside).unwrap();
    std::fs::write(inside.join("1.png"), "").unwrap();
    std::fs::write(dir.path().join("2.png"), "").unwrap();

    let count = |before| {
      let mut paths = Vec::new();
      collect_old_files(dir.path(), before, &mut paths);
      paths.len()
    };
    let minute = std::time::Duration::from_secs(60);
    assert_eq!(count(SystemTime::now() + minute), 2);
    assert_eq!(count(SystemTime::now() - minute), 0);
  }

  #[test]
  fn never_selects_files_outside_the_image_folders() {
    let dir = Path::new("data");
    for stored in [
      "{{base_folder}}/pastebar-db.data",
      "{{base_folder}}/clip-images",
      "{{base_folder}}/clip-images/../pastebar-db.data",
      "{{base_folder}}/clip-images-other/1.png",
      "{{base_folder}}/clip-images/abc/C:\\1.png",
      "{{base_folder}}",
      "/home/user/photo.png",
      "C:\\Users\\user\\photo.png",
      "",
    ] {
      assert!(unused(dir, &[stored], &[]).is_empty(), "{stored}");
    }
  }

  #[test]
  fn checks_where_the_folder_really_is() {
    let dir = tempfile::tempdir().unwrap();
    let data_dir = dir.path().join("data");
    let inside = data_dir.join("clip-images").join("abc");
    let outside = dir.path().join("other").join("abc");
    std::fs::create_dir_all(&inside).unwrap();
    std::fs::create_dir_all(&outside).unwrap();

    assert!(is_inside_image_folder(&data_dir, &inside.join("1.png")));
    assert!(!is_inside_image_folder(&data_dir, &outside.join("1.png")));
    assert!(!is_inside_image_folder(&data_dir, &data_dir.join("pastebar-db.data")));

    let link = data_dir.join("clip-images").join("link");
    #[cfg(unix)]
    let is_linked = std::os::unix::fs::symlink(&outside, &link).is_ok();
    // Junctions need no special rights on Windows, unlike symbolic links
    #[cfg(windows)]
    let is_linked = std::process::Command::new("cmd")
      .args(["/C", "mklink", "/J"])
      .args([&link, &outside])
      .output()
      .map_or(false, |output| output.status.success());

    assert!(is_linked);
    assert!(!is_inside_image_folder(&data_dir, &link.join("1.png")));
  }

  #[test]
  fn keeps_a_file_that_a_duplicated_clip_still_uses() {
    let mut connection = SqliteConnection::establish(":memory:").unwrap();
    connection
      .batch_execute(
        "CREATE TABLE items (image_path_full_res TEXT);
         CREATE TABLE clipboard_history (image_path_full_res TEXT);
         INSERT INTO items VALUES ('C:\\data\\clip-images\\abc\\shared.png'), (NULL);
         INSERT INTO clipboard_history VALUES ('{{base_folder}}/clipboard-images/def/kept.png');",
      )
      .unwrap();
    let used = load_used_file_names(&mut connection).unwrap();
    let used: Vec<&str> = used.iter().map(String::as_str).collect();

    let dir = Path::new("data");
    assert_eq!(
      unused(
        dir,
        &[
          "{{base_folder}}/clip-images/abc/shared.png",
          "{{base_folder}}/clipboard-images/def/kept.png",
          "{{base_folder}}/clip-images/abc/deleted.png",
        ],
        &used
      ),
      [dir.join("clip-images/abc/deleted.png")]
    );
  }
}

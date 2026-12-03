use std::collections::HashSet;
use std::path::{Component, Path, PathBuf};

use diesel::prelude::*;

use crate::db;
use crate::schema::{clipboard_history, items};
use crate::services::utils::delete_file_and_maybe_parent;

const BASE_FOLDER_PLACEHOLDER: &str = "{{base_folder}}";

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
    if let Err(e) = delete_file_and_maybe_parent(&path) {
      eprintln!("Error deleting image file {}: {}", path.display(), e);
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
  let image_dirs = [
    data_dir.join("clip-images"),
    data_dir.join("clipboard-images"),
  ];

  stored_paths
    .iter()
    .filter(|stored_path| !used_file_names.contains(file_name(stored_path)))
    .map(
      |stored_path| match stored_path.strip_prefix(BASE_FOLDER_PLACEHOLDER) {
        Some(relative_path) => data_dir.join(relative_path.trim_start_matches(|c| c == '/' || c == '\\')),
        None => PathBuf::from(stored_path),
      },
    )
    .filter(|path| {
      image_dirs.iter().any(|image_dir| {
        path.strip_prefix(image_dir).map_or(false, |inside| {
          let mut components = inside.components().peekable();
          components.peek().is_some() && components.all(|c| matches!(c, Component::Normal(_)))
        })
      })
    })
    .collect()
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
    let absolute = dir.join("clip-images").join("def").join("2.png");
    assert_eq!(
      unused(
        dir,
        &["{{base_folder}}/clipboard-images/abc/1.png", absolute.to_str().unwrap()],
        &[]
      ),
      [absolute.clone(), dir.join("clipboard-images/abc/1.png")]
    );
  }

  #[test]
  fn never_selects_files_outside_the_image_folders() {
    let dir = Path::new("data");
    for stored in [
      "{{base_folder}}/pastebar-db.data",
      "{{base_folder}}/clip-images",
      "{{base_folder}}/clip-images/../pastebar-db.data",
      "{{base_folder}}/clip-images-other/1.png",
      "{{base_folder}}/../clip-images/1.png",
      "{{base_folder}}",
      "/home/user/photo.png",
      "C:\\Users\\user\\photo.png",
      "",
    ] {
      assert!(unused(dir, &[stored], &[]).is_empty(), "{stored}");
    }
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

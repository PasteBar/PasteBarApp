use crate::clipboard::LanguageDetectOptions;
use diesel::dsl::select;

use lazy_static::lazy_static;

use crate::db::establish_pool_db_connection;
use crate::models::models::{LinkMetadata, UpdatedHistoryData};
use crate::models::ClipboardHistory;
use crate::services::settings_service::{auto_mask_words, SettingsMap};
use crate::services::image_files_service::delete_unused_image_files;
use crate::services::link_metadata_service::{
  delete_all_link_metadata_with_history_ids, delete_link_metadata_by_history_ids,
};
use arboard::ImageData;
use image::GenericImageView;
use linkify::LinkFinder;
use regex::Regex;
use serde_json::to_string;

use base64::{engine::general_purpose, Engine as _};
use chrono::{Duration, NaiveDateTime, Utc};
use std::sync::Mutex;

use diesel::prelude::*;
use diesel::result::Error;
use image::{self, DynamicImage};
use image::{ImageBuffer, RgbaImage};
use lang_detect::detect_language;
use nanoid::nanoid;
use serde::{Deserialize, Serialize};
use sha1::{Digest, Sha1};
use std::fs;
use std::path::{Path, PathBuf};

use std::io::Cursor;

use crate::db::{self, APP_CONSTANTS};
use crate::schema::clipboard_history;
use crate::schema::clipboard_history::dsl::*;
use crate::schema::link_metadata;
use crate::schema::link_metadata::dsl::link_metadata as link_metadata_dsl;

use img_hash::{HasherConfig, ImageHash};

use crate::services::utils::{
  debug_output, has_emoji, has_valid_tld, is_base64_image,
  is_image_url, is_youtube_url, mask_value, remove_dir_if_exists,
};

use super::utils::is_valid_json;

use diesel::debug_query;
use diesel::sqlite::Sqlite;

type ImageHashSize = [u8; 8];

lazy_static! {
  pub static ref HISTORY_INSERT_COUNT: Mutex<i32> = Mutex::new(0);
}

pub fn increment_history_insert_count() {
  let mut count = HISTORY_INSERT_COUNT.lock().unwrap();
  *count += 1;
}

pub fn reset_history_insert_count() {
  let mut count = HISTORY_INSERT_COUNT.lock().unwrap();
  *count = 0;
}

#[derive(Queryable, Serialize, Deserialize, Debug)]
#[serde(rename_all = "camelCase")]
pub struct CreateClipboardHistory {
  pub history_id: String,
  pub title: Option<String>,
  pub value: Option<String>,
  pub is_ignored: Option<bool>,
  pub image_data_low_res: Option<Vec<u8>>,
  pub image_path_full_res: Option<String>,
  pub image_data_url: Option<String>,
  pub image_hash: Option<String>,
  pub is_image: Option<bool>,
  pub is_image_data: Option<bool>,
  pub is_masked: Option<bool>,
  pub has_emoji: Option<bool>,
  pub has_masked_words: Option<bool>,
  pub is_pinned: Option<bool>,
  pub is_favorite: Option<bool>,
  pub value_type_id: Option<String>,
  pub item_id: Option<String>,
}

#[derive(Debug, Serialize, Deserialize, PartialEq, Clone)]
#[serde(rename_all = "camelCase")]
pub struct RecentClipboardHistoryData {
  pub history_id: String,
  pub title: Option<String>,
  pub value: Option<String>,
  pub value_preview: Option<String>,
  pub is_image: Option<bool>,
  pub is_link: Option<bool>,
}

#[derive(Debug, Serialize, Deserialize, PartialEq, Clone)]
#[serde(rename_all = "camelCase")]
pub struct ClipboardHistoryWithMetaData {
  pub history_id: String,
  pub history_options: Option<String>,
  pub copied_from_app: Option<String>,
  pub title: Option<String>,
  pub value: Option<String>,
  pub value_preview: Option<String>,
  pub value_more_preview_lines: Option<i32>,
  pub value_more_preview_chars: Option<i32>,
  pub value_hash: Option<String>,
  pub is_image: Option<bool>,
  pub image_path_full_res: Option<String>,
  pub image_data_low_res: Option<Vec<u8>>,
  pub image_preview_height: Option<i32>,
  pub image_height: Option<i32>,
  pub image_width: Option<i32>,
  pub image_data_url: Option<String>,
  pub image_hash: Option<String>,
  pub is_image_data: Option<bool>,
  pub is_masked: Option<bool>,
  pub is_text: Option<bool>,
  pub is_code: Option<bool>,
  pub is_link: Option<bool>,
  pub is_video: Option<bool>,
  pub has_emoji: Option<bool>,
  pub has_masked_words: Option<bool>,
  pub is_pinned: Option<bool>,
  pub is_favorite: Option<bool>,
  pub links: Option<String>,
  pub detected_language: Option<String>,
  pub pinned_order_number: Option<i32>,
  pub link_metadata: Option<LinkMetadata>,
  pub created_at: i64,
  pub updated_at: i64,
  pub created_date: NaiveDateTime,
  pub updated_date: NaiveDateTime,
}

impl ClipboardHistoryWithMetaData {
  pub fn from(
    history: ClipboardHistory,
    link_metadata: Option<LinkMetadata>,
    auto_mask_words_list: &Vec<String>,
  ) -> Self {
    // For example:
    let mut history_with_metadata = ClipboardHistoryWithMetaData {
      history_id: history.history_id,
      title: history.title,
      value: history.value,
      value_preview: None,
      value_more_preview_lines: None,
      value_more_preview_chars: None,
      value_hash: history.value_hash,
      is_image: history.is_image,
      image_path_full_res: history.image_path_full_res,
      image_data_low_res: history.image_data_low_res,
      image_preview_height: history.image_preview_height,
      image_height: history.image_height,
      image_width: history.image_width,
      image_data_url: history.image_data_url,
      image_hash: history.image_hash,
      is_image_data: history.is_image_data,
      is_masked: history.is_masked,
      is_text: history.is_text,
      is_code: history.is_code,
      is_link: history.is_link,
      is_video: history.is_video,
      has_emoji: history.has_emoji,
      has_masked_words: history.has_masked_words,
      is_pinned: history.is_pinned,
      is_favorite: history.is_favorite,
      links: history.links,
      detected_language: history.detected_language,
      pinned_order_number: history.pinned_order_number,
      created_at: history.created_at,
      updated_at: history.updated_at,
      created_date: history.created_date,
      updated_date: history.updated_date,
      history_options: history.history_options,
      copied_from_app: history.copied_from_app,
      link_metadata,
    };

    process_history_item(&mut history_with_metadata, auto_mask_words_list);
    history_with_metadata
  }

  /// Transforms the image_path_full_res field from relative to absolute path for frontend consumption
  pub fn transform_image_path_for_frontend(&mut self) {
    if let Some(ref mut path) = self.image_path_full_res {
      *path = crate::db::to_absolute_image_path(path);
    }
  }
}

pub fn get_source_apps_list() -> Result<Vec<Option<String>>, Error> {
  let connection = &mut establish_pool_db_connection();

  let source_apps = clipboard_history
    .select(copied_from_app)
    .distinct()
    .load::<Option<String>>(connection)?;

  Ok(source_apps)
}

pub fn add_clipboard_history_from_image(
  image_data: ImageData,
  should_auto_star_on_double_copy: bool,
  _copied_from_app: Option<String>,
) -> String {
  let image = match ImageBuffer::from_raw(
    image_data
      .width
      .try_into()
      .expect("Width conversion failed"),
    image_data
      .height
      .try_into()
      .expect("Height conversion failed"),
    image_data.bytes.into_owned(),
  ) {
    Some(image) => image,
    None => {
      eprintln!("Error converting image data to ImageBuffer");
      return "Error converting image data to ImageBuffer".to_string();
    }
  };

  let _history_id = nanoid!().to_string();
  let folder_name = &_history_id[..3];

  let base_dir = db::get_clipboard_images_dir();

  let (_image_width, _image_height) = image.dimensions();

  debug_output(|| {
    println!(
      "Full image Width: {}, Full image Height: {}, ",
      _image_width, _image_height
    );
  });

  let resized_img = resize_image_if_necessary(image.clone());
  let (_, _preview_height) = resized_img.dimensions();
  let _image_data_low_res = convert_to_vec_u8(resized_img.clone());
  let image_hash_string = compute_image_hash(resized_img);
  let matching_histories =
    get_recent_image_hashes(1000, image_hash_string.clone()).unwrap_or_default();
  if let Some(existing_history) = matching_histories.first() {
    let first_item = get_first_clipboard_item();
    let mut is_favorite_item = existing_history.is_favorite.unwrap_or(false);

    if !is_favorite_item && should_auto_star_on_double_copy {
      match first_item {
        Ok(first_item) => {
          let current_time = Utc::now().timestamp_millis();
          let time_difference = current_time - first_item.updated_at;

          if first_item.history_id == existing_history.history_id
            && time_difference < 1200
            && time_difference > 200
          {
            is_favorite_item = true;
          }
        }
        Err(_) => {
          println!("Error getting first clipboard item")
        }
      }
    }

    let connection = &mut establish_pool_db_connection();
    let _ = diesel::update(clipboard_history.filter(history_id.eq(&existing_history.history_id)))
      .set((
        is_favorite.eq(is_favorite_item),
        updated_at.eq(Utc::now().timestamp_millis()),
        updated_date.eq(Utc::now().naive_utc()),
      ))
      .execute(connection);
  } else {
    let folder_path = base_dir.join(folder_name);
    ensure_dir_exists(&folder_path);

    let image_file_name = folder_path.join(format!("{}.png", &_history_id));
    let _ = image.save(&image_file_name);

    // Convert absolute path to relative path before storing
    let relative_image_path = image_file_name
      .to_str()
      .map(|path| db::to_relative_image_path(path))
      .unwrap_or_default();

    let new_history = create_new_history(
      _history_id,
      _image_data_low_res,
      PathBuf::from(relative_image_path),
      image_hash_string,
      _preview_height.try_into().unwrap(),
      _image_height.try_into().unwrap(),
      _image_width.try_into().unwrap(),
      _copied_from_app,
    );

    let _ = insert_clipboard_history(&new_history);
  }

  "ok".to_string()
}

fn resize_image_if_necessary(image: RgbaImage) -> DynamicImage {
  let (width, _height) = image.dimensions();
  if width > 400 {
    DynamicImage::ImageRgba8(image).resize(400, 400, image::imageops::FilterType::Triangle)
  } else {
    DynamicImage::ImageRgba8(image)
  }
}

fn convert_to_vec_u8(resized_img: DynamicImage) -> Vec<u8> {
  let mut buffer = Cursor::new(Vec::new());
  resized_img
    .write_to(&mut buffer, image::ImageOutputFormat::Png)
    .expect("Failed to write resized image to buffer");
  buffer.into_inner()
}

pub fn compute_image_hash(img: DynamicImage) -> String {
  let img_hash_image: img_hash::image::ImageBuffer<img_hash::image::Rgba<u8>, Vec<u8>> =
    img_hash::image::ImageBuffer::from_raw(img.width(), img.height(), img.to_bytes())
      .expect("Failed to convert to img_hash ImageBuffer");

  let hasher = HasherConfig::with_bytes_type::<ImageHashSize>().to_hasher();
  let _image_hash: ImageHash<ImageHashSize> = hasher.hash_image(&img_hash_image);
  _image_hash.to_base64()
}

fn create_new_history(
  _history_id: String,
  _image_data_low_res: Vec<u8>,
  image_file_name: PathBuf,
  image_hash_string: String,
  _image_preview_height: i32,
  _image_height: i32,
  _image_width: i32,
  _copied_from_app: Option<String>,
) -> ClipboardHistory {
  ClipboardHistory {
    history_id: _history_id,
    history_options: None,
    copied_from_app: _copied_from_app,
    title: None,
    value: None,
    value_preview: None,
    value_more_preview_lines: None,
    value_more_preview_chars: None,
    value_hash: None,
    is_text: None,
    is_code: None,
    is_link: None,
    is_video: None,
    has_emoji: None,
    has_masked_words: None,
    is_pinned: None,
    is_favorite: None,
    image_path_full_res: image_file_name.to_str().map(|s| s.to_string()),
    image_data_low_res: Some(_image_data_low_res),
    image_data_url: None,
    image_preview_height: Some(_image_preview_height),
    image_height: Some(_image_height),
    image_width: Some(_image_width),
    image_hash: Some(image_hash_string),
    is_image: Some(true),
    is_image_data: None,
    is_masked: None,
    links: None,
    detected_language: None,
    pinned_order_number: None,
    created_at: Utc::now().timestamp_millis(),
    updated_at: Utc::now().timestamp_millis(),
    created_date: Utc::now().naive_utc(),
    updated_date: Utc::now().naive_utc(),
  }
}

lazy_static! {
  /// Markdown signs, and what stays of them. Links first, because the address can have signs too.
  static ref MARKDOWN_SIGNS: Vec<(Regex, &'static str)> = [
    (r"(?m)^[ \t]*(?:[-*_=]{3,}|\|[-: |\t]+\|)[ \t]*$", ""),
    (r"(?m)^[ \t]*(?:(?:>|#{1,6}|[-*+]|\d+[.)]|\[[ xX]\])[ \t]+)+", ""),
    (r"!?\[([^\]\n]*)\]\([^)\n]*\)", "$1"),
    (r"\*\*\*([^*\n]+)\*\*\*", "$1"),
    (r"\*\*([^\n]+?)\*\*", "$1"),
    (r"\*([^*\s](?:[^*\n]*[^*\s])?)\*", "$1"),
    (r"\b_{1,3}([^\s_](?:[^\n]*?[^\s_])?)_{1,3}\b", "$1"),
    (r"~~([^\n]+?)~~", "$1"),
    (r"`([^`\n]+)`", "$1"),
    (r"\\([!-/:-@\[-`{-~])", "$1"),
  ]
  .into_iter()
  .map(|(signs, text)| (Regex::new(signs).unwrap(), text))
  .collect();

  static ref MARKDOWN_CODE_FENCE: Regex = Regex::new(r"(?m)^[ \t]*```[^`\n]*$").unwrap();

  /// Only used while the setting is on
  static ref LAST_TEXT_COPY: Mutex<Option<TextCopy>> = Mutex::new(None);
}

struct TextCopy {
  text: String,
  app_name: Option<String>,
  time: i64,
}

fn words(text: &str) -> String {
  text.split_whitespace().collect::<Vec<_>>().join(" ")
}

fn text_without_markdown(text: &str) -> String {
  let text = text.replace("\r\n", "\n");
  // Every second part is code between two ``` lines, and stays as it is
  let parts: Vec<String> = MARKDOWN_CODE_FENCE
    .split(&text)
    .enumerate()
    .map(|(i, part)| if i % 2 == 1 { part.to_string() } else { text_without_signs(part) })
    .collect();
  words(&parts.join("\n"))
}

fn text_without_signs(text: &str) -> String {
  let mut text = text.to_string();
  for (signs, rest) in MARKDOWN_SIGNS.iter() {
    text = signs.replace_all(&text, *rest).to_string();
  }
  let rows = text.lines().map(|line| {
    let line = line.trim();
    if line.starts_with('|') && line.ends_with('|') {
      line.replace('|', " ")
    } else {
      line.to_string()
    }
  });
  rows.collect::<Vec<_>>().join("\n")
}

/// Whether an app copied the same text twice: as plain text, and right after that as Markdown
fn is_same_copy_with_markdown(last: &TextCopy, new: &TextCopy) -> bool {
  let app_name = new.app_name.as_deref().unwrap_or_default();

  !app_name.is_empty()
    && !app_name.starts_with("PasteBar")
    && last.app_name.as_deref() == Some(app_name)
    && (0..1000).contains(&(new.time - last.time))
    && {
      let plain_text = words(&last.text);
      !plain_text.is_empty()
        && plain_text != words(&new.text)
        && plain_text == text_without_markdown(&new.text)
    }
}

pub fn forget_last_text_copy() {
  *LAST_TEXT_COPY.lock().unwrap() = None;
}

/// History items that a copy made Secret, as their text was copied again from a secret app: the windows are told
static MASKED_BY_COPY: std::sync::Mutex<Vec<String>> = std::sync::Mutex::new(Vec::new());

/// Makes the newest item copied with this text Secret, when it is not. True when it was made Secret. Found by
/// the hash of the text as it was copied: JSON is saved formatted.
fn mask_newest_copy(text: &str) -> bool {
  let mut hasher = Sha1::new();
  hasher.update(text);
  let copied_hash = format!("{:x}", hasher.finalize());
  let connection = &mut establish_pool_db_connection();
  let newest = clipboard_history
    .filter(value_hash.eq(copied_hash))
    .order(updated_date.desc())
    .select((history_id, is_masked))
    .first::<(String, Option<bool>)>(connection);
  let Ok((newest_id, newest_is_masked)) = newest else {
    return false;
  };
  if newest_is_masked == Some(true) {
    return false;
  }
  match diesel::update(clipboard_history.filter(history_id.eq(&newest_id)))
    .set(is_masked.eq(true))
    .execute(connection)
  {
    Ok(_) => {
      add_masked_by_copy([newest_id]);
      true
    }
    Err(e) => {
      eprintln!("Failed to make the copy Secret: {}", e);
      false
    }
  }
}

fn add_masked_by_copy(ids: impl IntoIterator<Item = String>) {
  if let Ok(mut masked) = MASKED_BY_COPY.lock() {
    masked.extend(ids);
  }
}

/// The history items that the last copy made Secret, once
pub fn take_masked_by_copy() -> Vec<String> {
  MASKED_BY_COPY
    .lock()
    .map(|mut masked| std::mem::take(&mut *masked))
    .unwrap_or_default()
}

/// JSON copied from a secret app: older items that show this same JSON are made Secret too. JSON that is not a
/// secret is saved formatted, so an item of it has another hash than its copy, and is found by its text: as
/// copied, or as it is saved formatted.
fn mask_shown_json_copies(text: &str) {
  let start = text.trim_start();
  if !(start.starts_with('{') || start.starts_with('[')) {
    return;
  }
  // Only JSON: other text is not saved formatted, its older items are found by its hash
  let json = match serde_json::from_str::<serde_json::Value>(text) {
    Ok(json) if json.is_object() || json.is_array() => json,
    _ => return,
  };
  let mut texts = vec![text.to_string()];
  if let Ok(formatted) = serde_json::to_string_pretty(&json) {
    texts.push(formatted);
  }
  let connection = &mut establish_pool_db_connection();
  let shown: Vec<String> = clipboard_history
    .filter(is_masked.is_null().or(is_masked.eq(false)))
    .filter(value.eq_any(&texts))
    .select(history_id)
    .load::<String>(connection)
    .unwrap_or_default();
  if shown.is_empty() {
    return;
  }
  match diesel::update(clipboard_history.filter(history_id.eq_any(&shown)))
    .set(is_masked.eq(true))
    .execute(connection)
  {
    Ok(_) => add_masked_by_copy(shown),
    Err(e) => eprintln!("Failed to make the same JSON Secret: {}", e),
  }
}

pub fn add_clipboard_history_from_text(
  text: String,
  detect_options: LanguageDetectOptions,
  should_auto_star_on_double_copy: bool,
  should_skip_same_text_copy: bool,
  _copied_from_app: Option<String>,
  // Copied from an app in the Secret Apps List, or marked concealed by a password manager
  is_secret: bool,
) -> String {
  // Before looking for an older item with this text, which would move to the top
  if should_skip_same_text_copy {
    let copy = TextCopy {
      text: text.clone(),
      app_name: _copied_from_app.clone(),
      time: Utc::now().timestamp_millis(),
    };
    let mut last_copy = LAST_TEXT_COPY.lock().unwrap();
    if let Some(last) = last_copy.as_ref().filter(|last| is_same_copy_with_markdown(last, &copy)) {
      // The other form of the copy saved just before: Secret when this one is, also in the open windows
      if is_secret && mask_newest_copy(&last.text) {
        return "ok".to_string();
      }
      return "skipped".to_string();
    }
    *last_copy = Some(copy);
  }

  let is_secret = is_secret || is_copy_of_masked_json(&text);
  if is_secret {
    mask_shown_json_copies(&text);
  }

  let mut _is_image_data = is_base64_image(&text);
  let mut _text_as_json = String::new();

  let _is_json = if !_is_image_data {
    match serde_json::from_str::<serde_json::Value>(&text) {
      Ok(val) => {
        if val.is_object() || val.is_array() {
          // A secret is kept as it was copied: copied again from the history, it is the same text, which
          // finds this item and stays a secret
          if !is_secret {
            _text_as_json = serde_json::to_string_pretty(&val).unwrap();
          }
          true
        } else {
          false
        }
      }
      Err(_) => false,
    }
  } else {
    false
  };

  let detected_language_str = if detect_options.should_detect_language
    && !_is_json
    && text.lines().count() >= detect_options.min_lines_required
    && !_is_image_data
    && !detect_options.enabled_languages.is_empty()
  {
    let options = lang_detect::types::Options {
      languages_to_detect: Some(detect_options.enabled_languages),
      prioritized_languages: Some(detect_options.prioritized_languages),
      ..Default::default()
    };
    match detect_language(&text, Some(options)) {
      detected if detected.language != "Unknown" => Some(detected.language),
      _ => None,
    }
  } else {
    if _is_json {
      Some("json".to_string())
    } else {
      None
    }
  };

  let mut hasher = Sha1::new();
  hasher.update(&text);
  let result = hasher.finalize();
  let _value_hash = format!("{:x}", result);

  let matching_histories = get_recent_value_hashes(10, _value_hash.clone()).unwrap_or_default();
  if let Some(existing_history) = matching_histories.first() {
    let first_item = get_first_clipboard_item();
    let mut is_favorite_item = existing_history.is_favorite.unwrap_or(false);

    if !is_favorite_item && should_auto_star_on_double_copy {
      match first_item {
        Ok(first_item) => {
          let current_time = Utc::now().timestamp_millis();
          let time_difference = current_time - first_item.updated_at;

          if first_item.history_id == existing_history.history_id
            && time_difference < 1200
            && time_difference > 200
          {
            is_favorite_item = true;
          }
        }
        Err(_) => {
          debug_output(|| {
            println!("Error getting first clipboard item");
          });
        }
      }
    }

    let connection = &mut establish_pool_db_connection();
    let existing_id = &existing_history.history_id;

    // At the top again, in one write with what follows: no other window reads it at the top and not yet masked
    let saved = connection.transaction::<_, diesel::result::Error, _>(|connection| {
      diesel::update(clipboard_history.filter(history_id.eq(existing_id)))
        .set((
          is_favorite.eq(is_favorite_item),
          updated_at.eq(Utc::now().timestamp_millis()),
          updated_date.eq(Utc::now().naive_utc()),
        ))
        .execute(connection)?;

      // The same text from a secret app again: it is a secret now, also when it was copied in plain view
      // before. JSON that was saved formatted is saved as copied, as a new secret is: copied again from the
      // history, it is the same text, which finds this item and stays a secret.
      if is_secret {
        diesel::update(clipboard_history.filter(history_id.eq(existing_id)))
          .set(is_masked.eq(true))
          .execute(connection)?;
        if _is_json {
          diesel::update(clipboard_history.filter(history_id.eq(existing_id)))
            .set(value.eq(&text))
            .execute(connection)?;
        }
      }
      Ok(())
    });

    match saved {
      Ok(()) => {
        if is_secret && existing_history.is_masked != Some(true) {
          add_masked_by_copy([existing_history.history_id.clone()]);
        }
        "ok".to_string()
      }
      Err(e) => {
        eprintln!("Failed to update the history item copied again: {}", e);
        format!("Failed to update the history item: {}", e)
      }
    }
  } else {
    let mut _is_link = false;
    let mut _is_video = false;
    let mut _is_image = false;
    let mut _has_masked_words = false;

    let mut _has_emoji = false;
    let mut found_links_json = String::new();

    let _is_code = !detected_language_str.is_none();

    if !_is_code {
      let mut links_finder = LinkFinder::new();
      links_finder.url_must_have_scheme(true);

      let found_links: Vec<_> = links_finder
        .links(&text)
        .filter(|link| has_valid_tld(link.as_str()))
        .map(|link| link.as_str())
        .collect();

      found_links_json = to_string(&found_links).expect("Failed to serialize links to JSON");
      _is_link = !found_links.is_empty();
      if !_is_link {
        _has_emoji = has_emoji(&text);
      } else {
        _is_image = is_image_url(&text);
      }
      _is_video = found_links.iter().any(|link| is_youtube_url(link));
    }

    let _is_text = !_is_code && !_is_link && !_is_image && !_is_video;

    // Also code: a secret in code is masked as in text, and the item shows both labels
    if (_is_text || _is_code) && !detect_options.auto_mask_words_list.is_empty() {
      // What is saved and shown: JSON is saved formatted, which can write escaped letters out
      let _value = if _text_as_json.is_empty() {
        &text
      } else {
        &_text_as_json
      };
      let _value_lower = _value.to_lowercase();

      for word in detect_options.auto_mask_words_list.iter() {
        if _value_lower.contains(&word.to_lowercase()) {
          _has_masked_words = true;
          break;
        }
      }
    }

    let new_history_id = nanoid!().to_string();

    let new_history = ClipboardHistory {
      history_id: new_history_id,
      history_options: None,
      copied_from_app: _copied_from_app,
      title: None,
      value: if !_text_as_json.is_empty() {
        Some(_text_as_json)
      } else {
        Some(text)
      },
      value_preview: None,
      value_more_preview_lines: None,
      value_more_preview_chars: None,
      value_hash: Some(_value_hash),
      is_text: Some(_is_text),
      is_code: Some(_is_code),
      is_link: Some(_is_link),
      is_video: Some(_is_video),
      has_emoji: Some(_has_emoji),
      has_masked_words: Some(_has_masked_words),
      is_pinned: None,
      is_favorite: None,
      is_image: Some(_is_image),
      image_data_low_res: None,
      image_path_full_res: None,
      image_data_url: None,
      image_preview_height: None,
      image_height: None,
      image_width: None,
      image_hash: None,
      is_image_data: Some(_is_image_data),
      is_masked: if is_secret { Some(true) } else { None },
      links: Some(found_links_json).filter(|_| _is_link),
      detected_language: detected_language_str,
      pinned_order_number: None,
      created_at: Utc::now().timestamp_millis(),
      updated_at: Utc::now().timestamp_millis(),
      created_date: Utc::now().naive_utc(),
      updated_date: Utc::now().naive_utc(),
    };

    let _ = insert_clipboard_history(&new_history);
    "ok".to_string()
  }
}

pub fn get_pinned_clipboard_histories(
  auto_mask_words_list: Vec<String>,
) -> Result<Vec<ClipboardHistoryWithMetaData>, Error> {
  let connection = &mut establish_pool_db_connection();
  let query_results = clipboard_history
    .left_join(
      link_metadata_dsl.on(link_metadata::history_id.eq(clipboard_history::history_id.nullable())),
    )
    .limit(20)
    .filter(is_pinned.eq(true))
    .load::<(ClipboardHistory, Option<LinkMetadata>)>(connection)?;

  let mut histories: Vec<ClipboardHistoryWithMetaData> = query_results
    .into_iter()
    .map(|(history, link_metadata)| {
      ClipboardHistoryWithMetaData::from(history, link_metadata, &auto_mask_words_list)
    })
    .collect();

  // Transform image paths for frontend consumption
  for history in &mut histories {
    history.transform_image_path_for_frontend();
  }

  Ok(histories)
}

pub fn get_clipboard_histories(
  limit: Option<i64>,
  offset: Option<i64>,
  auto_mask_words_list: Vec<String>,
) -> Result<Vec<ClipboardHistoryWithMetaData>, Error> {
  let limit = limit.unwrap_or(100);
  let offset = offset.unwrap_or(0);

  let connection = &mut establish_pool_db_connection();

  let query_results = clipboard_history
    .left_join(
      link_metadata_dsl.on(link_metadata::history_id.eq(clipboard_history::history_id.nullable())),
    )
    .order(updated_date.desc())
    .limit(limit)
    .offset(offset)
    .load::<(ClipboardHistory, Option<LinkMetadata>)>(connection)?;

  let mut histories: Vec<ClipboardHistoryWithMetaData> = query_results
    .into_iter()
    .map(|(history, link_metadata)| {
      ClipboardHistoryWithMetaData::from(history, link_metadata, &auto_mask_words_list)
    })
    .collect();

  // Transform image paths for frontend consumption
  for history in &mut histories {
    history.transform_image_path_for_frontend();
  }

  Ok(histories)
}

/// One history item as the lists show it: masked when it is Secret, with its Auto Masking Words
/// masked and its preview
pub fn get_shown_clipboard_history_by_id(
  history_id_value: &String,
  auto_mask_words_list: &Vec<String>,
) -> Option<ClipboardHistoryWithMetaData> {
  let connection = &mut establish_pool_db_connection();

  let (history, link_metadata) = clipboard_history
    .left_join(
      link_metadata_dsl.on(link_metadata::history_id.eq(clipboard_history::history_id.nullable())),
    )
    .filter(clipboard_history::history_id.eq(history_id_value))
    .first::<(ClipboardHistory, Option<LinkMetadata>)>(connection)
    .ok()?;

  let mut shown = ClipboardHistoryWithMetaData::from(history, link_metadata, auto_mask_words_list);
  shown.transform_image_path_for_frontend();
  Some(shown)
}

pub fn get_clipboard_history_by_id(history_id_value: &String) -> Option<ClipboardHistory> {
  let connection = &mut establish_pool_db_connection();

  let mut result = clipboard_history
    .find(history_id_value)
    .first::<ClipboardHistory>(connection)
    .ok()?;

  // Transform image path for frontend consumption
  result.transform_image_path_for_frontend();

  Some(result)
}

pub fn delete_clipboard_history_older_than(
  age: Duration,
  keep_pinned: bool,
  keep_starred: bool,
) -> Result<String, diesel::result::Error> {
  let threshold_timestamp = Utc::now().timestamp_millis() - age.num_milliseconds();

  let deleted_count = delete_clipboard_histories_where(
    Box::new(updated_at.lt(threshold_timestamp)),
    keep_pinned,
    keep_starred,
  )?;

  Ok(format!("Successfully deleted {} items", deleted_count))
}

pub fn delete_recent_clipboard_history(
  delete_duration: Duration,
  keep_pinned: bool,
  keep_starred: bool,
) -> Result<String, diesel::result::Error> {
  let delete_threshold = Utc::now().timestamp_millis() - delete_duration.num_milliseconds();

  let deleted_count = delete_clipboard_histories_where(
    Box::new(updated_at.gt(delete_threshold)),
    keep_pinned,
    keep_starred,
  )?;

  Ok(format!(
    "Successfully deleted {} recent items",
    deleted_count
  ))
}

/// Id, whether it is a link, and the image file of a history item
type FoundItem = (String, Option<bool>, Option<String>);

/// The items after the newest ones, in the order of the list. Items that are kept do not count.
fn find_items_over_limit(
  connection: &mut SqliteConnection,
  limit: i64,
  keep_pinned: bool,
  keep_starred: bool,
) -> QueryResult<Vec<FoundItem>> {
  let mut query = clipboard_history::table
    .select((history_id, is_link, image_path_full_res))
    .order((updated_date.desc(), updated_at.desc()))
    // SQLite needs a limit for an offset. This one means all.
    .limit(-1)
    .offset(limit)
    .into_boxed();

  if keep_pinned {
    query = query.filter(is_pinned.ne(true).or(is_pinned.is_null()));
  }
  if keep_starred {
    query = query.filter(is_favorite.ne(true).or(is_favorite.is_null()));
  }

  query.load(connection)
}

fn delete_items_over_limit(
  connection: &mut SqliteConnection,
  limit: i64,
  keep_pinned: bool,
  keep_starred: bool,
) -> QueryResult<Vec<FoundItem>> {
  connection.immediate_transaction(|connection| {
    let items = find_items_over_limit(connection, limit, keep_pinned, keep_starred)?;
    for part in items.chunks(500) {
      let ids = part.iter().map(|(id, _, _)| id);
      diesel::delete(clipboard_history.filter(history_id.eq_any(ids))).execute(connection)?;
    }
    Ok(items)
  })
}

/// The saved limit, or nothing when there is none
fn history_limit(settings: &SettingsMap) -> Option<i64> {
  settings
    .get("isHistoryLimitEnabled")
    .and_then(|s| s.value_bool)
    .filter(|is_enabled| *is_enabled)?;
  settings
    .get("historyLimit")
    .map_or(Some(1000), |s| s.value_int)
    .map(i64::from)
    .filter(|limit| *limit >= 100)
}

fn kept_items(settings: &SettingsMap) -> (bool, bool) {
  let is_on = |name: &str| {
    settings
      .get(name)
      .and_then(|s| s.value_bool)
      .unwrap_or(false)
  };
  (
    is_on("isKeepPinnedOnClearEnabled"),
    is_on("isKeepStarredOnClearEnabled"),
  )
}

pub fn count_items_over_limit(limit: i64, settings: &SettingsMap) -> QueryResult<usize> {
  let (keep_pinned, keep_starred) = kept_items(settings);
  let connection = &mut establish_pool_db_connection();
  find_items_over_limit(connection, limit, keep_pinned, keep_starred).map(|items| items.len())
}

/// Deletes the oldest items when there are more than the limit in the settings
pub fn apply_history_limit(settings: &SettingsMap) -> QueryResult<usize> {
  let Some(limit) = history_limit(settings) else {
    return Ok(0);
  };
  let (keep_pinned, keep_starred) = kept_items(settings);
  let connection = &mut establish_pool_db_connection();

  let items = delete_items_over_limit(connection, limit, keep_pinned, keep_starred)?;
  if !items.is_empty() {
    delete_files_and_links_of(connection, &items);
  }
  Ok(items.len())
}

fn delete_files_and_links_of(connection: &mut SqliteConnection, deleted_items: &[FoundItem]) {
  let image_paths: Vec<String> = deleted_items
    .iter()
    .filter_map(|(_, _, image_path)| image_path.clone())
    .collect();
  delete_unused_image_files(connection, &image_paths);

  let link_history_ids: Vec<String> = deleted_items
    .iter()
    .filter(|(_, is_link_item, _)| *is_link_item == Some(true))
    .map(|(id, _, _)| id.clone())
    .collect();
  delete_link_metadata_by_history_ids(&link_history_ids);
}

/// Deletes the matching history items with their image files and link metadata.
fn delete_clipboard_histories_where(
  condition: Box<
    dyn BoxableExpression<clipboard_history::table, Sqlite, SqlType = diesel::sql_types::Bool>,
  >,
  keep_pinned: bool,
  keep_starred: bool,
) -> Result<usize, Error> {
  let connection = &mut establish_pool_db_connection();

  // One transaction, so that an item copied, pinned or starred in the meantime is
  // either deleted completely or kept completely
  let deleted_items = connection.immediate_transaction(|connection| {
    let mut query = clipboard_history::table
      .filter(condition)
      .select((history_id, is_link, image_path_full_res))
      .into_boxed();

    if keep_pinned {
      query = query.filter(is_pinned.ne(true).or(is_pinned.is_null()));
    }

    if keep_starred {
      query = query.filter(is_favorite.ne(true).or(is_favorite.is_null()));
    }

    let found_items = query.load::<FoundItem>(connection)?;
    let ids_to_delete: Vec<&String> = found_items.iter().map(|(id, _, _)| id).collect();

    if !ids_to_delete.is_empty() {
      diesel::delete(clipboard_history.filter(history_id.eq_any(ids_to_delete)))
        .execute(connection)?;
    }

    Ok::<_, Error>(found_items)
  })?;

  delete_files_and_links_of(connection, &deleted_items);

  Ok(deleted_items.len())
}

pub fn delete_all_clipboard_histories(keep_pinned: bool, keep_starred: bool) -> String {
  let connection = &mut establish_pool_db_connection();

  if !keep_pinned && !keep_starred {
    // Delete everything - original behavior
    let folder_path = db::get_clipboard_images_dir();
    let _ = remove_dir_if_exists(&folder_path);
    if let Err(e) = diesel::delete(clipboard_history).execute(connection) {
      return format!("Error deleting all clipboard histories: {}", e);
    }
    delete_all_link_metadata_with_history_ids();
  } else {
    // Selective deletion - preserve pinned and/or starred items
    // First, get all items that will be deleted
    let mut items_query = clipboard_history.into_boxed();
    
    if keep_pinned {
      items_query = items_query.filter(is_pinned.ne(true).or(is_pinned.is_null()));
    }
    
    if keep_starred {
      items_query = items_query.filter(is_favorite.ne(true).or(is_favorite.is_null()));
    }

    // Get items to delete for image and link cleanup
    let items_to_delete = match items_query.load::<ClipboardHistory>(connection) {
      Ok(list) => list,
      Err(e) => return format!("Error loading items to delete: {}", e),
    };

    // Get history IDs for link metadata cleanup
    let history_ids_to_delete: Vec<String> = items_to_delete
      .iter()
      .filter(|item| item.is_link == Some(true))
      .map(|item| item.history_id.clone())
      .collect();

    // Delete the filtered records by ID
    let item_ids_to_delete: Vec<String> = items_to_delete
      .iter()
      .map(|item| item.history_id.clone())
      .collect();

    if !item_ids_to_delete.is_empty() {
      let result =
        diesel::delete(clipboard_history.filter(history_id.eq_any(&item_ids_to_delete)))
          .execute(connection);
      if let Err(e) = result {
        return format!("Error deleting filtered clipboard histories: {}", e);
      }
    }

    let image_paths: Vec<String> = items_to_delete
      .iter()
      .filter_map(|item| item.image_path_full_res.clone())
      .collect();
    delete_unused_image_files(connection, &image_paths);

    // Delete associated link metadata
    delete_link_metadata_by_history_ids(&history_ids_to_delete);
  }

  "ok".to_string()
}

pub fn delete_clipboard_history_by_ids(history_ids_value: &[String]) -> String {
  let connection = &mut establish_pool_db_connection();

  let image_items_to_delete = match clipboard_history
    .filter(history_id.eq_any(history_ids_value).and(is_image.eq(true)))
    .load::<ClipboardHistory>(connection)
  {
    Ok(list) => list,
    Err(e) => return format!("Error loading clipboard history items: {}", e),
  };

  match diesel::delete(clipboard_history.filter(history_id.eq_any(history_ids_value)))
    .execute(connection)
  {
    Ok(_) => {
      let image_paths: Vec<String> = image_items_to_delete
        .iter()
        .filter_map(|item| item.image_path_full_res.clone())
        .collect();
      delete_unused_image_files(connection, &image_paths);
      delete_link_metadata_by_history_ids(&history_ids_value);

      "ok".to_string()
    }
    Err(e) => format!("Error deleting clipboard history items: {}", e),
  }
}

pub fn find_clipboard_histories_by_value_or_filter(
  query: &String,
  filters: &Vec<String>,
  code_filters: &Vec<String>,
  app_filters: &Vec<String>,
  max_results: i64,
  app_settings: &SettingsMap,
) -> Result<Vec<ClipboardHistoryWithMetaData>, Error> {
  let connection = &mut establish_pool_db_connection();

  let mut query_builder = clipboard_history
    .left_join(
      link_metadata_dsl.on(link_metadata::history_id.eq(clipboard_history::history_id.nullable())),
    )
    .into_boxed();

  let is_item_starred = filters.contains(&"starred".to_string());
  let is_item_pinned = filters.contains(&"pinned".to_string());

  if is_item_starred {
    query_builder = query_builder.filter(is_favorite.eq(true));
  }

  if is_item_pinned {
    query_builder = query_builder.filter(is_pinned.eq(true));
  }

  if is_item_pinned || is_item_starred {
    if filters.contains(&"text".to_string()) {
      query_builder = query_builder.filter(is_text.eq(true));
    }

    if filters.contains(&"image".to_string()) {
      query_builder = query_builder.filter(is_image.eq(true));
    }

    if filters.contains(&"link".to_string()) {
      query_builder = query_builder.filter(is_link.eq(true));
    }

    if filters.contains(&"audio".to_string()) {
      query_builder = query_builder.filter(is_link.eq(true).and(value.like("%.mp3")));
    }

    if filters.contains(&"code".to_string()) {
      query_builder = query_builder.filter(is_code.eq(true));
    }

    if filters.contains(&"video".to_string()) {
      query_builder = query_builder.filter(is_video.eq(true));
    }

    if filters.contains(&"emoji".to_string()) {
      query_builder = query_builder.filter(clipboard_history::has_emoji.eq(true));
    }

    if filters.contains(&"secret".to_string()) {
      query_builder = query_builder.filter(clipboard_history::is_masked.eq(true));
    }
  } else {
    if filters.contains(&"text".to_string()) {
      query_builder = query_builder.or_filter(is_text.eq(true));
    }

    if filters.contains(&"image".to_string()) {
      query_builder = query_builder.or_filter(is_image.eq(true));
    }

    if filters.contains(&"link".to_string()) {
      query_builder = query_builder.or_filter(is_link.eq(true));
    }

    if filters.contains(&"audio".to_string()) {
      query_builder = query_builder.filter(is_link.eq(true).and(value.like("%.mp3")));
    }

    if filters.contains(&"code".to_string()) {
      query_builder = query_builder.or_filter(is_code.eq(true));
    }

    if filters.contains(&"video".to_string()) {
      query_builder = query_builder.or_filter(is_video.eq(true));
    }

    if filters.contains(&"emoji".to_string()) {
      query_builder = query_builder.or_filter(clipboard_history::has_emoji.eq(true));
    }

    if filters.contains(&"secret".to_string()) {
      query_builder = query_builder.or_filter(clipboard_history::is_masked.eq(true));
    }
  }

  if !query.is_empty() {
    query_builder = query_builder.filter(value.like(format!("%{}%", query)));
  }

  if !code_filters.is_empty() {
    query_builder = query_builder.filter(detected_language.eq_any(code_filters));
  }

  if !app_filters.is_empty() {
    query_builder = query_builder.filter(copied_from_app.eq_any(app_filters));
  }

  let auto_mask_words_list = auto_mask_words(app_settings);

  let query_results = query_builder
    .order(updated_date.desc())
    .limit(max_results)
    .load::<(ClipboardHistory, Option<LinkMetadata>)>(connection)?;

  let mut histories: Vec<ClipboardHistoryWithMetaData> = query_results
    .into_iter()
    .map(|(history, link_metadata)| {
      ClipboardHistoryWithMetaData::from(history, link_metadata, &auto_mask_words_list)
    })
    .collect();

  // Transform image paths for frontend consumption
  for history in &mut histories {
    history.transform_image_path_for_frontend();
  }

  Ok(histories)
}

pub fn get_recent_image_hashes(limit: i64, hash: String) -> Result<Vec<ClipboardHistory>, Error> {
  let connection = &mut establish_pool_db_connection();
  clipboard_history
    .filter(image_hash.eq(hash))
    .order(updated_date.desc())
    .limit(limit)
    .load::<ClipboardHistory>(connection)
}

/// JSON is saved formatted, with the hash of the text as it was copied. Copied again from the history, the formatted
/// text has another hash and would be a new item: when the item it comes from is Secret, it is Secret too. Only for
/// text that can be JSON, which is looked up by its value.
fn is_copy_of_masked_json(text: &str) -> bool {
  let start = text.trim_start();
  if !(start.starts_with('{') || start.starts_with('[')) {
    return false;
  }
  let connection = &mut establish_pool_db_connection();
  clipboard_history
    .filter(is_masked.eq(true))
    .filter(value.eq(text))
    .select(history_id)
    .first::<String>(connection)
    .is_ok()
}

pub fn get_recent_value_hashes(limit: i64, hash: String) -> Result<Vec<ClipboardHistory>, Error> {
  let connection = &mut establish_pool_db_connection();
  clipboard_history
    .filter(value_hash.eq(hash))
    .order(updated_date.desc())
    .limit(limit)
    .load::<ClipboardHistory>(connection)
}

pub fn get_first_clipboard_item() -> Result<ClipboardHistory, Error> {
  let connection = &mut establish_pool_db_connection();

  clipboard_history
    .order(updated_date.desc())
    .first::<ClipboardHistory>(connection)
}

pub fn get_recent_clipboard_histories(limit: i64) -> Result<Vec<ClipboardHistory>, Error> {
  let connection = &mut establish_pool_db_connection();
  clipboard_history
    .order(updated_date.desc())
    .limit(limit)
    .load::<ClipboardHistory>(connection)
}

pub fn get_clipboard_histories_within_date_range(
  start_date: NaiveDateTime,
  end_date: NaiveDateTime,
) -> Result<Vec<ClipboardHistory>, Error> {
  let connection = &mut establish_pool_db_connection();
  clipboard_history
    .filter(created_date.between(start_date, end_date))
    .load::<ClipboardHistory>(connection)
}

pub fn count_clipboard_histories() -> Result<i64, Error> {
  let connection = &mut establish_pool_db_connection();
  clipboard_history.count().get_result::<i64>(connection)
}

pub fn insert_clipboard_history(new_clipboard_history: &ClipboardHistory) -> String {
  let connection = &mut establish_pool_db_connection();
  let _ = diesel::insert_into(clipboard_history)
    .values(new_clipboard_history)
    .execute(connection);

  "ok".to_string()
}

pub fn update_clipboard_history_by_id(
  history_id_value: &String,
  updated_data: UpdatedHistoryData,
) -> String {
  let connection = &mut establish_pool_db_connection();

  if updated_data.is_code == Some(false) {
    let result = diesel::update(clipboard_history::table.filter(history_id.eq(history_id_value)))
      .set((
        detected_language.eq::<Option<String>>(None),
        is_code.eq::<Option<bool>>(None),
      ))
      .execute(connection);

    return match result {
      Ok(_) => "ok".to_string(),
      Err(e) => format!("Error setting detected_language to NULL: {}", e),
    };
  }

  // A write that fails is reported: a history item made Secret is masked only when it is saved
  match diesel::update(clipboard_history::table.filter(history_id.eq(history_id_value)))
    .set(updated_data)
    .execute(connection)
  {
    Ok(0) => "History item not found".to_string(),
    Ok(_) => "ok".to_string(),
    // Nothing to change
    Err(diesel::result::Error::QueryBuilderError(e))
      if e.is::<diesel::result::EmptyChangeset>() =>
    {
      "ok".to_string()
    }
    Err(e) => {
      eprintln!("Failed to update the history item: {}", e);
      format!("Failed to update the history item: {}", e)
    }
  }
}

pub fn update_clipboard_history_by_ids(
  history_ids_value: &[String],
  updated_data: UpdatedHistoryData,
) -> String {
  let connection = &mut establish_pool_db_connection();

  if updated_data.is_code == Some(false) {
    let result = diesel::update(clipboard_history::table.filter(history_id.eq_any(history_ids_value)))
      .set((
        detected_language.eq::<Option<String>>(None),
        is_code.eq::<Option<bool>>(None),
      ))
      .execute(connection);

    return match result {
      Ok(_) => "ok".to_string(),
      Err(e) => format!("Error setting detected_language to NULL: {}", e),
    };
  }

  let _ = diesel::update(clipboard_history::table.filter(history_id.eq_any(history_ids_value)))
    .set(updated_data)
    .execute(connection);

  println!("Updated clipboard history by ids: {:?}", history_ids_value);

  "ok".to_string()
}

pub fn update_pinned_clipboard_history_by_ids(
  pinned_history_ids_value: &[String],
  pinned: bool,
) -> String {
  let connection = &mut establish_pool_db_connection();

  // Retrieve the maximum pinned_order_number if we are pinning items
  let max_pinned_order_number = if pinned {
    match clipboard_history
      .select(diesel::dsl::max(pinned_order_number))
      .first::<Option<i32>>(connection)
    {
      Ok(max) => max.unwrap_or(0),
      Err(e) => return format!("Error reading the order of pinned items: {}", e),
    }
  } else {
    0
  };

  for (index, _history_id) in pinned_history_ids_value.iter().enumerate() {
    let new_pinned_order_number = if pinned {
      Some(max_pinned_order_number + index as i32 + 1)
    } else {
      None
    };

    // Update the pinned status and pinned_order_number
    let result = diesel::update(clipboard_history.filter(history_id.eq(_history_id)))
      .set((
        is_pinned.eq(pinned),
        pinned_order_number.eq(new_pinned_order_number),
      ))
      .execute(connection);
    if let Err(e) = result {
      return format!("Error updating clipboard history pin status: {}", e);
    }
  }

  "ok".to_string()
}

pub fn move_pinned_item_up_down(
  history_id_value: &str,
  move_up: Option<bool>,
  move_down: Option<bool>,
) -> String {
  let connection = &mut establish_pool_db_connection();

  let target = match clipboard_history
    .filter(history_id.eq(history_id_value))
    .first::<ClipboardHistory>(connection)
  {
    Ok(target_item) => target_item,
    Err(e) => {
      debug_output(|| {
        eprintln!("Error loading target item: {}", e);
      });
      return format!("Error loading target item: {}", e);
    }
  };

  if move_up.unwrap_or(false) {
    let above_item = clipboard_history
      .filter(pinned_order_number.lt(target.pinned_order_number.unwrap_or(0)))
      .order(pinned_order_number.desc())
      .first::<ClipboardHistory>(connection);

    if let Ok(above) = above_item {
      let _ = diesel::update(clipboard_history.filter(history_id.eq(history_id_value)))
        .set(pinned_order_number.eq(above.pinned_order_number))
        .execute(connection);

      let __ = diesel::update(clipboard_history.filter(history_id.eq(above.history_id)))
        .set(pinned_order_number.eq(target.pinned_order_number))
        .execute(connection);
    }
  } else if move_down.unwrap_or(false) {
    let below_item = clipboard_history
      .filter(pinned_order_number.gt(target.pinned_order_number.unwrap_or(0)))
      .order(pinned_order_number.asc())
      .first::<ClipboardHistory>(connection);

    if let Ok(below) = below_item {
      let _ = diesel::update(clipboard_history.filter(history_id.eq(history_id_value)))
        .set(pinned_order_number.eq(below.pinned_order_number))
        .execute(connection);

      let __ = diesel::update(clipboard_history.filter(history_id.eq(below.history_id)))
        .set(pinned_order_number.eq(target.pinned_order_number))
        .execute(connection);
    }
  }

  "ok".to_string()
}

pub fn unpin_all_clipboard_history_items() -> String {
  let connection = &mut establish_pool_db_connection();

  let _ = diesel::update(clipboard_history.filter(is_pinned.eq(true)))
    .set((is_pinned.eq(false), pinned_order_number.eq(0)))
    .execute(connection);

  "ok".to_string()
}

pub fn find_clipboard_history_by_id(history_id_value: &String) -> Result<ClipboardHistory, Error> {
  let connection = &mut establish_pool_db_connection();
  clipboard_history
    .filter(history_id.eq(history_id_value))
    .first::<ClipboardHistory>(connection)
}

pub fn ensure_dir_exists(path: &PathBuf) {
  if let Err(e) = fs::create_dir_all(path) {
    eprintln!("Failed to create directory: {}", e);
  } else {
    println!("Directory created successfully {}", path.display());
  }
}

fn process_history_item(
  history_item: &mut ClipboardHistoryWithMetaData,
  auto_mask_words_list: &Vec<String>,
) {
  if history_item.is_masked == Some(true) {
    if let Some(_value) = &mut history_item.value {
      *_value = mask_value(_value);
    }
  }

  if !auto_mask_words_list.is_empty() && history_item.has_masked_words == Some(true) {
    // Precompile the regex patterns for each word in auto_mask_words_list
    let regex_patterns: Vec<Regex> = auto_mask_words_list
      .iter()
      .map(|word| Regex::new(&format!(r"(?i){}", regex::escape(word))).unwrap())
      .collect();

    let mut _is_masked = false;
    let mut _value = history_item.value.clone().unwrap_or_default();
    let _value_lower = _value.to_lowercase();

    for (word, pattern) in auto_mask_words_list.iter().zip(&regex_patterns) {
      if _value_lower.contains(&word.to_lowercase()) {
        let masked_word = mask_value(&mut word.clone());
        _value = pattern.replace_all(&_value, &masked_word).to_string();
        _is_masked = true;
      }
    }
    history_item.value = Some(_value);
    history_item.has_masked_words = Some(_is_masked);
  }

  history_item.value_more_preview_lines = history_item.value.clone().and_then(|_value| {
    if _value.chars().count() > 160 {
      let lines = _value.lines().count();
      let preview = _value.chars().take(160).collect::<String>();
      let more_line = lines - preview.lines().count();
      if more_line > 0 {
        Some(more_line as i32)
      } else {
        None
      }
    } else {
      None
    }
  });

  history_item.value_preview = history_item.value.clone().map(|_value| {
    if _value.chars().count() > 160 {
      history_item.value_more_preview_chars = {
        let preview_more_chars = _value.chars().count() - _value.chars().take(160).count();

        if preview_more_chars > 0
          && history_item.value_more_preview_lines.is_none()
          && history_item.is_image_data != Some(true)
        {
          Some(preview_more_chars as i32)
        } else {
          None
        }
      };

      _value.chars().take(160).collect()
    } else {
      _value
    }
  });

  if history_item.is_image == Some(true) {
    if let Some(_image_data_low_res) = &history_item.image_data_low_res {
      let base64_encoded: String = general_purpose::STANDARD_NO_PAD.encode(_image_data_low_res);
      history_item.image_data_low_res = None;
      history_item.image_data_url = Some(format!("data:image/png;base64,{}", base64_encoded));
    }
  }
}

#[cfg(test)]
mod tests {
  use super::*;
  use crate::models::Setting;

  /// Items 1 (oldest) to `count`. Every fourth one is pinned, every fifth one has a star.
  fn history_with(count: i64) -> db::DbConnection {
    let mut connection = db::memory_connection();
    diesel::delete(clipboard_history).execute(&mut connection).unwrap();
    let start = Utc::now().naive_utc();
    let items: Vec<ClipboardHistory> = (1..=count)
      .map(|n| {
        let mut item = create_new_history(
          n.to_string(), vec![], PathBuf::new(), String::new(), 0, 0, 0, None,
        );
        item.is_pinned = (n % 4 == 0).then_some(true);
        item.is_favorite = Some(n % 5 == 0);
        item.updated_at += n * 1000;
        item.updated_date = start + Duration::seconds(n);
        item
      })
      .collect();
    for item in &items {
      diesel::insert_into(clipboard_history).values(item).execute(&mut connection).unwrap();
    }
    connection
  }

  fn ids_left(connection: &mut SqliteConnection) -> Vec<i64> {
    let ids: Vec<String> = clipboard_history.select(history_id).load(connection).unwrap();
    let mut ids: Vec<i64> = ids.iter().map(|id| id.parse().unwrap()).collect();
    ids.sort();
    ids
  }

  #[test]
  fn the_oldest_items_over_the_limit_are_deleted() {
    let mut connection = history_with(12);
    let deleted = delete_items_over_limit(&mut connection, 5, false, false).unwrap();
    assert_eq!(deleted.len(), 7);
    assert_eq!(ids_left(&mut connection), [8, 9, 10, 11, 12]);
    assert!(delete_items_over_limit(&mut connection, 5, false, false).unwrap().is_empty());
  }

  #[test]
  fn kept_items_stay_and_do_not_count() {
    let mut connection = history_with(12);
    delete_items_over_limit(&mut connection, 2, true, true).unwrap();
    // 4, 8, 12 are pinned, and 5, 10 have a star
    assert_eq!(ids_left(&mut connection), [4, 5, 8, 9, 10, 11, 12]);
    delete_items_over_limit(&mut connection, 2, true, false).unwrap();
    assert_eq!(ids_left(&mut connection), [4, 8, 10, 11, 12]);
  }

  #[test]
  fn many_items_can_be_deleted_at_once() {
    let mut connection = history_with(1300);
    assert_eq!(delete_items_over_limit(&mut connection, 100, false, false).unwrap().len(), 1200);
    assert_eq!(ids_left(&mut connection).len(), 100);
  }

  #[test]
  fn there_is_a_limit_only_when_it_is_turned_on() {
    let settings = |is_enabled: Option<bool>, limit: Option<i32>| -> SettingsMap {
      let setting = |name: &str, value_bool, value_int| {
        (name.to_string(), Setting { name: name.to_string(), value_text: None, value_bool, value_int })
      };
      is_enabled
        .map(|on| setting("isHistoryLimitEnabled", Some(on), None))
        .into_iter()
        .chain(limit.map(|max| setting("historyLimit", None, Some(max))))
        .collect()
    };
    assert_eq!(history_limit(&settings(None, None)), None);
    assert_eq!(history_limit(&settings(None, Some(100))), None);
    assert_eq!(history_limit(&settings(Some(false), Some(100))), None);
    assert_eq!(history_limit(&settings(Some(true), None)), Some(1000));
    assert_eq!(history_limit(&settings(Some(true), Some(250))), Some(250));
    // Not a value that can be chosen, so nothing is deleted
    assert_eq!(history_limit(&settings(Some(true), Some(0))), None);
  }

  fn is_skipped(first: &str, second: &str, app_names: (Option<&str>, Option<&str>), ms: i64) -> bool {
    let copy = |text: &str, app_name: Option<&str>, time| TextCopy {
      text: text.to_string(),
      app_name: app_name.map(String::from),
      time,
    };
    is_same_copy_with_markdown(&copy(first, app_names.0, 5000), &copy(second, app_names.1, 5000 + ms))
  }

  const JOPLIN: (Option<&str>, Option<&str>) = (Some("Joplin"), Some("Joplin"));

  #[test]
  fn a_second_copy_with_markdown_is_skipped() {
    for (first, second) in [
      ("bold text", "**bold** text"),
      ("boldness", "**bold**ness"),
      ("bold, and italic.", "**bold**, and *italic*."),
      ("both and under", "***both*** and _under_"),
      ("Title\n\nfirst\nsecond", "# Title\n\n- first\n- second"),
      ("Title\r\nfirst", "## Title\r\n\r\n1. first"),
      ("a task\nanother", "- [ ] a task\n- [x] another"),
      ("see the page", "see [the page](https://example.com/a_b?b=c)"),
      ("let a = 1", "```js\nlet a = 1\n```"),
      ("Run\n# a comment\na = b * c * d", "**Run**\n\n```python\n# a comment\na = b * c * d\n```\n"),
      ("snake_case name", "snake\\_case **name**"),
      ("run npm start now", "run `npm start` now"),
      ("жирный текст", "**жирный** текст"),
      ("quoted", "> quoted"),
      ("a\tb\n1\t2", "| a | b |\n| --- | --- |\n| 1 | 2 |"),
    ] {
      assert!(is_skipped(first, second, JOPLIN, 50), "{first} / {second}");
    }
  }

  #[test]
  fn other_copies_are_kept() {
    for (first, second) in [
      ("same text", "same text"),
      ("same text", "same  text"),
      ("foo bar", "foobar"),
      ("foobar", "foo_bar"),
      ("foobarbaz", "foo_bar_baz"),
      ("ab", "a*b"),
      ("ab", "a|b"),
      ("a b", "a * b"),
      ("text", "**other text**"),
      ("text", "text and more"),
      ("1. first", "2. first"),
      ("**bold** text", "bold text"),
      ("a", "***"),
      ("", "***"),
    ] {
      assert!(!is_skipped(first, second, JOPLIN, 50), "{first} / {second}");
    }
  }

  #[test]
  fn only_the_same_app_right_after_the_first_copy() {
    let (first, second) = ("bold", "**bold**");
    assert!(is_skipped(first, second, JOPLIN, 999));
    assert!(!is_skipped(first, second, JOPLIN, 1000));
    assert!(!is_skipped(first, second, JOPLIN, -5));
    assert!(!is_skipped(first, second, (Some("Joplin"), Some("Code")), 50));
    assert!(!is_skipped(first, second, (None, None), 50));
    assert!(!is_skipped(first, second, (Some("PasteBar"), Some("PasteBar")), 50));
  }
}

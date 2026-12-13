use crate::models::models::UpdatedHistoryData;
use crate::models::{ClipboardHistory, Setting};
use crate::services::history_service::{self, ClipboardHistoryWithMetaData};
use crate::services::utils::{
  debug_output, ensure_url_prefix, is_base64_image, pretty_print_struct,
};
use chrono::{Duration, Local};
use tauri::{Emitter, Manager};
use url::Url;

use std::fs::File;
use std::io::Write;
use crate::services::settings_service::{auto_mask_words, AppSettings};
use crate::services::utils::ask_save_path;

#[tauri::command(async)]
pub fn get_clipboard_history(
  app_settings: tauri::State<AppSettings>,
  limit: Option<i64>,
  offset: Option<i64>,
) -> Vec<ClipboardHistoryWithMetaData> {
  let auto_mask_words_list = auto_mask_words(&app_settings.all());

  history_service::get_clipboard_histories(limit, offset, auto_mask_words_list)
    .unwrap_or_else(|_| Vec::new())
}

/// One history item as the lists show it
#[tauri::command]
pub fn get_shown_clipboard_history_by_id(
  history_id: String,
  app_settings: tauri::State<AppSettings>,
) -> Option<ClipboardHistoryWithMetaData> {
  let auto_mask_words_list = auto_mask_words(&app_settings.all());
  history_service::get_shown_clipboard_history_by_id(&history_id, &auto_mask_words_list)
}

#[tauri::command]
pub fn get_clipboard_history_by_id(history_id: String) -> Option<ClipboardHistory> {
  history_service::get_clipboard_history_by_id(&history_id)
}

#[tauri::command]
pub fn delete_clipboard_history_by_ids(history_ids: Vec<String>) -> String {
  history_service::delete_clipboard_history_by_ids(&history_ids)
}

#[tauri::command(async)]
pub fn find_clipboard_histories_by_value_or_filters(
  query: String,
  filters: Vec<String>,
  code_filters: Vec<String>,
  app_filters: Vec<String>,
  app_settings: tauri::State<AppSettings>,
) -> Vec<ClipboardHistoryWithMetaData> {
  history_service::find_clipboard_histories_by_value_or_filter(
    &query,
    &filters,
    &code_filters,
    &app_filters,
    100,
    &app_settings.all(),
  )
  .unwrap_or_else(|_| Vec::new())
}

#[tauri::command]
pub async fn get_history_items_source_apps() -> Result<Vec<Option<String>>, String> {
  match history_service::get_source_apps_list() {
    Ok(apps) => Ok(apps),
    Err(e) => Err(format!("Error fetching source apps: {}", e)),
  }
}

#[tauri::command(async)]
pub fn search_clipboard_histories_by_value_or_filters(
  query: String,
  filters: Vec<String>,
  app_settings: tauri::State<AppSettings>,
) -> Vec<ClipboardHistoryWithMetaData> {
  let code_filters = Vec::new();
  let app_filters = Vec::new();

  history_service::find_clipboard_histories_by_value_or_filter(
    &query,
    &filters,
    &code_filters,
    &app_filters,
    300,
    &app_settings.all(),
  )
  .unwrap_or_else(|_| Vec::new())
}

#[tauri::command]
pub fn get_recent_clipboard_histories(limit: i64) -> Vec<ClipboardHistory> {
  history_service::get_recent_clipboard_histories(limit).unwrap_or_else(|_| Vec::new())
}

#[tauri::command(async)]
pub fn get_clipboard_history_pinned(
  app_settings: tauri::State<AppSettings>,
) -> Vec<ClipboardHistoryWithMetaData> {
  let auto_mask_words_list = auto_mask_words(&app_settings.all());

  history_service::get_pinned_clipboard_histories(auto_mask_words_list)
    .unwrap_or_else(|_| Vec::new())
}

#[tauri::command(async)]
pub fn get_clipboard_histories_within_date_range(
  start_date: chrono::NaiveDateTime,
  end_date: chrono::NaiveDateTime,
) -> Vec<ClipboardHistory> {
  history_service::get_clipboard_histories_within_date_range(start_date, end_date)
    .unwrap_or_else(|_| Vec::new())
}

#[tauri::command]
pub fn clear_clipboard_history_older_than(
  duration_type: String,
  older_then: String,
  keep_pinned: Option<bool>,
  keep_starred: Option<bool>,
) -> String {
  // Convert older_then string to an integer.
  let duration_value: i64 = older_then.parse().unwrap_or(0);

  debug_output(|| {
    println!(
      "Clearing clipboard history older than {} {}",
      duration_value, duration_type
    );
  });

  let keep_pinned = keep_pinned.unwrap_or(false);
  let keep_starred = keep_starred.unwrap_or(false);

  match duration_type.as_str() {
    "days" => {
      if duration_value == 0 {
        return history_service::delete_all_clipboard_histories(keep_pinned, keep_starred);
      } else {
        history_service::delete_clipboard_history_older_than(
          Duration::days(duration_value),
          keep_pinned,
          keep_starred,
        );
      }
    }
    "weeks" => {
      history_service::delete_clipboard_history_older_than(
        Duration::weeks(duration_value),
        keep_pinned,
        keep_starred,
      );
    }
    "months" => {
      // Roughly considering a month as 4 weeks.
      history_service::delete_clipboard_history_older_than(
        Duration::days(30 * duration_value),
        keep_pinned,
        keep_starred,
      );
    }
    "year" => {
      // Roughly considering a year as 52 weeks.
      history_service::delete_clipboard_history_older_than(
        Duration::days(356 * duration_value),
        keep_pinned,
        keep_starred,
      );
    }
    _ => {
      println!("Unsupported duration type: {}", duration_type);
      return "error".to_string();
    }
  }

  "ok".to_string()
}

/// How many items would be deleted with this limit
#[tauri::command(async)]
pub fn count_history_items_over_limit(
  limit: i64,
  app_settings: tauri::State<'_, AppSettings>,
) -> Result<usize, String> {
  history_service::count_items_over_limit(limit, &app_settings.all()).map_err(|e| e.to_string())
}

/// Turns the limit on, or changes it, and deletes the items over it. Fails when it is not saved.
#[tauri::command(async)]
pub fn set_history_limit(app_handle: tauri::AppHandle, limit: i32) -> Result<(), String> {
  let app_settings = app_handle.state::<AppSettings>();
  let setting = |name: &str, value_int, value_bool| Setting {
    name: name.to_string(),
    value_text: None,
    value_bool,
    value_int,
  };
  // Together, because a copy in between must not delete items with an old number
  app_settings
    .save_all(&[
      setting("historyLimit", Some(limit), None),
      setting("isHistoryLimitEnabled", None, Some(true)),
    ])
    .map_err(|e| e.to_string())?;

  match history_service::apply_history_limit(&app_settings.all()) {
    Ok(0) => {}
    Ok(_) => {
      // The windows and the tray menu load the history again
      let _ = app_handle.emit("clipboard://clipboard-monitor/update", "clipboard update");
    }
    // The next copy tries it again
    Err(e) => eprintln!("Failed to apply the history limit: {}", e),
  }
  Ok(())
}

#[tauri::command]
pub fn clear_recent_clipboard_history(
  duration_type: String,
  duration: String,
  keep_pinned: Option<bool>,
  keep_starred: Option<bool>,
) -> String {
  let duration_value: i64 = duration.parse().unwrap_or(0);
  let keep_pinned = keep_pinned.unwrap_or(false);
  let keep_starred = keep_starred.unwrap_or(false);

  debug_output(|| {
    println!(
      "Clearing recent clipboard history for last {} {}",
      duration_value, duration_type
    );
  });

  match duration_type.as_str() {
    "hour" => {
      history_service::delete_recent_clipboard_history(
        Duration::hours(duration_value),
        keep_pinned,
        keep_starred,
      );
    }
    "days" => {
      history_service::delete_recent_clipboard_history(
        Duration::days(duration_value),
        keep_pinned,
        keep_starred,
      );
    }
    "weeks" => {
      history_service::delete_recent_clipboard_history(
        Duration::weeks(duration_value),
        keep_pinned,
        keep_starred,
      );
    }
    "months" => {
      history_service::delete_recent_clipboard_history(
        Duration::days(30 * duration_value),
        keep_pinned,
        keep_starred,
      );
    }
    "year" => {
      history_service::delete_recent_clipboard_history(
        Duration::days(356 * duration_value),
        keep_pinned,
        keep_starred,
      );
    }
    _ => {
      println!("Unsupported duration type: {}", duration_type);
      return "error".to_string();
    }
  }

  "ok".to_string()
}

#[tauri::command(async)]
pub async fn save_to_file_history_item(
  app_handle: tauri::AppHandle,
  history_id: String,
  as_image: Option<bool>,
  as_mp3: Option<bool>,
) -> Result<String, String> {
  let current_datetime = Local::now().format("%Y-%m-%d-%H%M%S");

  let history_item = match history_service::get_clipboard_history_by_id(&history_id) {
    Some(item) => item,
    None => return Ok("History item not found".to_string()),
  };

  if let Some(true) = as_mp3 {
    if let Some(url) = &history_item.value {
      let parsed_url = Url::parse(url).map_err(|e| e.to_string())?;

      let file_name = parsed_url
        .path_segments()
        .and_then(|segments| segments.last())
        .and_then(|name| {
          if name.is_empty() {
            None
          } else {
            Some(name.to_string())
          }
        })
        .unwrap_or_else(|| format!("audio_{}.mp3", current_datetime));

      let destination_path = ask_save_path(&app_handle, &file_name);

      if let Some(path) = destination_path {
        let response = reqwest::get(url).await.map_err(|e| e.to_string())?;
        let bytes = response.bytes().await.map_err(|e| e.to_string())?;

        // Save the MP3 file
        std::fs::write(&path, bytes).map_err(|e| e.to_string())?;
        return Ok("saved".to_string());
      } else {
        return Ok("cancel".to_string());
      }
    } else {
      return Err("No URL found for MP3 download".to_string());
    }
  } else if let Some(true) = as_image {
    let mut img_data: Option<Vec<u8>> = None;
    let mut file_name = format!("saved_clipboard_image_{}.png", current_datetime);

    if let Some(true) = history_item.is_image_data {
      if let Some(_base64_string) = &history_item.value {
        if is_base64_image(&_base64_string) {
          let base64_data = _base64_string.split(',').nth(1).unwrap_or(&_base64_string);
          img_data = Some(base64::decode(base64_data).map_err(|e| e.to_string())?);
        } else {
          return Err("Provided string is not a valid base64 image data".to_string());
        }
      }
    } else if let (Some(image_path), Some(true)) =
      (history_item.image_path_full_res, history_item.is_image)
    {
      // Convert relative path to absolute path
      let absolute_path = crate::db::to_absolute_image_path(&image_path);
      img_data = Some(std::fs::read(&absolute_path).map_err(|e| e.to_string())?);
    } else if let Some(true) = history_item.is_link {
      if let Some(image_url) = &history_item.value {
        let parsed_url = Url::parse(&ensure_url_prefix(image_url)).map_err(|e| e.to_string())?;
        file_name = parsed_url
          .path_segments()
          .and_then(|segments| segments.last())
          .unwrap_or(&file_name)
          .to_string();

        let image_response = reqwest::get(image_url).await.map_err(|e| e.to_string())?;
        let bytes = image_response.bytes().await.map_err(|e| e.to_string())?;
        img_data = Some(bytes.to_vec());
      }
    }
    if let Some(data) = img_data {
      let destination_path = ask_save_path(&app_handle, &file_name);

      if let Some(path) = destination_path {
        std::fs::write(&path, data).map_err(|e| e.to_string())?;
        return Ok("saved".to_string());
      } else {
        return Ok("cancel".to_string());
      }
    } else {
      return Err("Failed to obtain image data".to_string());
    }
  } else {
    let value = match &history_item.value {
      Some(val) => val,
      None => return Ok("History item value is missing".to_string()),
    };

    let file_name = format!("saved_clipboard_{}.txt", current_datetime);
    let destination_path = ask_save_path(&app_handle, &file_name);

    if let Some(path) = destination_path {
      let mut file = File::create(&path).map_err(|e| e.to_string())?;
      file
        .write_all(value.as_bytes())
        .map_err(|e| e.to_string())?;
      return Ok("saved".to_string());
    } else {
      return Ok("cancel".to_string());
    }
  }
}

#[tauri::command]
pub fn count_clipboard_histories() -> i64 {
  history_service::count_clipboard_histories().unwrap_or(0)
}

#[tauri::command]
pub fn insert_clipboard_history(new_history: ClipboardHistory) -> String {
  history_service::insert_clipboard_history(&new_history)
}

#[tauri::command]
pub fn update_clipboard_history_by_id(
  history_id: String,
  updated_data: UpdatedHistoryData,
) -> String {
  history_service::update_clipboard_history_by_id(&history_id, updated_data)
}

/// Makes a history item Secret or not, and tells every window and the tray menu here, once it is saved: also
/// when the window that asked is closed meanwhile.
#[tauri::command]
pub fn set_clipboard_history_masked(
  app_handle: tauri::AppHandle,
  history_id: String,
  is_masked: bool,
) -> String {
  set_masked(&app_handle, &history_id, is_masked)
}

pub(crate) fn set_masked(app_handle: &tauri::AppHandle, history_id: &str, is_masked: bool) -> String {
  let result = history_service::update_clipboard_history_by_id(
    &history_id.to_string(),
    UpdatedHistoryData {
      history_id: Some(history_id.to_string()),
      is_masked: Some(is_masked),
      ..Default::default()
    },
  );
  if result != "ok" {
    return result;
  }
  let _ = tauri::Emitter::emit(
    app_handle,
    "history://masked",
    serde_json::json!({ "historyId": history_id, "isMasked": is_masked }),
  );
  if let Err(e) = crate::menu::build_system_menu(app_handle.clone()) {
    eprintln!("Failed to build the menu: {}", e);
  }
  result
}

#[tauri::command]
pub fn update_clipboard_history_by_ids(
  history_ids: Vec<String>,
  updated_data: UpdatedHistoryData,
) -> String {
  history_service::update_clipboard_history_by_ids(&history_ids, updated_data)
}

#[tauri::command]
pub fn update_pinned_clipboard_history_by_ids(history_ids: Vec<String>, is_pinned: bool) -> String {
  history_service::update_pinned_clipboard_history_by_ids(&history_ids, is_pinned)
}

#[tauri::command]
pub fn unpin_all_clipboard_history_items() -> String {
  history_service::unpin_all_clipboard_history_items()
}

#[tauri::command]
pub fn move_pinned_item_up_down(
  history_id: String,
  move_up: Option<bool>,
  move_down: Option<bool>,
) -> String {
  history_service::move_pinned_item_up_down(&history_id, move_up, move_down)
}

#[tauri::command]
pub fn find_clipboard_history_by_id(history_id: String) -> Option<ClipboardHistory> {
  history_service::find_clipboard_history_by_id(&history_id).ok()
}

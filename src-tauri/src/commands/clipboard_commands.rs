use crate::models::models::UpdatedItemData;
use crate::services::date_placeholders::fill_dates;
use crate::services::history_service;

use crate::services::settings_service::AppSettings;
use crate::services::items_service::update_item_by_id;
use crate::services::request_service::{
  run_web_request, run_web_scraping, HttpRequest, HttpScraping,
};
use crate::services::shell_service::{
  run_shell_command_async, ExecHomeDir, OutputRegexFilter, OutputTemplate,
};
use crate::services::utils::{
  apply_global_templates, ensure_url_or_email_prefix, ensure_url_prefix, mask_value,
  remove_special_bbcode_tags,
};
use crate::{constants, services::items_service::get_item_by_id};
use arboard::{Clipboard, ImageData};
use constants::IMAGE_NOT_FOUND_BASE64;
use image::GenericImageView;
use inputbot::KeybdKey::*;
use serde::{Deserialize, Serialize};
use std::borrow::Cow;
use std::collections::HashMap;
use std::{thread, time::Duration};
use tauri::{self, AppHandle};
use tauri::{Emitter, Manager};
use tauri_plugin_clipboard_manager::ClipboardExt;

#[derive(Debug, Serialize, Deserialize)]

pub enum ClipFormKeyPress {
  Enter,
  Tab,
  TabTab,
  TabTabTab,
  EnterEnter,
  TabEnter,
  TabTabEnter,
}

#[derive(Debug, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ItemField {
  pub press_keys_after_paste: Option<ClipFormKeyPress>,
  pub no_link_card: Option<bool>,
}

#[derive(Debug, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct FormField {
  pub press_keys_after_paste: Option<ClipFormKeyPress>,
  pub is_press_keys_only: Option<bool>,
  pub is_delay_only: Option<bool>,
  pub value: Option<String>,
  pub is_enable: Option<bool>,
}

#[derive(Debug, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct FormTemplateOptions {
  pub form_options: FormOptions,
  pub template_options: Vec<TemplateOption>,
}

#[derive(Debug, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct FormOptions {
  pub fields: Vec<FormField>,
  pub open_url: Option<String>,
  pub is_open_url_disabled: Option<bool>,
}

#[derive(Debug, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct TemplateOption {
  pub id: Option<String>,
  pub label: Option<String>,
  pub value: Option<String>,
  pub is_value_masked: Option<bool>,
  pub select_options: Option<Vec<String>>,
  pub is_enable: Option<bool>,
  pub is_global: Option<bool>,
}

/// Another app can keep the clipboard open
fn write_error(error: tauri_plugin_clipboard_manager::Error) -> String {
  eprintln!("Failed to write to clipboard: {}", error);
  "Failed to write to clipboard".to_string()
}

#[tauri::command]
pub fn copy_text(app_handle: AppHandle, text: String) -> String {
  let manager = app_handle.clipboard();

  if let Err(e) = manager.write_text(text) {
    return write_error(e);
  }

  "ok".to_string()
}

#[tauri::command]
pub fn copy_paste(app_handle: AppHandle, text: String, delay: i32) -> String {
  let manager = app_handle.clipboard();

  if let Err(e) = manager.write_text(text) {
    return write_error(e);
  }

  paste_clipboard(&app_handle, delay)
}

#[tauri::command]
pub fn copy_history_item(app_handle: AppHandle, history_id: String) -> String {
  let history_item = match history_service::get_clipboard_history_by_id(&history_id) {
    Some(item) => item,
    None => return "History item not found".to_string(),
  };

  let manager = app_handle.clipboard();

  if let (Some(true), Some(false)) = (history_item.is_image, history_item.is_link) {
    let base64_image = match history_item.image_path_full_res {
      Some(path) => {
        // Convert relative path to absolute path
        let absolute_path = crate::db::to_absolute_image_path(&path);
        match std::fs::read(&absolute_path) {
          Ok(img_data) => base64::encode(&img_data),
          Err(e) => {
            eprintln!("Failed to read image from path: {}", e);
            IMAGE_NOT_FOUND_BASE64.to_string()
          }
        }
      }
      None => IMAGE_NOT_FOUND_BASE64.to_string(),
    };

    match write_image_to_clipboard(base64_image) {
      Ok(_) => "ok".to_string(),
      Err(e) => {
        eprintln!("Failed to write image to clipboard: {}", e);
        "Failed to write image to clipboard".to_string()
      }
    }
  } else {
    let value = match history_item.value {
      Some(val) => val,
      None => return "History item value is missing".to_string(),
    };

    match manager.write_text(value) {
      Ok(_) => "ok".to_string(),
      Err(e) => write_error(e),
    }
  }
}

#[tauri::command]
pub fn copy_paste_history_item(app_handle: AppHandle, history_id: String, delay: i32) -> String {
  // Otherwise the content from before would be pasted
  let result = copy_history_item(app_handle.clone(), history_id);
  if result != "ok" {
    return result;
  }
  paste_clipboard(&app_handle, delay)
}

pub fn write_image_to_clipboard(base64_image: String) -> Result<(), String> {
  let mut clipboard = Clipboard::new().unwrap();
  let decoded = base64::decode(&base64_image).map_err(|err| err.to_string())?;
  let img = image::load_from_memory(&decoded).map_err(|err| err.to_string())?;
  let pixels = img
    .pixels()
    .into_iter()
    .map(|(_, _, pixel)| pixel.0)
    .flatten()
    .collect::<Vec<_>>();
  let img_data = ImageData {
    height: img.height() as usize,
    width: img.width() as usize,
    bytes: Cow::Owned(pixels),
  };
  clipboard
    .set_image(img_data)
    .map_err(|err| err.to_string())?;
  Ok(())
}

#[tauri::command(async)]
pub async fn copy_clip_item(
  app_handle: AppHandle,
  item_id: String,
  copy_from_menu: bool,
) -> String {
  // Fetch the item from the database
  let item = match get_item_by_id(item_id.clone()) {
    Ok(i) => i,
    Err(e) => {
      eprintln!("Failed to find item: {}", e);
      return "Item not found".to_string();
    }
  };

  let manager = app_handle.clipboard();

  if let (Some(true), true) = (item.is_link, copy_from_menu) {
    match &item.value {
      Some(link) => match opener::open(ensure_url_or_email_prefix(link)) {
        Ok(_) => return "link_or_app".to_string(),
        Err(e) => return format!("Failed to open url: {}", e),
      },
      None => return "Url path is not valid".to_string(),
    }
  } else if let (Some(true), true) = (item.is_path, copy_from_menu) {
    match &item.value {
      Some(app_path) => match opener::open(app_path) {
        Ok(_) => return "link_or_app".to_string(),
        Err(e) => return format!("Failed to open app path: {}", e),
      },
      None => return "App path is not valid".to_string(),
    }
  } else if let Some(true) = item.is_template {
    if let Some(template_options) = &item.form_template_options {
      let all_options: Result<FormTemplateOptions, _> = serde_json::from_str(&template_options);

      match all_options {
        Ok(options) => {
          match run_template_fill(
            app_handle.clone(),
            item.value.clone(),
            options.template_options,
            None,
          ) {
            Ok(filled_template) => {
              // Apply global templates after local template processing
              let settings_map = app_handle.state::<AppSettings>().all();
              let final_text = apply_global_templates(&filled_template, &settings_map);

              if let Err(e) = manager.write_text(&final_text) {
                return write_error(e);
              }

              "ok".to_string()
            }
            Err(e) => {
              eprintln!("Failed to fill template: {}", e);
              return "Failed to fill template".to_string();
            }
          }
        }
        Err(e) => {
          eprintln!("Failed to deserialize template options: {}", e);
          return "Template options are not valid".to_string();
        }
      }
    } else {
      return "Template options are not provided".to_string();
    }
  } else if let Some(true) = item.is_form {
    if let Some(form_options) = &item.form_template_options {
      let all_options: FormTemplateOptions =
        serde_json::from_str(&form_options).unwrap_or_else(|_| FormTemplateOptions {
          form_options: FormOptions {
            fields: Vec::new(),
            open_url: None,
            is_open_url_disabled: None,
          },
          template_options: Vec::new(),
        });

      run_form_fill(app_handle, all_options.form_options)
        .await
        .unwrap_or_else(|e| e)
    } else {
      return "Form options are not valid".to_string();
    }
  } else if let Some(true) = item.is_command {
    if let Some(command) = &item.value {
      let request_options = item
        .request_options
        .clone()
        .unwrap_or_else(|| "".to_string());
      let options: HashMap<String, serde_json::Value> =
        serde_json::from_str(&request_options).unwrap_or_else(|_| HashMap::new());

      let output_template = if let Some(output_template_json) = options.get("outputTemplate") {
        serde_json::from_value::<OutputTemplate>(output_template_json.clone()).ok()
      } else {
        None
      };

      let output_regex_filter = if let Some(output_template_json) = options.get("outputRegexFilter")
      {
        serde_json::from_value::<OutputRegexFilter>(output_template_json.clone()).ok()
      } else {
        None
      };

      let exec_home_dir = if let Some(output_template_json) = options.get("execHomeDir") {
        serde_json::from_value::<ExecHomeDir>(output_template_json.clone()).ok()
      } else {
        None
      };

      match run_shell_command_async(
        command.clone(),
        exec_home_dir,
        output_template,
        output_regex_filter,
      )
      .await
      {
        Ok(response) => {
          if let Err(e) = manager.write_text(&response) {
            return write_error(e);
          }
          handle_response(&app_handle, item_id.clone(), response);
          "ok".to_string()
        }
        Err(e) => {
          handle_response(
            &app_handle,
            item_id.clone(),
            format!("[Err]{}", e.to_string()),
          );
          "Command execution failed".to_string()
        }
      }
    } else {
      "Command is not valid".to_string()
    }
  } else if let Some(true) = item.is_web_scraping {
    if let (Some(request_options), Some(url)) = (&item.request_options, &item.value) {
      let mut options: HashMap<String, serde_json::Value> =
        serde_json::from_str(request_options).unwrap_or_else(|_| HashMap::new());

      options.insert("url".to_string(), serde_json::Value::String(url.clone()));
      options.remove("headers");

      let options_json = serde_json::to_string(&options).unwrap();

      thread::sleep(Duration::from_secs(1 as u64));

      let request = match serde_json::from_str::<HttpScraping>(&options_json) {
        Ok(req) => req,
        Err(_) => {
          return "Failed to parse scraping options".to_string();
        }
      };

      match run_web_scraping(request).await {
        Ok(response) => {
          let content = response.scrapped_body.unwrap_or(response.body);
          if let Err(e) = manager.write_text(&content) {
            return write_error(e);
          }
          handle_response(&app_handle, item_id.clone(), content);
          "ok".to_string()
        }
        Err(e) => {
          eprintln!("Web scraping failed: {}", e);
          handle_response(
            &app_handle,
            item_id.clone(),
            format!("[Err]{}", e.to_string()),
          );
          "Web scraping failed".to_string()
        }
      }
    } else {
      "Scraping options are not valid".to_string()
    }
  } else if let Some(true) = item.is_web_request {
    if let (Some(request_options), Some(url)) = (&item.request_options, &item.value) {
      // Parse request_options into a HashMap or similar structure
      let mut options: HashMap<String, serde_json::Value> =
        serde_json::from_str(request_options).unwrap_or_else(|_| HashMap::new());

      // Set the URL from item.value
      options.insert("url".to_string(), serde_json::Value::String(url.clone()));

      let options_json = serde_json::to_string(&options).unwrap();

      thread::sleep(Duration::from_secs(1 as u64));
      let request = match serde_json::from_str::<HttpRequest>(&options_json) {
        Ok(req) => req,
        Err(_) => {
          return "Failed to parse request options".to_string();
        }
      };

      match run_web_request(request).await {
        Ok(response) => {
          let content = response.filtered_body.unwrap_or(response.body);

          if response.status >= 400 {
            handle_response(&app_handle, item_id.clone(), format!("[Err]{}", content));
            return "Web request failed".to_string();
          }

          if let Err(e) = manager.write_text(&content) {
            return write_error(e);
          }
          handle_response(&app_handle, item_id.clone(), content);
          "ok".to_string()
        }
        Err(e) => {
          eprintln!("Web request failed: {}", e);
          handle_response(
            &app_handle,
            item_id.clone(),
            format!("[Err]{}", e.to_string()),
          );
          "Web request failed".to_string()
        }
      }
    } else {
      "Request is no valid".to_string()
    }
  } else if let (Some(true), Some(false)) = (item.is_image, item.is_link) {
    let base64_image = match item.image_path_full_res {
      Some(path) => {
        // Convert relative path to absolute path
        let absolute_path = crate::db::to_absolute_image_path(&path);
        match std::fs::read(&absolute_path) {
          Ok(img_data) => base64::encode(&img_data),
          Err(e) => {
            eprintln!("Failed to read image from path: {}", e);
            IMAGE_NOT_FOUND_BASE64.to_string()
          }
        }
      }
      None => IMAGE_NOT_FOUND_BASE64.to_string(),
    };

    match write_image_to_clipboard(base64_image) {
      Ok(_) => "ok".to_string(),
      Err(e) => {
        eprintln!("Failed to write image to clipboard: {}", e);
        "Failed to write image to clipboard".to_string()
      }
    }
  } else if let Some(text) = item.value {
    let clean_text = if text.trim().is_empty() {
      item.name
    } else {
      remove_special_bbcode_tags(&text)
    };

    // Apply global templates
    let settings_map = app_handle.state::<AppSettings>().all();
    let mut final_text = apply_global_templates(&clean_text, &settings_map);
    // In code, {{date}} can be part of the code
    if item.is_code != Some(true) {
      final_text = fill_dates(&final_text, &settings_map, &[]);
    }

    match manager.write_text(final_text) {
      Ok(_) => "ok".to_string(),
      Err(e) => write_error(e),
    }
  } else {
    "Item is not valid".to_string()
  }
}

#[tauri::command(async)]
pub async fn copy_paste_clip_item_from_menu(
  app_handle: AppHandle,
  item_id: String,
  delay: i32,
) -> String {
  let is_link_or_app = copy_clip_item(app_handle.clone(), item_id.clone(), true).await;

  if is_link_or_app == "link_or_app".to_string() {
    return "ok".to_string();
  }

  if is_link_or_app == "ok".to_string() {
    let item = match get_item_by_id(item_id.clone()) {
      Ok(i) => i,
      Err(e) => {
        eprintln!("Failed to find item: {}", e);
        return "Item not found".to_string();
      }
    };

    if let Some(item_options) = item.item_options {
      if let Ok(item_field) = serde_json::from_str::<ItemField>(&item_options) {
        if let Some(key_press) = item_field.press_keys_after_paste {
          if delay > 0 {
            tokio::time::sleep(tokio::time::Duration::from_secs(delay as u64)).await;
          }

          let result = paste_clipboard(&app_handle, 0);
          if result != "ok" {
            return result;
          }

          tokio::time::sleep(tokio::time::Duration::from_millis(300)).await;

          simulate_key_press(&key_press).await;

          return "ok".to_string();
        }
      }
    }

    if delay > 0 {
      tokio::time::sleep(tokio::time::Duration::from_secs(delay as u64)).await;
    }

    return paste_clipboard(&app_handle, 0);
  }

  is_link_or_app
}

#[tauri::command(async)]
pub async fn copy_paste_clip_item(
  app_handle: AppHandle,
  item_id: String,
  delay: i32,
  is_copy_only: bool,
) -> String {
  // Otherwise the content from before would be pasted
  let result = copy_clip_item(app_handle.clone(), item_id.clone(), false).await;
  if result != "ok" {
    return result;
  }
  if is_copy_only {
    return "ok".to_string();
  }
  // Get the item by id
  let item = match get_item_by_id(item_id.clone()) {
    Ok(i) => i,
    Err(e) => {
      eprintln!("Failed to find item: {}", e);
      return "Item not found".to_string();
    }
  };

  if let Some(item_options) = item.item_options {
    if let Ok(item_field) = serde_json::from_str::<ItemField>(&item_options) {
      if let Some(key_press) = item_field.press_keys_after_paste {
        let result = paste_clipboard(&app_handle, delay);
        if result != "ok" {
          return result;
        }

        tokio::time::sleep(tokio::time::Duration::from_millis(300)).await;

        // Simulate the key press
        simulate_key_press(&key_press).await;

        return "ok".to_string();
      }
    }
  }

  paste_clipboard(&app_handle, delay)
}

#[tauri::command(async)]
pub async fn run_form_fill(
  app_handle: AppHandle,
  form_options: FormOptions,
) -> Result<String, String> {
  // It pastes and presses keys in another app. A form that only opens a link, or only waits, needs no permission.
  let presses_keys = form_options
    .fields
    .iter()
    .filter(|f| f.is_enable.unwrap_or(false))
    .any(|f| {
      if f.is_delay_only == Some(true) {
        false
      } else if f.is_press_keys_only == Some(true) {
        f.press_keys_after_paste.is_some()
      } else {
        f.value.is_some()
      }
    });
  if presses_keys && !crate::commands::app_commands::can_press_keys(&app_handle) {
    return Ok(crate::commands::app_commands::NO_ACCESSIBILITY.to_string());
  }

  let manager = app_handle.clipboard();

  if let Some(open_url) = &form_options.open_url {
    if form_options.is_open_url_disabled != Some(true) {
      opener::open(ensure_url_prefix(open_url))
        .map_err(|e| format!("Failed to open url: {}", e))?;
      tokio::time::sleep(tokio::time::Duration::from_secs(1)).await;
    }
  }

  for field in form_options
    .fields
    .iter()
    .filter(|f| f.is_enable.unwrap_or(false))
  {
    if let Some(true) = field.is_delay_only {
      let delay_seconds = field
        .value
        .as_deref()
        .unwrap_or_default()
        .trim_end_matches('s')
        .parse::<u64>()
        .unwrap_or(0);

      if delay_seconds > 0 {
        tokio::time::sleep(tokio::time::Duration::from_secs(delay_seconds)).await;
      }
      continue;
    }
    if let Some(true) = field.is_press_keys_only {
      if let Some(value) = &field.press_keys_after_paste {
        tokio::time::sleep(tokio::time::Duration::from_millis(300)).await;
        simulate_key_press(value).await;
      }
      continue;
    }
    if let Some(value) = &field.value {
      tokio::time::sleep(tokio::time::Duration::from_millis(300)).await;

      manager
        .write_text(value.clone())
        .map_err(|e| format!("Failed to write to clipboard: {}", e))?;

      tokio::time::sleep(tokio::time::Duration::from_millis(300)).await;

      // The permission can be turned off while the form runs: then PasteBar has opened its dialog, and stops
      let pasted = paste_clipboard(&app_handle, 0);
      if pasted != "ok" {
        return Ok(pasted);
      }

      // Handle key presses after paste
      if let Some(key_press) = &field.press_keys_after_paste {
        tokio::time::sleep(tokio::time::Duration::from_millis(300)).await;
        simulate_key_press(key_press).await;
      }
    }
  }

  Ok("ok".to_string())
}

#[tauri::command]
pub fn run_template_fill(
  app_handle: AppHandle,
  template_value: Option<String>,
  template_options: Vec<TemplateOption>,
  is_preview: Option<bool>,
) -> Result<String, String> {
  let manager = app_handle.clipboard();
  let mut replaced_template = template_value.unwrap_or_default();

  if replaced_template.is_empty() || replaced_template == "null" {
    return Ok("".to_string());
  }

  // Get global templates from settings for use in the loop
  let settings_map = app_handle.state::<AppSettings>().all();
  
  // Get global templates from settings
  let global_templates_enabled = settings_map
    .get("globalTemplatesEnabled")
    .and_then(|s| s.value_bool)
    .unwrap_or(false);
  
  let global_templates_json = settings_map
    .get("globalTemplates")
    .and_then(|s| s.value_text.as_ref())
    .cloned()
    .unwrap_or_else(|| "[]".to_string());
  
  let global_templates: Vec<serde_json::Value> = serde_json::from_str(&global_templates_json)
    .unwrap_or_else(|_| Vec::new());

  // Before the values of the fields, which can have these words in them
  let is_own_template = |name: &str| {
    global_templates_enabled
      && global_templates.iter().any(|template| {
        template["isEnabled"] == true
          && template["name"].as_str().is_some_and(|own| own.eq_ignore_ascii_case(name))
      })
  };
  let own_names: Vec<&str> = template_options
    .iter()
    .filter_map(|field| field.label.as_deref())
    .chain(["date", "time", "datetime"].into_iter().filter(|name| is_own_template(name)))
    .collect();
  replaced_template = fill_dates(&replaced_template, &settings_map, &own_names);

  for field in template_options
    .iter()
    .filter(|f| f.is_enable.unwrap_or(false))
  {
    if let Some(true) = field.is_enable {
      let field_value = if field.is_global.unwrap_or(false) && global_templates_enabled {
        // For global templates, fetch the current value from global templates
        let field_label = field.label.as_deref().unwrap_or_default();
        global_templates
          .iter()
          .find(|gt| {
            gt.get("name")
              .and_then(|n| n.as_str())
              .map(|n| n.eq_ignore_ascii_case(field_label))
              .unwrap_or(false)
              && gt.get("isEnabled").and_then(|e| e.as_bool()).unwrap_or(false)
          })
          .and_then(|gt| gt.get("value"))
          .and_then(|v| v.as_str())
          .map(|s| s.to_string())
          .or_else(|| field.value.clone())
      } else {
        field.value.clone()
      };
      
      if let Some(value) = field_value {
        let regex = regex::Regex::new(&format!(
          r"(?i)\{{\{{\s*{}\s*\}}\}}",
          regex::escape(field.label.as_deref().unwrap_or_default())
        ))
        .map_err(|e| format!("Invalid regex: {}", e))?;

        if field
          .label
          .as_deref()
          .unwrap_or_default()
          .eq_ignore_ascii_case("clipboard")
        {
          let clipboard_text = manager.read_text().unwrap_or_default();

          if is_preview.unwrap_or(false) && field.is_value_masked.unwrap_or(false) {
            replaced_template = regex
              .replace_all(
                &replaced_template,
                regex::NoExpand(&mask_value(&clipboard_text)),
              )
              .to_string();
            continue;
          }

          replaced_template = regex
            .replace_all(&replaced_template, regex::NoExpand(&clipboard_text))
            .to_string();
        } else {
          replaced_template = regex
            .replace_all(&replaced_template, regex::NoExpand(value.as_str()))
            .to_string();
        }
      }
    }
  }

  // Remove any unmatched template placeholders
  replaced_template = regex::Regex::new(r"(?i)\{\{\s*[^}]*\s*\}\}")
    .unwrap()
    .replace_all(&replaced_template, "")
    .to_string();

  // Apply remaining global templates that weren't handled as local fields
  let final_text = apply_global_templates(&replaced_template, &settings_map);

  Ok(final_text)
}

/// Presses Cmd+V (Ctrl+V) in the app in front, after `delay` seconds. Without the accessibility permission
/// it presses nothing, opens the dialog that asks for it at once, before the delay, and answers
/// `NO_ACCESSIBILITY`.
pub fn paste_clipboard(app_handle: &AppHandle, delay: i32) -> String {
  if !crate::commands::app_commands::can_press_keys(app_handle) {
    return crate::commands::app_commands::NO_ACCESSIBILITY.to_string();
  }

  if delay > 0 {
    thread::sleep(Duration::from_secs(delay as u64));
  }

  VKey.press_paste();

  "ok".to_string()
}

fn handle_response(app_handle: &AppHandle, item_id: String, content: String) {
  let updated_data = UpdatedItemData {
    command_request_output: Some(content),
    ..Default::default()
  };

  update_item_by_id(item_id, updated_data);
  let _ = app_handle.emit("clips://clips-monitor/update", "update".to_string());
}

async fn simulate_key_press(key_press: &ClipFormKeyPress) {
  match key_press {
    ClipFormKeyPress::Enter => {
      VKey.press_enter();
    }
    ClipFormKeyPress::Tab => {
      VKey.press_tab();
    }
    ClipFormKeyPress::TabTab => {
      VKey.press_tab();
      VKey.press_tab();
    }
    ClipFormKeyPress::EnterEnter => {
      VKey.press_enter();
      VKey.press_enter();
    }
    ClipFormKeyPress::TabTabTab => {
      VKey.press_tab();
      VKey.press_tab();
      VKey.press_tab();
    }
    ClipFormKeyPress::TabEnter => {
      VKey.press_tab();
      VKey.press_enter();
    }
    ClipFormKeyPress::TabTabEnter => {
      VKey.press_tab();
      VKey.press_tab();
      VKey.press_enter()
    }
  }
}

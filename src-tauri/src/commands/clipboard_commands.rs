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
  remove_special_bbcode_tags, without_mask_wrapper,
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
  // Space ticks the checkbox in focus; Tab, Space the one after the field. With a Tab after it, the focus goes
  // on to the next field.
  Space,
  TabSpace,
  SpaceTab,
  TabSpaceTab,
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
  copy_clip_item_with(app_handle, item_id, copy_from_menu, None, FormRun::All, None, &mut Ran::default())
    .await
}

/// What `copy_clip_item_with` found in the clip that it ran
#[derive(Default)]
pub(crate) struct Ran {
  pub is_form: bool,
  /// Its options, with the keys to press after the paste: the paste presses the keys of this clip
  pub item_options: Option<String>,
}

/// Which forms a copy runs. Decided on the clip that it reads, which an edit cannot change meanwhile.
#[derive(Clone, Copy, PartialEq)]
enum FormRun {
  All,
  /// None: their key presses would go to the window in front
  Refused,
  /// Only a form that opens its link and presses no keys: there is no window to press them in
  WithoutKeys,
}

/// The answer when a clip was changed in another window since it was chosen, and was not run. Said as a failed
/// paste.
pub(crate) const CLIP_CHANGED: &str = "The clip was changed since it was chosen";

/// `copy_clip_item`; a form it runs stops when another app comes in front than `form_target`. `ran`: what
/// the clip it read is. `shown`: the fields of the clip as the page showed it (CLIP_RUN_FIELDS); the clip
/// that is read here, and runs, must be so still.
async fn copy_clip_item_with(
  app_handle: AppHandle,
  item_id: String,
  copy_from_menu: bool,
  form_target: Option<isize>,
  form_run: FormRun,
  shown: Option<&serde_json::Value>,
  ran: &mut Ran,
) -> String {
  // Fetch the item from the database
  let item = match get_item_by_id(item_id.clone()) {
    Ok(i) => i,
    Err(e) => {
      eprintln!("Failed to find item: {}", e);
      return "Item not found".to_string();
    }
  };
  // Changed in another window since it was chosen, as a command or a form for example: not run
  if shown.is_some_and(|shown| !is_same_run(&item, shown)) {
    return CLIP_CHANGED.to_string();
  }
  ran.is_form = item.is_form == Some(true);
  ran.item_options = item.item_options.clone();

  let manager = app_handle.clipboard();

  if let (Some(true), true) = (item.is_link, copy_from_menu) {
    match &item.value {
      // A Secret link opens its URL, not its mask
      Some(link) => match opener::open(ensure_url_or_email_prefix(without_mask_wrapper(link))) {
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
    if form_run == FormRun::Refused {
      return "A form is not copied".to_string();
    }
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

      if form_run == FormRun::WithoutKeys && form_presses_keys(&all_options.form_options) {
        return form_stopped(&app_handle).unwrap_or_else(|e| e);
      }
      fill_form(app_handle, all_options.form_options, form_target)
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
          // Locked while it ran: the result is not put on the clipboard
          if crate::app_lock::is_locked(&app_handle) {
            return LOCKED.to_string();
          }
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
          // Locked while it ran: the result is not put on the clipboard
          if crate::app_lock::is_locked(&app_handle) {
            return LOCKED.to_string();
          }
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

          // Locked while it ran: the result is not put on the clipboard
          if crate::app_lock::is_locked(&app_handle) {
            return LOCKED.to_string();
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
          // As form fill does: the clipboard monitor of PasteBar reads the copy first
          tokio::time::sleep(tokio::time::Duration::from_millis(300)).await;

          let result = paste_clipboard(&app_handle, 0);
          if result != "ok" {
            return result;
          }

          tokio::time::sleep(tokio::time::Duration::from_millis(300)).await;

          simulate_key_press(&key_press, None).await;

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
  paste_copied_clip_item(&app_handle, &item_id, delay, None, None).await
}

/// The paste of `copy_paste_clip_item`, once the clip is on the clipboard: with its key press after paste
/// `target`: the app the paste is for, from `foreground_target`. When another one comes in front before the paste,
/// the clip stays copied only; after the paste, its key press is not sent. `None`: no check, as after a paste delay,
/// when the user chooses where it goes.
pub(crate) async fn paste_copied_clip_item(
  app_handle: &AppHandle,
  item_id: &str,
  delay: i32,
  target: Option<isize>,
  // The options of the clip that was run and copied (`Ran`): changed since, a request ran meanwhile, its keys
  // would be others than the ones of that clip. Then it stays copied only.
  ran_options: Option<&Option<String>>,
) -> String {
  let item = match get_item_by_id(item_id.to_string()) {
    Ok(i) => i,
    Err(e) => {
      eprintln!("Failed to find item: {}", e);
      return "Item not found".to_string();
    }
  };
  if ran_options.is_some_and(|options| *options != item.item_options) {
    return copied_only(app_handle);
  }
  // Locked while it was copied, a request can take seconds
  if crate::app_lock::is_locked(app_handle) {
    return LOCKED.to_string();
  }

  if let Some(item_options) = item.item_options {
    if let Ok(item_field) = serde_json::from_str::<ItemField>(&item_options) {
      if let Some(key_press) = item_field.press_keys_after_paste {
        // As form fill does: the clipboard monitor of PasteBar reads the copy first. Pasted at once, the app
        // can find the clipboard open, paste nothing, and only get the key press.
        tokio::time::sleep(tokio::time::Duration::from_millis(300)).await;
        if crate::app_lock::is_locked(app_handle) {
          return LOCKED.to_string();
        }
        if is_target_gone(target) {
          return copied_only(app_handle);
        }
        let result = paste_clipboard(app_handle, delay);
        if result != "ok" {
          return result;
        }

        tokio::time::sleep(tokio::time::Duration::from_millis(300)).await;

        // Simulate the key press, not in another app, and not when PasteBar was locked meanwhile
        if !crate::app_lock::is_locked(app_handle) && !is_target_gone(target) {
          simulate_key_press(&key_press, target).await;
        }

        return "ok".to_string();
      }
    }
  }

  // Not into another app that came in front while the item was read
  if is_target_gone(target) {
    return copied_only(app_handle);
  }
  paste_clipboard(app_handle, delay)
}

/// What is in front, to paste into: the window on Windows, the app and its front window on macOS. `None`
/// when it cannot be read.
pub(crate) fn foreground_target() -> Option<isize> {
  #[cfg(target_os = "windows")]
  {
    Some(unsafe { winapi::um::winuser::GetForegroundWindow() } as isize).filter(|hwnd| *hwnd != 0)
  }
  // The app in front and its front window: another window of the same app, such as a second browser
  // window, is another target too
  #[cfg(not(target_os = "windows"))]
  {
    active_win_pos_rs::get_active_window().ok().map(|window| {
      let window_number = window.window_id.parse::<u32>().unwrap_or(0);
      (((window.process_id as i64) << 32) | window_number as i64) as isize
    })
  }
}

/// Something else than `target` is in front now, or nothing can be read any more. Not when `target` was
/// not known: then it is pasted as before.
pub(crate) fn is_target_gone(target: Option<isize>) -> bool {
  // Nothing to compare with: the window in front is not read
  let Some(target) = target else {
    return false;
  };
  foreground_target() != Some(target)
}

/// `target` is a PasteBar window (on macOS, PasteBar itself): a paste would go to PasteBar
pub(crate) fn is_pastebar_target(app_handle: &AppHandle, target: Option<isize>) -> bool {
  let Some(target) = target else {
    return false;
  };
  #[cfg(target_os = "windows")]
  {
    app_handle
      .webview_windows()
      .values()
      .any(|window| window.hwnd().is_ok_and(|own| own.0 as isize == target))
  }
  // The process, without the window number
  #[cfg(not(target_os = "windows"))]
  {
    let _ = app_handle;
    (target as i64 >> 32) == std::process::id() as i64
  }
}

/// The answer when PasteBar was locked while a paste waited or ran: nothing more is pasted or pressed
pub(crate) const LOCKED: &str = "locked";

/// PasteBar was locked meanwhile, or another app came in front: a form stops before its next step
fn form_stop(app_handle: &AppHandle, target: Option<isize>) -> Option<Result<String, String>> {
  if crate::app_lock::is_locked(app_handle) {
    return Some(Ok(LOCKED.to_string()));
  }
  is_target_gone(target).then(|| form_stopped(app_handle))
}

/// Pastes what was copied, unless another app came in front meanwhile: then it stays on the clipboard
pub(crate) fn paste_copied(app_handle: &AppHandle, copy_result: String, target: Option<isize>) -> String {
  if copy_result != "ok" {
    return copy_result;
  }
  // Locked while it was copied
  if crate::app_lock::is_locked(app_handle) {
    return LOCKED.to_string();
  }
  if is_target_gone(target) {
    return copied_only(app_handle);
  }
  paste_clipboard(app_handle, 0)
}

/// The clip stays on the clipboard, to paste by hand
pub(crate) fn copied_only(app_handle: &AppHandle) -> String {
  use tauri_plugin_dialog::DialogExt;
  app_handle
    .dialog()
    .message(crate::services::translations::translations::Translations::get(
      // With the paste shortcut of each
      if cfg!(target_os = "macos") {
        "quick_paste_copied_only"
      } else {
        "paste_copied_only_ctrl_v"
      },
    ))
    .title("PasteBar")
    .show(|_| {});
  crate::quick_paste::COPIED_ONLY.to_string()
}

/// It pastes and presses keys in another app. A form that only opens a link, or only waits, needs no permission.
fn form_presses_keys(form_options: &FormOptions) -> bool {
  form_options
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
    })
}

/// What decides what a clip does when it runs, named as the clips list gives them to the page
pub(crate) const CLIP_RUN_FIELDS: [&str; 16] = [
  "value",
  // Copied when it has no value
  "name",
  "imagePathFullRes",
  // A new image under the same path
  "imageHash",
  // Its dates are not filled in
  "isCode",
  "isForm",
  "isTemplate",
  "isCommand",
  "isWebRequest",
  "isWebScraping",
  "isLink",
  "isPath",
  "isImage",
  "formTemplateOptions",
  "requestOptions",
  "itemOptions",
];

/// Whether the clip is saved as the page showed it (`shown`, its CLIP_RUN_FIELDS): changed in another window
/// since, as a command or a form for example, it would do something else than the clip that was chosen.
fn is_same_run(item: &crate::models::Item, shown: &serde_json::Value) -> bool {
  let Ok(saved) = serde_json::to_value(item) else {
    return false;
  };
  let null = serde_json::Value::Null;
  CLIP_RUN_FIELDS
    .iter()
    .all(|field| saved.get(*field).unwrap_or(&null) == shown.get(*field).unwrap_or(&null))
}

/// A form that only opens a link, or only waits, presses no keys: it needs no permission for that
// Used by the macOS paste only: on Windows the paste reads the clip once, see copy_clip_item_without_keys
#[cfg_attr(not(target_os = "macos"), allow(dead_code))]
pub(crate) fn is_form_without_keys(item_id: &str) -> bool {
  get_item_by_id(item_id.to_string()).is_ok_and(|item| {
    item.is_form == Some(true)
      && item
        .form_template_options
        .and_then(|options| serde_json::from_str::<FormTemplateOptions>(&options).ok())
        .is_some_and(|options| !form_presses_keys(&options.form_options))
  })
}

/// Runs a clip as `copy_clip_item` does, for a paste into `target` (Quick Paste, or the paste that
/// hides PasteBar). A form stops when another app comes in front than `target`. Returns the result, and
/// whether the clip that ran was a form.
pub(crate) async fn copy_clip_item_for(
  app_handle: AppHandle,
  item_id: String,
  target: Option<isize>,
  shown: Option<&serde_json::Value>,
) -> (String, Ran) {
  let mut ran = Ran::default();
  let result =
    copy_clip_item_with(app_handle, item_id, false, target, FormRun::All, shown, &mut ran).await;
  (result, ran)
}

/// Runs a clip when no window can be pasted into: a form that presses keys stops, one that only opens its link
/// opens it. Returns the result, and whether the clip was a form.
pub(crate) async fn copy_clip_item_without_keys(
  app_handle: AppHandle,
  item_id: String,
  shown: Option<&serde_json::Value>,
) -> (String, bool) {
  let mut ran = Ran::default();
  let result = copy_clip_item_with(
    app_handle,
    item_id,
    false,
    None,
    FormRun::WithoutKeys,
    shown,
    &mut ran,
  )
  .await;
  (result, ran.is_form)
}

/// Copies a clip, and does not run it when it is a form: its key presses would go to the window in front
pub(crate) async fn copy_clip_item_not_form(
  app_handle: AppHandle,
  item_id: String,
  shown: Option<&serde_json::Value>,
) -> String {
  copy_clip_item_with(app_handle, item_id, false, None, FormRun::Refused, shown, &mut Ran::default())
    .await
}

/// Another app came in front while a form fills its fields: the rest is not typed into it
pub(crate) fn form_stopped(app_handle: &AppHandle) -> Result<String, String> {
  use tauri_plugin_dialog::DialogExt;
  eprintln!("Form stopped: another app came in front");
  app_handle
    .dialog()
    .message(crate::services::translations::translations::Translations::get(
      "form_stopped",
    ))
    .title("PasteBar")
    .show(|_| {});
  Ok(crate::quick_paste::FORM_STOPPED.to_string())
}

#[tauri::command(async)]
pub async fn run_form_fill(
  app_handle: AppHandle,
  form_options: FormOptions,
) -> Result<String, String> {
  fill_form(app_handle, form_options, None).await
}

/// Fills a form. With a `target`, it stops when another app comes in front than that one.
async fn fill_form(
  app_handle: AppHandle,
  form_options: FormOptions,
  mut target: Option<isize>,
) -> Result<String, String> {
  if form_presses_keys(&form_options) && !crate::commands::app_commands::can_press_keys(&app_handle) {
    return Ok(crate::commands::app_commands::NO_ACCESSIBILITY.to_string());
  }

  let manager = app_handle.clipboard();

  if let Some(open_url) = &form_options.open_url {
    if form_options.is_open_url_disabled != Some(true) {
      opener::open(ensure_url_prefix(open_url))
        .map_err(|e| format!("Failed to open url: {}", e))?;
      tokio::time::sleep(tokio::time::Duration::from_secs(1)).await;
      // The page that was opened is filled. Stopped when no app in front can be read then.
      if target.is_some() {
        target = foreground_target();
        if target.is_none() {
          return form_stopped(&app_handle);
        }
      }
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
        if let Some(stop) = form_stop(&app_handle, target) {
          return stop;
        }
        if !simulate_key_press(value, target).await {
          return form_stopped(&app_handle);
        }
      }
      continue;
    }
    if let Some(value) = &field.value {
      tokio::time::sleep(tokio::time::Duration::from_millis(300)).await;
      // Not even copied when another app came in front during a delay: it would replace what was copied there
      if let Some(stop) = form_stop(&app_handle, target) {
        return stop;
      }

      manager
        .write_text(value.clone())
        .map_err(|e| format!("Failed to write to clipboard: {}", e))?;

      tokio::time::sleep(tokio::time::Duration::from_millis(300)).await;
      if let Some(stop) = form_stop(&app_handle, target) {
        return stop;
      }

      // The permission can be turned off while the form runs: then PasteBar has opened its dialog, and stops
      let pasted = paste_clipboard(&app_handle, 0);
      if pasted != "ok" {
        return Ok(pasted);
      }

      // Handle key presses after paste
      if let Some(key_press) = &field.press_keys_after_paste {
        tokio::time::sleep(tokio::time::Duration::from_millis(300)).await;
        if let Some(stop) = form_stop(&app_handle, target) {
          return stop;
        }
        if !simulate_key_press(key_press, target).await {
          return form_stopped(&app_handle);
        }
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

/// One key of a "Key Press After Paste"
#[derive(Clone, Copy)]
enum FormKey {
  Tab,
  Enter,
  Space,
}

/// The keys of a "Key Press After Paste", in order
fn form_keys(key_press: &ClipFormKeyPress) -> &'static [FormKey] {
  match key_press {
    ClipFormKeyPress::Enter => &[FormKey::Enter],
    ClipFormKeyPress::Tab => &[FormKey::Tab],
    ClipFormKeyPress::TabTab => &[FormKey::Tab, FormKey::Tab],
    ClipFormKeyPress::EnterEnter => &[FormKey::Enter, FormKey::Enter],
    ClipFormKeyPress::TabTabTab => &[FormKey::Tab, FormKey::Tab, FormKey::Tab],
    ClipFormKeyPress::TabEnter => &[FormKey::Tab, FormKey::Enter],
    ClipFormKeyPress::TabTabEnter => &[FormKey::Tab, FormKey::Tab, FormKey::Enter],
    ClipFormKeyPress::Space => &[FormKey::Space],
    ClipFormKeyPress::TabSpace => &[FormKey::Tab, FormKey::Space],
    ClipFormKeyPress::SpaceTab => &[FormKey::Space, FormKey::Tab],
    ClipFormKeyPress::TabSpaceTab => &[FormKey::Tab, FormKey::Space, FormKey::Tab],
  }
}

/// Presses the keys. With a `target`, it stops before a key when another app came in front, and answers false.
async fn simulate_key_press(key_press: &ClipFormKeyPress, target: Option<isize>) -> bool {
  for (index, key) in form_keys(key_press).iter().enumerate() {
    if index > 0 && is_target_gone(target) {
      return false;
    }
    match key {
      FormKey::Tab => VKey.press_tab(),
      FormKey::Enter => VKey.press_enter(),
      FormKey::Space => VKey.press_space(),
    }
  }
  true
}

#[cfg(test)]
mod clip_run_tests {
  use super::*;

  fn item(fields: serde_json::Value) -> crate::models::Item {
    let mut all = serde_json::json!({
      "itemId": "c1", "name": "c1", "isActive": true, "isDisabled": false, "isDeleted": false,
      "isFolder": false, "isSeparator": false, "isBoard": false, "isMenu": false, "isClip": true,
      "layoutSplit": 1, "createdAt": 0, "updatedAt": 0,
      "createdDate": "2026-12-11T00:00:00", "updatedDate": "2026-12-11T00:00:00"
    });
    all.as_object_mut().unwrap().extend(fields.as_object().unwrap().clone());
    serde_json::from_value(all).unwrap()
  }

  #[test]
  fn every_run_field_is_a_field_of_a_clip() {
    // A name that is not one would never be equal to what the page shows: no clip would run
    let saved = serde_json::to_value(item(serde_json::json!({}))).unwrap();
    for field in CLIP_RUN_FIELDS {
      assert!(saved.get(field).is_some(), "{} is not a field of a clip", field);
    }
  }

  #[test]
  fn a_clip_runs_only_as_it_was_shown() {
    let text = item(serde_json::json!({ "value": "hello", "isText": true }));
    // As the page shows it: the fields it does not have are null
    assert!(is_same_run(&text, &serde_json::json!({ "name": "c1", "value": "hello", "isCommand": null })));
    assert!(is_same_run(&text, &serde_json::json!({ "name": "c1", "value": "hello" })));
    // Changed into a command, its text changed, or renamed (its name is copied when it has no value)
    let command = item(serde_json::json!({ "value": "echo hi", "isCommand": true }));
    assert!(!is_same_run(&command, &serde_json::json!({ "name": "c1", "value": "echo hi" })));
    assert!(!is_same_run(&text, &serde_json::json!({ "name": "c1", "value": "hello!" })));
    assert!(!is_same_run(&text, &serde_json::json!({ "name": "c2", "value": "hello" })));
  }
}

use arboard::{Clipboard, ImageData};
use base64::{engine::general_purpose, Engine as _};
use clipboard_master::{CallbackResult, ClipboardHandler, Master};
use image::GenericImageView;
use image::{ImageBuffer, RgbaImage};
use std::borrow::Cow;
use std::fs::File;
use std::io::Read;
use std::{
  collections::HashMap,
  sync::{Arc, Mutex},
};
use tauri::{self};
use tauri::{
  plugin::{Builder, TauriPlugin},
  Manager, Runtime,
};

// Windows-specific clipboard handling
#[cfg(target_os = "windows")]
use clipboard_win::{formats, get_clipboard};

use active_win_pos_rs::get_active_window;

use crate::cron_jobs;
use crate::models::Setting;
use crate::services::history_service;
use crate::services::utils::debug_output;

// How long to wait before reading a changed clipboard.
//
// .NET and other OLE apps first offer their data on request and then store it right
// away. Reading in between keeps the clipboard open while Windows asks that app for
// the data, and the app cannot answer because it is waiting for the clipboard. It
// gives up after about a second with CLIPBRD_E_CANT_OPEN.
#[cfg(target_os = "windows")]
const CLIPBOARD_SETTLE_DELAY: std::time::Duration = std::time::Duration::from_millis(50);

// Read anyway when an app keeps changing the clipboard
#[cfg(target_os = "windows")]
const CLIPBOARD_SETTLE_ATTEMPTS: usize = 10;

#[cfg(target_os = "windows")]
const CLIPBOARD_READ_ATTEMPTS: usize = 3;

fn get_active_app_name() -> Option<String> {
  get_active_window()
    .ok()
    .map(|active_window| active_window.app_name)
}

/// Where the clipboard content comes from.
struct ClipboardSource {
  /// The app to show in history
  app_name: Option<String>,
  /// Every app that was in front since the copy. Some password managers give focus back
  /// right after copying, so one of these may be the real source.
  possible_app_names: Vec<String>,
}

impl ClipboardSource {
  fn new(app_name: Option<String>) -> Self {
    Self {
      possible_app_names: app_name.iter().cloned().collect(),
      app_name,
    }
  }

  fn may_be_one_of(&self, app_names: &[String]) -> bool {
    self.possible_app_names.iter().any(|possible_app_name| {
      app_names
        .iter()
        .any(|app_name| app_name.to_lowercase() == possible_app_name.to_lowercase())
    })
  }
}

/// Waits until the clipboard has not changed for a moment.
#[cfg(target_os = "windows")]
fn wait_for_settled_clipboard<T: PartialEq>(
  get_sequence_number: impl Fn() -> T,
  get_app_name: impl Fn() -> Option<String>,
  wait: impl Fn(),
) -> (T, ClipboardSource) {
  let mut sequence_number = get_sequence_number();
  let mut source = ClipboardSource::new(get_app_name());

  for _ in 0..CLIPBOARD_SETTLE_ATTEMPTS {
    wait();
    source.possible_app_names.extend(get_app_name());

    let new_sequence_number = get_sequence_number();
    if new_sequence_number == sequence_number {
      break;
    }
    sequence_number = new_sequence_number;
  }

  (sequence_number, source)
}

/// Reads the clipboard again when it changed while it was being read, so that the content
/// always belongs to the sequence number and source. Reading can change the number by
/// itself, when an app only provides its data on request.
#[cfg(target_os = "windows")]
fn read_unchanged_clipboard<T: PartialEq, R>(
  sequence_number: &mut T,
  source: &mut ClipboardSource,
  read: impl Fn() -> R,
  get_sequence_number: impl Fn() -> T,
  get_app_name: impl Fn() -> Option<String>,
) -> R {
  for _ in 1..CLIPBOARD_READ_ATTEMPTS {
    let content = read();

    let new_sequence_number = get_sequence_number();
    if new_sequence_number == *sequence_number {
      return content;
    }
    *sequence_number = new_sequence_number;
    source.possible_app_names.extend(get_app_name());
  }

  read()
}

#[derive(Debug)]
pub struct LanguageDetectOptions {
  pub should_detect_language: bool,
  pub min_lines_required: usize,
  pub enabled_languages: Vec<String>,
  pub prioritized_languages: Vec<String>,
  pub auto_mask_words_list: Vec<String>,
}

struct ClipboardMonitor<R>
where
  R: Runtime,
{
  // window: tauri::Window,
  app_handle: tauri::AppHandle<R>,
  running: Arc<Mutex<bool>>,
  clipboard_manager: Arc<Mutex<ClipboardManager>>,
  #[cfg(target_os = "windows")]
  last_sequence_number: Option<std::num::NonZeroU32>,
}

impl<R> ClipboardMonitor<R>
where
  R: Runtime,
{
  fn new(
    app_handle: tauri::AppHandle<R>,
    running: Arc<Mutex<bool>>,
    clipboard_manager: Arc<Mutex<ClipboardManager>>,
  ) -> Self {
    Self {
      app_handle: app_handle,
      running,
      clipboard_manager,
      #[cfg(target_os = "windows")]
      last_sequence_number: None,
    }
  }

  fn is_history_enabled(&self) -> bool {
    let app_settings = self.app_handle.state::<Mutex<HashMap<String, Setting>>>();
    let settings_map = app_settings.lock().unwrap();
    settings_map
      .get("isHistoryEnabled")
      .and_then(|setting| setting.value_bool)
      .unwrap_or(true)
  }
}

impl<R> ClipboardHandler for ClipboardMonitor<R>
where
  R: Runtime,
{
  fn on_clipboard_change(&mut self) -> CallbackResult {
    // Also checked below, in case it is turned off during the wait
    if !self.is_history_enabled() {
      println!("History capturing is disabled, no event will be send!");
      return CallbackResult::Next;
    }

    // Offering and storing the data are two changes. When the first one was handled
    // after both, there is nothing new for the second.
    #[cfg(target_os = "windows")]
    if clipboard_win::seq_num().is_some()
      && clipboard_win::seq_num() == self.last_sequence_number
    {
      return CallbackResult::Next;
    }

    #[cfg(target_os = "windows")]
    let (mut sequence_number, mut source) =
      wait_for_settled_clipboard(clipboard_win::seq_num, get_active_app_name, || {
        std::thread::sleep(CLIPBOARD_SETTLE_DELAY)
      });

    #[cfg(not(target_os = "windows"))]
    let source = ClipboardSource::new(get_active_app_name());

    let clipboard_manager = self.clipboard_manager.lock().unwrap();
    let app_settings = self.app_handle.state::<Mutex<HashMap<String, Setting>>>();
    let settings_map = app_settings.lock().unwrap();

    if let Some(setting) = settings_map.get("isHistoryEnabled") {
      if let Some(value_bool) = setting.value_bool {
        if !value_bool {
          println!("History capturing is disabled, no event will be send!");
          return CallbackResult::Next; // Return early if history capturing is disabled
        }
      }
    }

    #[cfg(target_os = "windows")]
    let clipboard_text = read_unchanged_clipboard(
      &mut sequence_number,
      &mut source,
      || clipboard_manager.read_text(),
      clipboard_win::seq_num,
      get_active_app_name,
    );

    #[cfg(not(target_os = "windows"))]
    let clipboard_text = clipboard_manager.read_text();

    // Not after a failed read, so that the next event for this content tries again
    #[cfg(target_os = "windows")]
    if clipboard_text.is_ok() {
      self.last_sequence_number = sequence_number;
    }

    history_service::increment_history_insert_count();

    let current_count = *history_service::HISTORY_INSERT_COUNT.lock().unwrap();

    if current_count >= 200 {
      history_service::reset_history_insert_count();
      cron_jobs::run_pending_jobs();
    }

    let mut do_refresh_clipboard: Option<String> = None;

    let should_auto_star_on_double_copy = settings_map
      .get("isAutoFavoriteOnDoubleCopyEnabled")
      .and_then(|s| s.value_bool)
      .unwrap_or(true);

    if let Ok(mut text) = clipboard_text {
      let trim_text_history = settings_map
        .get("isHistoryAutoTrimOnCaputureEnabled")
        .and_then(|s| s.value_bool)
        .unwrap_or(true);

      if trim_text_history {
        text = text.trim().to_string();
      }

      if !text.is_empty() {
        let mut is_excluded = false;

        let text_min_length = settings_map
          .get("clipTextMinLength")
          .and_then(|s| s.value_int)
          .unwrap_or(0) as usize;

        let text_max_length = settings_map
          .get("clipTextMaxLength")
          .and_then(|s| s.value_int)
          .unwrap_or(5000) as usize;

        if text.len() < text_min_length || (text.len() > text_max_length && text_max_length > 0) {
          is_excluded = true;
        }

        if !is_excluded {
          if let Some(setting) = settings_map.get("isExclusionListEnabled") {
            if let Some(value_bool) = setting.value_bool {
              if value_bool {
                let exclusion_list: Vec<String> = settings_map
                  .get("historyExclusionList")
                  .and_then(|s| s.value_text.as_ref())
                  .map_or(Vec::new(), |exclusion_list_text| {
                    exclusion_list_text.lines().map(String::from).collect()
                  });

                is_excluded = text.lines().any(|line| {
                  exclusion_list
                    .iter()
                    .any(|item| line.to_lowercase().contains(&item.to_lowercase()))
                });
              }
            }
          }
        }

        if !is_excluded {
          if let Some(setting) = settings_map.get("isExclusionAppListEnabled") {
            if let Some(value_bool) = setting.value_bool {
              if value_bool {
                let exclusion_app_list: Vec<String> = settings_map
                  .get("historyExclusionAppList")
                  .and_then(|s| s.value_text.as_ref())
                  .map_or(Vec::new(), |exclusion_list_text| {
                    exclusion_list_text.lines().map(String::from).collect()
                  });

                is_excluded |= source.may_be_one_of(&exclusion_app_list);
              }
            }
          }
        }

        if !is_excluded {
          let should_detect_language = settings_map
            .get("isHistoryDetectLanguageEnabled")
            .and_then(|s| s.value_bool)
            .unwrap_or(true);

          let min_lines_required = settings_map
            .get("historyDetectLanguageMinLines")
            .and_then(|s| s.value_int)
            .unwrap_or(3) as usize;

          let enabled_languages: Vec<String> = settings_map
            .get("historyDetectLanguagesEnabledList")
            .and_then(|s| s.value_text.as_ref())
            .map_or(Vec::new(), |langs| {
              langs.split(',').map(String::from).collect()
            });

          let prioritized_languages: Vec<String> = settings_map
            .get("historyDetectLanguagesPrioritizedList")
            .and_then(|s| s.value_text.as_ref())
            .map_or(Vec::new(), |langs| {
              langs.split(',').map(String::from).collect()
            });

          let auto_mask_words_list = {
            if let Some(is_enabled) = settings_map
              .get("isAutoMaskWordsListEnabled")
              .and_then(|setting| setting.value_bool)
            {
              if is_enabled {
                settings_map
                  .get("autoMaskWordsList")
                  .and_then(|setting| setting.value_text.as_ref())
                  .map_or(Vec::new(), |exclusion_list_text| {
                    exclusion_list_text.lines().map(String::from).collect()
                  })
              } else {
                Vec::new()
              }
            } else {
              Vec::new()
            }
          };

          let detect_options = LanguageDetectOptions {
            should_detect_language,
            min_lines_required,
            enabled_languages,
            prioritized_languages,
            auto_mask_words_list,
          };

          do_refresh_clipboard = Some(history_service::add_clipboard_history_from_text(
            text,
            detect_options,
            should_auto_star_on_double_copy,
            source.app_name,
          ));
        }
      }
    } else {
      // Check if image capturing is disabled first (before accessing clipboard)
      let is_image_capture_disabled = settings_map
        .get("isImageCaptureDisabled")
        .and_then(|s| s.value_bool)
        .unwrap_or(false);

      if is_image_capture_disabled {
        debug_output(|| {
          println!("Image capturing is disabled, skipping image capture!");
        });
        return CallbackResult::Next;
      }

      // Only try to get image from clipboard if capture is enabled
      #[cfg(target_os = "windows")]
      let clipboard_image = read_unchanged_clipboard(
        &mut sequence_number,
        &mut source,
        || clipboard_manager.get_image_binary(),
        clipboard_win::seq_num,
        get_active_app_name,
      );

      #[cfg(not(target_os = "windows"))]
      let clipboard_image = clipboard_manager.get_image_binary();

      if let Ok(image_binary) = clipboard_image {
        #[cfg(target_os = "windows")]
        {
          self.last_sequence_number = sequence_number;
        }

        let mut is_app_excluded = false;

        if let Some(setting) = settings_map.get("isExclusionAppListEnabled") {
          if let Some(value_bool) = setting.value_bool {
            if value_bool {
              let exclusion_app_list: Vec<String> = settings_map
                .get("historyExclusionAppList")
                .and_then(|s| s.value_text.as_ref())
                .map_or(Vec::new(), |exclusion_list_text| {
                  exclusion_list_text.lines().map(String::from).collect()
                });

              is_app_excluded |= source.may_be_one_of(&exclusion_app_list);
            }
          }
        }

        if !is_app_excluded {
          do_refresh_clipboard = Some(history_service::add_clipboard_history_from_image(
            image_binary,
            should_auto_star_on_double_copy,
            source.app_name,
          ));
        }
      }
    }

    if let Some(refresh_value) = &do_refresh_clipboard {
      if refresh_value == "ok" {
        let _ = self.app_handle.emit_all(
          "clipboard://clipboard-monitor/update",
          format!("clipboard update"),
        );
      }
    }

    CallbackResult::Next
  }

  fn on_clipboard_error(&mut self, error: std::io::Error) -> CallbackResult {
    let _ = self.app_handle.emit_all(
      "clipboard://clipboard-monitor/update/error",
      error.to_string(),
    );
    eprintln!("Error: {}", error);
    CallbackResult::Next
  }
}

#[derive(Default)]
pub struct ClipboardManager {
  terminate_flag: Arc<Mutex<bool>>,
  running: Arc<Mutex<bool>>,
}

impl ClipboardManager {
  pub fn read_text(&self) -> Result<String, String> {
    let mut clipboard = Clipboard::new().unwrap();
    clipboard.get_text().map_err(|err| err.to_string())
  }

  pub fn write_text(&self, text: String) -> Result<(), String> {
    let mut clipboard = Clipboard::new().unwrap();
    clipboard.set_text(text).map_err(|err| err.to_string())
  }

  // write_image function remains unchanged as it's writing, not reading
  pub fn write_image(&self, base64_image: String) -> Result<(), String> {
    let mut clipboard = Clipboard::new().unwrap();
    let decoded = general_purpose::STANDARD_NO_PAD
      .decode(base64_image)
      .map_err(|err| err.to_string())?;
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

  pub fn read_image(&self) -> Result<String, String> {
    let mut clipboard = Clipboard::new().unwrap();
    let image = clipboard.get_image().map_err(|err| err.to_string())?;

    // Handle stride alignment
    let bytes_per_pixel = 4; // RGBA
    let expected_bytes_per_row = image.width * bytes_per_pixel;
    let actual_bytes_per_row = image.bytes.len() / image.height;

    let cleaned_bytes = if actual_bytes_per_row != expected_bytes_per_row {
      // Remove stride padding
      let mut cleaned = Vec::with_capacity(expected_bytes_per_row * image.height);

      for row in 0..image.height {
        let row_start = row * actual_bytes_per_row;
        let row_end = row_start + expected_bytes_per_row;
        cleaned.extend_from_slice(&image.bytes[row_start..row_end]);
      }
      cleaned
    } else {
      image.bytes.into_owned()
    };

    // Create image from cleaned bytes
    let image2: RgbaImage = ImageBuffer::from_raw(
      image.width.try_into().unwrap(),
      image.height.try_into().unwrap(),
      cleaned_bytes,
    )
    .ok_or_else(|| "Failed to create image from raw bytes".to_string())?;

    // Save to temporary file and encode as base64
    let tmp_dir = tempfile::Builder::new()
      .prefix("clipboard-img")
      .tempdir()
      .map_err(|err| err.to_string())?;
    let fname = tmp_dir.path().join("clipboard-img.png");

    image2.save(&fname).map_err(|err| err.to_string())?;

    let mut file = File::open(&fname).map_err(|err| err.to_string())?;
    let mut buffer = vec![];
    file
      .read_to_end(&mut buffer)
      .map_err(|err| err.to_string())?;

    let base64_str = general_purpose::STANDARD_NO_PAD.encode(buffer);
    Ok(base64_str)
  }

  pub fn get_image_binary(&self) -> Result<ImageData<'static>, String> {
    // Use our safe image retrieval function instead of clipboard_rs
    get_image_safe()
  }

  // Function 2: Returns Vec<u8> of PNG file data
  pub fn read_image_binary(&self) -> Result<Vec<u8>, String> {
    let mut clipboard = Clipboard::new().unwrap();
    let image = clipboard.get_image().map_err(|err| err.to_string())?;

    // Handle stride alignment
    let bytes_per_pixel = 4; // RGBA
    let expected_bytes_per_row = image.width * bytes_per_pixel;
    let actual_bytes_per_row = image.bytes.len() / image.height;

    let cleaned_bytes = if actual_bytes_per_row != expected_bytes_per_row {
      // Remove stride padding
      let mut cleaned = Vec::with_capacity(expected_bytes_per_row * image.height);

      for row in 0..image.height {
        let row_start = row * actual_bytes_per_row;
        let row_end = row_start + expected_bytes_per_row;
        cleaned.extend_from_slice(&image.bytes[row_start..row_end]);
      }
      cleaned
    } else {
      image.bytes.into_owned()
    };

    // Create image from cleaned bytes
    let image2: RgbaImage = ImageBuffer::from_raw(
      image.width.try_into().unwrap(),
      image.height.try_into().unwrap(),
      cleaned_bytes,
    )
    .ok_or_else(|| "Failed to create image from raw bytes".to_string())?;

    // Save to temporary file and read back
    let tmp_dir = tempfile::Builder::new()
      .prefix("clipboard-img")
      .tempdir()
      .map_err(|err| err.to_string())?;
    let fname = tmp_dir.path().join("clipboard-img.png");

    image2.save(&fname).map_err(|err| err.to_string())?;

    let mut file = File::open(&fname).map_err(|err| err.to_string())?;
    let mut buffer = vec![];
    file
      .read_to_end(&mut buffer)
      .map_err(|err| err.to_string())?;

    Ok(buffer)
  }
}

// Safe image retrieval function to avoid clipboard corruption
#[cfg(target_os = "windows")]
fn get_image_safe() -> Result<ImageData<'static>, String> {
  // Try PNG format first (safest) - using the correct format ID
  let png_format = clipboard_win::register_format("PNG")
    .map(|f| f.into())
    .unwrap_or(0);
  if png_format != 0 && clipboard_win::is_format_avail(png_format) {
    match get_clipboard(formats::RawData(png_format)) {
      Ok(png_data) => {
        // Load PNG data directly using image crate
        match image::load_from_memory(&png_data) {
          Ok(img) => {
            let rgba_img = img.to_rgba8();
            let (width, height) = img.dimensions();
            return Ok(ImageData {
              width: width as usize,
              height: height as usize,
              bytes: Cow::Owned(rgba_img.into_raw()),
            });
          }
          Err(e) => println!("PNG decode error: {}", e),
        }
      }
      Err(e) => println!("PNG clipboard error: {}", e),
    }
  }

  // Fallback to DIB format (safer than DIBV5)
  if clipboard_win::is_format_avail(formats::CF_DIB) {
    match get_clipboard(formats::Bitmap) {
      Ok(bmp_data) => match image::load_from_memory(&bmp_data) {
        Ok(img) => {
          let rgba_img = img.to_rgba8();
          let (width, height) = img.dimensions();
          return Ok(ImageData {
            width: width as usize,
            height: height as usize,
            bytes: Cow::Owned(rgba_img.into_raw()),
          });
        }
        Err(e) => println!("BMP decode error: {}", e),
      },
      Err(e) => println!("BMP clipboard error: {}", e),
    }
  }

  Err("No supported image format found in clipboard".to_string())
}

#[cfg(target_os = "macos")]
fn get_image_safe() -> Result<ImageData<'static>, String> {
  // For macos platforms, use arboard
  let mut clipboard = Clipboard::new().map_err(|e| e.to_string())?;
  let image_data = clipboard.get_image().map_err(|e| e.to_string())?;
  Ok(image_data)
}

/// Initializes the plugin.
pub fn init<R: Runtime>() -> TauriPlugin<R> {
  Builder::new("clipboard")
    .setup(|app| {
      let clipboard_manager = Arc::new(Mutex::new(ClipboardManager::default()));

      let app_handle = app.app_handle();

      let running = Arc::new(Mutex::new(false));
      tauri::async_runtime::spawn(async move {
        let _ = Master::new(ClipboardMonitor::new(
          app_handle,
          running,
          Arc::clone(&clipboard_manager),
        ))
        .run();
      });
      Ok(())
    })
    .build()
}

#[cfg(all(test, target_os = "windows"))]
mod tests {
  use super::*;
  use std::cell::Cell;

  // Each step moves on to the next (sequence number, app in front)
  struct Steps<'a> {
    changes: &'a [(u32, &'a str)],
    step: Cell<usize>,
  }

  impl<'a> Steps<'a> {
    fn new(changes: &'a [(u32, &'a str)]) -> Self {
      let step = Cell::new(0);
      Self { changes, step }
    }
    fn next(&self) {
      self.step.set(self.step.get() + 1);
    }
    fn sequence_number(&self) -> u32 {
      self.changes[self.step.get().min(self.changes.len() - 1)].0
    }
    fn app_name(&self) -> Option<String> {
      let (_, app_name) = self.changes[self.step.get().min(self.changes.len() - 1)];
      Some(app_name.to_string())
    }
    fn settle(&self) -> (u32, ClipboardSource) {
      wait_for_settled_clipboard(
        || self.sequence_number(),
        || self.app_name(),
        || self.next(),
      )
    }
  }

  fn is_excluded(source: &ClipboardSource) -> bool {
    source.may_be_one_of(&["keepass".to_string()])
  }

  #[test]
  fn reads_after_one_quiet_wait() {
    let steps = Steps::new(&[(1, "Editor"), (1, "Editor")]);
    let (sequence_number, source) = steps.settle();
    assert_eq!((sequence_number, steps.step.get()), (1, 1));
    assert_eq!(source.app_name.as_deref(), Some("Editor"));
    assert!(!is_excluded(&source));
  }

  #[test]
  fn excluded_app_that_gives_focus_back_stays_excluded() {
    for changes in [
      // after storing its data, and after a single change
      [(1, "KeePass"), (2, "Browser"), (2, "Browser")],
      [(1, "KeePass"), (1, "Browser"), (1, "Browser")],
    ] {
      let (_, source) = Steps::new(&changes).settle();
      assert_eq!(source.app_name.as_deref(), Some("KeePass"));
      assert!(is_excluded(&source));
    }
  }

  #[test]
  fn copy_from_an_excluded_app_during_the_wait_is_excluded() {
    let steps = Steps::new(&[(1, "Editor"), (2, "KeePass"), (2, "KeePass")]);
    assert!(is_excluded(&steps.settle().1));
  }

  #[test]
  fn copy_from_an_excluded_app_during_the_read_is_excluded() {
    let steps = Steps::new(&[(1, "Editor"), (2, "KeePass")]);
    let mut sequence_number = 1;
    let mut source = ClipboardSource::new(Some("Editor".to_string()));
    let read_count = Cell::new(0);
    let content = read_unchanged_clipboard(
      &mut sequence_number,
      &mut source,
      || {
        // The clipboard changes just before the first read
        if read_count.get() == 0 {
          steps.next();
        }
        read_count.set(read_count.get() + 1);
        steps.sequence_number()
      },
      || steps.sequence_number(),
      || steps.app_name(),
    );
    assert_eq!((content, sequence_number, read_count.get()), (2, 2, 2));
    assert!(is_excluded(&source));
  }

  #[test]
  fn stops_waiting_for_an_app_that_never_stops() {
    let changes: Vec<(u32, &str)> = (0..50).map(|n| (n, "Editor")).collect();
    let steps = Steps::new(&changes);
    steps.settle();
    assert_eq!(steps.step.get(), CLIPBOARD_SETTLE_ATTEMPTS);
  }
}

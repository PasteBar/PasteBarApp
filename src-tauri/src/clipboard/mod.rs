use arboard::{Clipboard, ImageData};
use base64::{engine::general_purpose, Engine as _};
use clipboard_master::{CallbackResult, ClipboardHandler, Master};
use image::GenericImageView;
use image::{ImageBuffer, RgbaImage};
use std::borrow::Cow;
use std::fs::File;
use std::io::Read;
use std::sync::{Arc, Mutex};
use tauri::{self};
use tauri::{
  plugin::{Builder, TauriPlugin},
  Emitter, Manager, Runtime,
};

// Windows-specific clipboard handling
#[cfg(target_os = "windows")]
use clipboard_win::{formats, get_clipboard};

use active_win_pos_rs::get_active_window;

use crate::cron_jobs;
use crate::services::history_service;
use crate::services::settings_service::{AppSettings, SettingsMap};
use crate::services::utils::debug_output;

// How long the clipboard must be unchanged before it is read: 5 checks, 10 ms apart.
//
// .NET and other OLE apps first offer their data on request and then store it right
// away. Reading in between keeps the clipboard open while Windows asks that app for
// the data, and the app cannot answer because it is waiting for the clipboard. It
// gives up after about a second with CLIPBRD_E_CANT_OPEN.
#[cfg(target_os = "windows")]
const CLIPBOARD_QUIET_CHECKS: usize = 5;
#[cfg(target_os = "windows")]
const CLIPBOARD_CHECK_INTERVAL: std::time::Duration = std::time::Duration::from_millis(10);

// Read anyway when an app keeps changing the clipboard
#[cfg(target_os = "windows")]
const CLIPBOARD_MAX_CHECKS: usize = 50;

#[cfg(target_os = "windows")]
const CLIPBOARD_CAPTURE_ATTEMPTS: usize = 3;

enum ClipboardContent {
  Text(String),
  Image(ImageData<'static>),
  /// An image file that still has to be decoded, which can take a while
  #[cfg(target_os = "windows")]
  EncodedImage(Vec<u8>),
  Unsupported,
}

fn get_active_app_name() -> Option<String> {
  get_active_window()
    .ok()
    .map(|active_window| active_window.app_name)
}

/// Looks up the app name only when another window is in front, because that opens the
/// process and reads the version information of its file.
#[cfg(target_os = "windows")]
fn cached_active_app_name() -> impl Fn() -> Option<String> {
  let last_window = std::cell::RefCell::new(None);

  move || {
    let window = unsafe { winapi::um::winuser::GetForegroundWindow() } as usize;
    let mut last_window = last_window.borrow_mut();

    match last_window.as_ref() {
      Some((last_window, app_name)) if *last_window == window => Option::clone(app_name),
      _ => {
        let app_name = get_active_app_name();
        *last_window = Some((window, app_name.clone()));
        app_name
      }
    }
  }
}

/// Reads the text up to the first NUL, where Windows text ends. Some apps, like clip.exe, give
/// a larger block. What follows can be anything, so it must not be decoded: arboard fails on it
/// or adds it to the text.
#[cfg(target_os = "windows")]
fn read_windows_text() -> Result<String, String> {
  // Another app can have the clipboard open for a moment. The same as arboard and Chromium do.
  let mut attempts = 5;
  let clipboard = loop {
    match clipboard_win::Clipboard::new() {
      Ok(clipboard) => break clipboard,
      Err(e) if attempts == 0 => return Err(e.to_string()),
      Err(_) => attempts -= 1,
    }
    std::thread::sleep(std::time::Duration::from_millis(5));
  };

  if !clipboard_win::is_format_avail(formats::CF_UNICODETEXT) {
    return Err("No text".to_string());
  }
  let bytes: Vec<u8> = clipboard_win::get(formats::RawData(formats::CF_UNICODETEXT))
    .map_err(|e: clipboard_win::ErrorCode| e.to_string())?;

  // Other apps need it, and decoding a long text takes time
  drop(clipboard);
  decode_windows_text(&bytes)
}

#[cfg(target_os = "windows")]
fn decode_windows_text(bytes: &[u8]) -> Result<String, String> {
  let text: Vec<u16> = bytes
    .chunks_exact(2)
    .map(|unit| u16::from_ne_bytes([unit[0], unit[1]]))
    .take_while(|unit| *unit != 0)
    .collect();
  String::from_utf16(&text).map_err(|e| e.to_string())
}

/// True when the app that copied marks the copy as one not to keep, as password managers do (KeePass,
/// KeePassXC, Bitwarden): `ExcludeClipboardContentFromMonitorProcessing`, `Clipboard Viewer Ignore`, or
/// `CanIncludeInClipboardHistory` set to 0, which keeps it out of the clipboard history of Windows.
#[cfg(target_os = "windows")]
fn is_concealed_copy() -> bool {
  let is_available = |name: &str| {
    clipboard_win::register_format(name).is_some_and(|format| clipboard_win::is_format_avail(format.get()))
  };
  if is_available("ExcludeClipboardContentFromMonitorProcessing") || is_available("Clipboard Viewer Ignore") {
    return true;
  }

  let Some(format) = clipboard_win::register_format("CanIncludeInClipboardHistory") else {
    return false;
  };
  if !clipboard_win::is_format_avail(format.get()) {
    return false;
  }
  // When its value cannot be read it counts as concealed: apps set it mostly to keep a copy out
  let Ok(_clipboard) = clipboard_win::Clipboard::new_attempts(10) else {
    return true;
  };
  clipboard_win::get::<Vec<u8>, _>(formats::RawData(format.get()))
    .map(|bytes| bytes.len() < 4 || u32::from_ne_bytes([bytes[0], bytes[1], bytes[2], bytes[3]]) == 0)
    .unwrap_or(true)
}

/// True when the app that copied marks the copy as concealed (`org.nspasteboard.ConcealedType`, see
/// nspasteboard.org), as password managers do
#[cfg(target_os = "macos")]
fn is_concealed_copy() -> bool {
  use cocoa::appkit::NSPasteboard;
  use cocoa::base::{id, nil};
  use cocoa::foundation::{NSArray, NSAutoreleasePool, NSString};

  unsafe {
    // The monitor thread has no pool of its own: the list of types is released here
    let pool: id = NSAutoreleasePool::new(nil);
    let pasteboard: id = NSPasteboard::generalPasteboard(nil);
    let types: id = if pasteboard == nil { nil } else { pasteboard.types() };
    let is_concealed = types != nil
      && (0..types.count()).any(|index| {
        let pasteboard_type: id = types.objectAtIndex(index);
        let name = pasteboard_type.UTF8String();
        !name.is_null()
          && std::ffi::CStr::from_ptr(name).to_bytes() == b"org.nspasteboard.ConcealedType"
      });
    pool.drain();
    is_concealed
  }
}

/// Changes with each copy: the text and the concealed mark are from the same copy when it is the same
/// before and after reading them
#[cfg(target_os = "macos")]
fn pasteboard_change_count() -> Option<isize> {
  use cocoa::appkit::NSPasteboard;
  use cocoa::base::{id, nil};

  unsafe {
    let pasteboard: id = NSPasteboard::generalPasteboard(nil);
    (pasteboard != nil).then(|| pasteboard.changeCount() as isize)
  }
}

#[cfg(not(any(target_os = "windows", target_os = "macos")))]
fn pasteboard_change_count() -> Option<isize> {
  None
}

#[cfg(not(any(target_os = "windows", target_os = "macos")))]
fn is_concealed_copy() -> bool {
  false
}

/// The app of the window that owns the clipboard, named like the app in front. None when no
/// window owns it, as with clip.exe, when it is PasteBar itself, when the app cannot be opened,
/// or when its name would not say which app it is.
#[cfg(target_os = "windows")]
fn clipboard_owner_app_name() -> Option<String> {
  use winapi::um::winuser::{GetClipboardOwner, GetWindowThreadProcessId};

  let owner = unsafe { GetClipboardOwner() };
  if owner.is_null() {
    return None;
  }

  let mut process_id = 0;
  unsafe { GetWindowThreadProcessId(owner, &mut process_id) };
  if process_id == 0 || process_id == std::process::id() {
    return None;
  }

  let process_path = process_path(process_id)?;
  if is_web_view(&process_path) {
    return None;
  }
  app_name_of(&process_path)
}

/// Apps like WhatsApp, Teams and PasteBar show web pages with WebView2. A process of its own
/// copies for them, and it is called "Microsoft Edge WebView2" for all of them.
#[cfg(target_os = "windows")]
fn is_web_view(process_path: &std::path::Path) -> bool {
  process_path
    .file_name()
    .map_or(false, |name| name.eq_ignore_ascii_case("msedgewebview2.exe"))
}

/// The description of the program, or else its file name, as active-win-pos-rs names the app
/// in front, so that the names in history and in the exclusion list stay the same.
#[cfg(target_os = "windows")]
fn app_name_of(process_path: &std::path::Path) -> Option<String> {
  file_description(process_path)
    .filter(|description| !description.is_empty())
    .or_else(|| {
      process_path
        .file_stem()
        .map(|file_stem| file_stem.to_string_lossy().into_owned())
    })
}

#[cfg(target_os = "windows")]
fn process_path(process_id: u32) -> Option<std::path::PathBuf> {
  use std::os::windows::ffi::OsStringExt;
  use winapi::um::{
    handleapi::CloseHandle, processthreadsapi::OpenProcess, winbase::QueryFullProcessImageNameW,
    winnt::PROCESS_QUERY_LIMITED_INFORMATION,
  };

  unsafe {
    let process = OpenProcess(PROCESS_QUERY_LIMITED_INFORMATION, 0, process_id);
    if process.is_null() {
      return None;
    }

    let mut path = vec![0u16; 32_768];
    let mut length = path.len() as u32;
    let found = QueryFullProcessImageNameW(process, 0, path.as_mut_ptr(), &mut length);
    CloseHandle(process);

    if found == 0 {
      return None;
    }
    Some(std::ffi::OsString::from_wide(&path[..length as usize]).into())
  }
}

#[cfg(target_os = "windows")]
fn file_description(path: &std::path::Path) -> Option<String> {
  use std::ffi::OsStr;
  use std::os::windows::ffi::OsStrExt;
  use winapi::um::winver::{GetFileVersionInfoSizeW, GetFileVersionInfoW, VerQueryValueW};

  let wide = |text: &OsStr| text.encode_wide().chain(Some(0)).collect::<Vec<u16>>();
  let path = wide(path.as_os_str());

  unsafe {
    let size = GetFileVersionInfoSizeW(path.as_ptr(), std::ptr::null_mut());
    if size == 0 {
      return None;
    }

    let mut info = vec![0u8; size as usize];
    if GetFileVersionInfoW(path.as_ptr(), 0, size, info.as_mut_ptr().cast()) == 0 {
      return None;
    }

    // The first language and code page, as active-win-pos-rs does
    let mut value = std::ptr::null_mut();
    let mut length = 0;
    let translation = wide(OsStr::new("\\VarFileInfo\\Translation"));
    if VerQueryValueW(
      info.as_ptr().cast(),
      translation.as_ptr(),
      &mut value,
      &mut length,
    ) == 0
      || length < 4
    {
      return None;
    }
    let language = *(value as *const u16);
    let code_page = *(value as *const u16).add(1);

    let query = format!("\\StringFileInfo\\{language:04x}{code_page:04x}\\FileDescription");
    let query = wide(OsStr::new(&query));
    if VerQueryValueW(
      info.as_ptr().cast(),
      query.as_ptr(),
      &mut value,
      &mut length,
    ) == 0
    {
      return None;
    }

    let description = std::slice::from_raw_parts(value as *const u16, length as usize);
    Some(
      String::from_utf16_lossy(description)
        .trim_matches('\0')
        .to_owned(),
    )
  }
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

  /// A new copy. The app that owns the clipboard is the one that copied, also when another app
  /// is in front, as with a script or a password manager. Both can be excluded.
  #[cfg(target_os = "windows")]
  fn set_copy(&mut self, app_in_front: Option<String>, owner: Option<String>) {
    self.possible_app_names.extend(app_in_front.clone());
    self.possible_app_names.extend(owner.clone());
    self.app_name = owner.or(app_in_front);
  }

  fn may_be_one_of(&self, app_names: &[String]) -> bool {
    self.possible_app_names.iter().any(|possible_app_name| {
      app_names
        .iter()
        .any(|app_name| app_name.to_lowercase() == possible_app_name.to_lowercase())
    })
  }
}

/// A copy from an app in the Secret Apps List, or one that a password manager marks as concealed: it is
/// saved as Secret. Both are off unless turned on.
fn is_secret_copy(settings_map: &SettingsMap, source: &ClipboardSource, is_concealed: bool) -> bool {
  let is_on = |name: &str| settings_map.get(name).and_then(|s| s.value_bool).unwrap_or(false);

  let is_secret_app = is_on("isSecretAppListEnabled")
    && source.may_be_one_of(
      &settings_map
        .get("historySecretAppList")
        .and_then(|s| s.value_text.as_ref())
        .map_or(Vec::new(), |list| {
          list
            .lines()
            .map(|line| line.trim().to_string())
            .filter(|line| !line.is_empty())
            .collect()
        }),
    );

  is_secret_app || (is_concealed && is_on("isConcealedCopySecret"))
}

/// Waits until the clipboard is quiet and reads it. Starts over when it changed during the
/// read, so that the content always belongs to the source. Reading can also change the
/// sequence number by itself, when an app only provides its data on request.
/// The content is None when the clipboard does not stop changing. The next event tries
/// again, starting with the apps that were seen in front during this attempt.
#[cfg(target_os = "windows")]
fn capture_quiet_clipboard<N: PartialEq, C>(
  get_sequence_number: impl Fn() -> N,
  get_app_name: impl Fn() -> Option<String>,
  get_owner_app_name: impl Fn() -> Option<String>,
  wait: impl Fn(),
  read: impl Fn() -> C,
) -> (N, ClipboardSource, Option<C>) {
  let mut sequence_number = get_sequence_number();
  let mut source = ClipboardSource::new(None);
  // The owner first and for every copy, because the app can be gone a moment later
  let owner = get_owner_app_name();
  source.set_copy(get_app_name(), owner);

  for _ in 0..CLIPBOARD_CAPTURE_ATTEMPTS {
    let mut quiet_checks = 0;

    for _ in 0..CLIPBOARD_MAX_CHECKS {
      wait();

      let new_sequence_number = get_sequence_number();
      let app_name = get_app_name();
      source.possible_app_names.extend(app_name.clone());

      if new_sequence_number == sequence_number {
        quiet_checks += 1;
        if quiet_checks == CLIPBOARD_QUIET_CHECKS {
          break;
        }
      } else {
        quiet_checks = 0;
        sequence_number = new_sequence_number;
        source.set_copy(app_name, get_owner_app_name());
      }
    }

    let content = read();

    let new_sequence_number = get_sequence_number();
    if new_sequence_number == sequence_number {
      return (sequence_number, source, Some(content));
    }

    // Now, because the app of the new copy can be gone after the next wait
    sequence_number = new_sequence_number;
    let owner = get_owner_app_name();
    source.set_copy(get_app_name(), owner);
  }

  (sequence_number, source, None)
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
  /// The sequence number of content that could not be read, and the apps seen with it
  #[cfg(target_os = "windows")]
  unread_content: Option<(Option<std::num::NonZeroU32>, Vec<String>)>,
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
      #[cfg(target_os = "windows")]
      unread_content: None,
    }
  }

  fn get_bool_setting(&self, name: &str, default_value: bool) -> bool {
    self
      .app_handle
      .state::<AppSettings>()
      .get_bool(name, default_value)
  }

  fn read_text(&self) -> Option<ClipboardContent> {
    let clipboard_manager = self.clipboard_manager.lock().unwrap();
    clipboard_manager.read_text().ok().map(ClipboardContent::Text)
  }

  fn read_image(&self) -> ClipboardContent {
    // Check first if image capturing is disabled, before reading the image
    if self.get_bool_setting("isImageCaptureDisabled", false) {
      debug_output(|| {
        println!("Image capturing is disabled, skipping image capture!");
      });
      return ClipboardContent::Unsupported;
    }

    #[cfg(target_os = "windows")]
    let image = read_encoded_image().map(ClipboardContent::EncodedImage);

    #[cfg(not(target_os = "windows"))]
    let image = {
      let clipboard_manager = self.clipboard_manager.lock().unwrap();
      clipboard_manager
        .get_image_binary()
        .ok()
        .map(ClipboardContent::Image)
    };

    image.unwrap_or(ClipboardContent::Unsupported)
  }
}

impl<R> ClipboardHandler for ClipboardMonitor<R>
where
  R: Runtime,
{
  fn on_clipboard_change(&mut self) -> CallbackResult {
    // Also checked below, in case it is turned off during the wait
    if !self.get_bool_setting("isHistoryEnabled", true) {
      println!("History capturing is disabled, no event will be send!");
      return CallbackResult::Next;
    }

    #[cfg(target_os = "windows")]
    let (source, content, is_concealed) = {
      // Offering and storing the data are two changes. When the first one was handled
      // after both, there is nothing new for the second.
      let sequence_number = clipboard_win::seq_num();
      if sequence_number.is_some() && sequence_number == self.last_sequence_number {
        return CallbackResult::Next;
      }

      let is_concealed_secret_on = self.get_bool_setting("isConcealedCopySecret", false);
      // The concealed mark with the text: both are from the copy that the sequence number shows was read
      let (mut new_sequence_number, mut source, read) = capture_quiet_clipboard(
        clipboard_win::seq_num,
        cached_active_app_name(),
        clipboard_owner_app_name,
        || std::thread::sleep(CLIPBOARD_CHECK_INTERVAL),
        || match self.read_text() {
          Some(text) => (text, is_concealed_secret_on && is_concealed_copy()),
          None => (self.read_image(), false),
        },
      );
      let (content, is_concealed) = match read {
        Some((content, is_concealed)) => (Some(content), is_concealed),
        None => (None, false),
      };

      // Compared with the number at the start: reading can change it
      if let Some((unread_sequence_number, app_names)) = self.unread_content.take() {
        if unread_sequence_number == sequence_number {
          source.possible_app_names.extend(app_names);
        }
      }

      let content = decode_image(
        content.unwrap_or(ClipboardContent::Unsupported),
        // Only if the clipboard still has the same content. Nothing can replace it while it
        // is open, but the number changes when the app provides the bitmap on request.
        || {
          let _clipboard = clipboard_win::Clipboard::new_attempts(10).ok()?;
          if clipboard_win::seq_num() != new_sequence_number {
            return None;
          }
          let bitmap = clipboard_win::get(formats::Bitmap).ok();
          new_sequence_number = clipboard_win::seq_num();
          bitmap
        },
      );

      // The next event for content that could not be read tries again
      if matches!(content, ClipboardContent::Unsupported) {
        self.unread_content = Some((new_sequence_number, source.possible_app_names.clone()));
      } else {
        self.last_sequence_number = new_sequence_number;
      }

      (source, content, is_concealed)
    };

    #[cfg(not(target_os = "windows"))]
    let (source, content, is_concealed) = {
      let is_concealed_secret_on = self.get_bool_setting("isConcealedCopySecret", false);
      let change_count = pasteboard_change_count();
      let text = self.read_text();
      // Another copy came in between: the mark could be of that one, so this one counts as concealed
      let is_concealed = text.is_some()
        && is_concealed_secret_on
        && (is_concealed_copy() || pasteboard_change_count() != change_count);
      // Before the image, which can take a while to read
      let source = ClipboardSource::new(get_active_app_name());
      (source, text.unwrap_or_else(|| self.read_image()), is_concealed)
    };

    let settings_map = self.app_handle.state::<AppSettings>().all();

    if let Some(setting) = settings_map.get("isHistoryEnabled") {
      if let Some(value_bool) = setting.value_bool {
        if !value_bool {
          println!("History capturing is disabled, no event will be send!");
          return CallbackResult::Next; // Return early if history capturing is disabled
        }
      }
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

    if let ClipboardContent::Text(mut text) = content {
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

          let is_secret = is_secret_copy(&settings_map, &source, is_concealed);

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
            settings_map
              .get("isSkipSameTextCopyEnabled")
              .and_then(|s| s.value_bool)
              .unwrap_or(false),
            source.app_name,
            is_secret,
          ));
        }
      }
    } else if let ClipboardContent::Image(image_binary) = content {
      // Again, in case it was turned off while the image was being read
      let is_image_capture_disabled = settings_map
        .get("isImageCaptureDisabled")
        .and_then(|s| s.value_bool)
        .unwrap_or(false);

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

      if !is_app_excluded && !is_image_capture_disabled {
        history_service::forget_last_text_copy();
        do_refresh_clipboard = Some(history_service::add_clipboard_history_from_image(
          image_binary,
          should_auto_star_on_double_copy,
          source.app_name,
        ));
      }
    }

    if let Some(refresh_value) = &do_refresh_clipboard {
      if refresh_value == "ok" {
        // Not the settings from before, because a large image takes a while
        let settings = self.app_handle.state::<AppSettings>().all();
        if let Err(e) = history_service::apply_history_limit(&settings) {
          eprintln!("Failed to apply the history limit: {}", e);
        }
        // Made Secret by this copy: every window masks it, as when it is masked from its menu
        for history_id in history_service::take_masked_by_copy() {
          let _ = self.app_handle.emit(
            "history://masked",
            serde_json::json!({ "historyId": history_id, "isMasked": true }),
          );
        }
        let _ = self.app_handle.emit(
          "clipboard://clipboard-monitor/update",
          format!("clipboard update"),
        );
      }
    }

    CallbackResult::Next
  }

  fn on_clipboard_error(&mut self, error: std::io::Error) -> CallbackResult {
    let _ = self.app_handle.emit(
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
    #[cfg(target_os = "windows")]
    return read_windows_text();

    #[cfg(not(target_os = "windows"))]
    {
      let mut clipboard = Clipboard::new().unwrap();
      clipboard.get_text().map_err(|err| err.to_string())
    }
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

  #[cfg(not(target_os = "windows"))]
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

/// The image on the clipboard as a PNG or BMP file. PNG is the safest format, and DIB is
/// safer than DIBV5.
#[cfg(target_os = "windows")]
fn read_encoded_image() -> Option<Vec<u8>> {
  if let Some(png_format) = clipboard_win::register_format("PNG") {
    let png_format = png_format.into();
    if clipboard_win::is_format_avail(png_format) {
      match get_clipboard(formats::RawData(png_format)) {
        Ok(png) if is_image_file(&png) => return Some(png),
        Ok(_) => println!("PNG clipboard error: not a valid image"),
        Err(e) => println!("PNG clipboard error: {}", e),
      }
    }
  }

  if clipboard_win::is_format_avail(formats::CF_DIB) {
    match get_clipboard(formats::Bitmap) {
      Ok(bmp) => return Some(bmp),
      Err(e) => println!("BMP clipboard error: {}", e),
    }
  }

  None
}

/// Reads only the header, which is quick also for large images.
#[cfg(target_os = "windows")]
fn is_image_file(bytes: &[u8]) -> bool {
  image::io::Reader::new(std::io::Cursor::new(bytes))
    .with_guessed_format()
    .map_or(false, |reader| reader.into_dimensions().is_ok())
}

/// Done after the clipboard was read and checked, so that a copy made while a large image
/// is being decoded does not replace it.
#[cfg(target_os = "windows")]
fn decode_image(
  content: ClipboardContent,
  read_other_format: impl FnOnce() -> Option<Vec<u8>>,
) -> ClipboardContent {
  let encoded_image = match content {
    ClipboardContent::EncodedImage(encoded_image) => encoded_image,
    content => return content,
  };

  let image = image::load_from_memory(&encoded_image).or_else(|e| {
    println!("Image decode error: {}", e);
    match read_other_format() {
      Some(encoded_image) => image::load_from_memory(&encoded_image),
      None => Err(e),
    }
  });

  match image {
    Ok(image) => {
      let (width, height) = image.dimensions();
      ClipboardContent::Image(ImageData {
        width: width as usize,
        height: height as usize,
        bytes: Cow::Owned(image.to_rgba8().into_raw()),
      })
    }
    Err(e) => {
      println!("Image decode error: {}", e);
      ClipboardContent::Unsupported
    }
  }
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
    .setup(|app, _api| {
      let clipboard_manager = Arc::new(Mutex::new(ClipboardManager::default()));

      let app_handle = app.clone();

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

  // (sequence number, app in front) at the start and after each wait or read
  fn capture(timeline: &[(u32, &str)]) -> (u32, ClipboardSource, Option<u32>) {
    let timeline: Vec<_> = timeline
      .iter()
      .map(|(sequence_number, app)| (*sequence_number, *app, None))
      .collect();
    capture_with_owner(&timeline)
  }

  // Also with the app that owns the clipboard
  fn capture_with_owner(
    timeline: &[(u32, &str, Option<&str>)],
  ) -> (u32, ClipboardSource, Option<u32>) {
    let step = Cell::new(0);
    let now = || timeline[step.get().min(timeline.len() - 1)];
    let next = || step.set(step.get() + 1);

    capture_quiet_clipboard(
      || now().0,
      || Some(now().1.to_string()),
      || now().2.map(str::to_string),
      next,
      || {
        let content = now().0;
        next();
        content
      },
    )
  }

  fn secret_settings(list: &str, is_list_on: bool, is_concealed_on: bool) -> SettingsMap {
    let setting = |name: &str, value_bool: Option<bool>, value_text: Option<&str>| {
      (
        name.to_string(),
        crate::models::Setting {
          name: name.to_string(),
          value_text: value_text.map(str::to_string),
          value_bool,
          value_int: None,
        },
      )
    };
    SettingsMap::from([
      setting("isSecretAppListEnabled", Some(is_list_on), None),
      setting("historySecretAppList", None, Some(list)),
      setting("isConcealedCopySecret", Some(is_concealed_on), None),
    ])
  }

  #[test]
  fn secret_copies() {
    let keepass = ClipboardSource::new(Some("KeePass".to_string()));
    let chrome = ClipboardSource::new(Some("Chrome".to_string()));
    let unknown = ClipboardSource::new(None);

    // Off: nothing is a secret, also not a concealed copy from a listed app
    assert!(!is_secret_copy(&secret_settings("KeePass", false, false), &keepass, true));
    assert!(!is_secret_copy(&SettingsMap::new(), &keepass, true));

    // The list: names in any case, with spaces and empty lines around them
    let list = secret_settings("Notepad\n\n  keepass  \n", true, false);
    assert!(is_secret_copy(&list, &keepass, false));
    assert!(!is_secret_copy(&list, &chrome, false));
    assert!(!is_secret_copy(&list, &unknown, false));
    // A concealed copy is not a secret when only the list is on
    assert!(!is_secret_copy(&list, &chrome, true));

    // Concealed copies: from any app, also an unknown one, but only when marked
    let concealed = secret_settings("", false, true);
    assert!(is_secret_copy(&concealed, &chrome, true));
    assert!(is_secret_copy(&concealed, &unknown, true));
    assert!(!is_secret_copy(&concealed, &chrome, false));
  }

  fn is_excluded(source: &ClipboardSource) -> bool {
    source.may_be_one_of(&["keepass".to_string()])
  }

  #[test]
  fn decodes_captured_images() {
    for format in [image::ImageOutputFormat::Png, image::ImageOutputFormat::Bmp] {
      let mut file = std::io::Cursor::new(Vec::new());
      RgbaImage::from_pixel(3, 2, image::Rgba([1, 2, 3, 255]))
        .write_to(&mut file, format)
        .unwrap();
      let file = file.into_inner();
      assert!(is_image_file(&file));

      match decode_image(ClipboardContent::EncodedImage(file.clone()), || None) {
        ClipboardContent::Image(image) => {
          assert_eq!((image.width, image.height), (3, 2));
          assert_eq!(image.bytes[..4], [1, 2, 3, 255]);
        }
        _ => panic!("not an image"),
      }

      let damaged = ClipboardContent::EncodedImage(b"damaged".to_vec());
      let content = decode_image(damaged, || Some(file));
      assert!(matches!(content, ClipboardContent::Image(_)));
    }
    assert!(!is_image_file(b"not an image"));
  }

  #[test]
  fn captures_a_quiet_clipboard() {
    let (sequence_number, source, content) = capture(&[(1, "Editor")]);
    assert_eq!((sequence_number, content), (1, Some(1)));
    assert_eq!(source.app_name.as_deref(), Some("Editor"));
    assert!(!is_excluded(&source));
  }

  #[test]
  fn excluded_app_that_gives_focus_back_stays_excluded() {
    for timeline in [
      vec![(1, "KeePass"), (1, "Browser")],
      vec![(1, "KeePass"), (2, "KeePass"), (2, "Browser")],
      vec![(1, "KeePass"), (2, "Browser")],
    ] {
      assert!(is_excluded(&capture(&timeline).1), "{timeline:?}");
    }
  }

  #[test]
  fn a_newer_copy_is_captured_with_its_own_app() {
    let (sequence_number, source, content) =
      capture(&[(1, "Editor"), (1, "Editor"), (2, "KeePass")]);
    assert_eq!((sequence_number, content), (2, Some(2)));
    assert_eq!(source.app_name.as_deref(), Some("KeePass"));
    assert!(is_excluded(&source));
  }

  #[test]
  fn starts_over_when_the_clipboard_changes_during_the_read() {
    let mut timeline = vec![(1, "Editor"); CLIPBOARD_QUIET_CHECKS + 1];
    timeline.push((2, "KeePass"));
    let (sequence_number, source, content) = capture(&timeline);
    assert_eq!((sequence_number, content), (2, Some(2)));
    assert!(is_excluded(&source));
  }

  #[test]
  fn excluded_app_seen_only_right_after_the_read_is_excluded() {
    let mut timeline = vec![(1, "Editor"); CLIPBOARD_QUIET_CHECKS + 1];
    timeline.extend([(2, "KeePass"), (2, "Browser")]);
    let (_, source, content) = capture(&timeline);
    assert_eq!(content, Some(2));
    assert!(is_excluded(&source));
  }

  #[test]
  fn gives_up_when_the_clipboard_changes_during_every_read() {
    let count = CLIPBOARD_CAPTURE_ATTEMPTS * (CLIPBOARD_MAX_CHECKS + 1) + 1;
    let timeline: Vec<(u32, &str)> = (0..count as u32).map(|n| (n, "Editor")).collect();
    assert!(capture(&timeline).2.is_none());
  }

  #[test]
  fn keeps_the_apps_when_giving_up() {
    let count = CLIPBOARD_CAPTURE_ATTEMPTS * (CLIPBOARD_MAX_CHECKS + 1) + 1;
    let mut timeline: Vec<(u32, &str)> = (0..count as u32).map(|n| (n, "Editor")).collect();
    timeline.last_mut().unwrap().1 = "KeePass";
    let (sequence_number, source, content) = capture(&timeline);
    assert_eq!((sequence_number, content), (count as u32 - 1, None));
    assert!(is_excluded(&source));
  }

  #[test]
  fn shows_the_app_that_owns_the_clipboard() {
    let (_, source, _) = capture_with_owner(&[(1, "Settings", Some("PowerShell"))]);
    assert_eq!(source.app_name.as_deref(), Some("PowerShell"));
    assert!(source.may_be_one_of(&["settings".to_string()]));
  }

  #[test]
  fn keeps_the_app_in_front_without_an_owner() {
    let (_, source, _) = capture(&[(1, "Editor")]);
    assert_eq!(source.app_name.as_deref(), Some("Editor"));
  }

  #[test]
  fn excludes_an_app_that_copies_in_the_background_and_ends() {
    // Its window, and so the owner, is gone after the first wait
    let timeline = [(1, "Editor", Some("KeePass")), (1, "Editor", None)];
    let (_, source, _) = capture_with_owner(&timeline);
    assert_eq!(source.app_name.as_deref(), Some("KeePass"));
    assert!(is_excluded(&source));
  }

  #[test]
  fn a_newer_copy_without_an_owner_is_from_the_app_in_front() {
    let timeline = [(1, "Editor", Some("PowerShell")), (2, "Editor", None)];
    let (_, source, _) = capture_with_owner(&timeline);
    assert_eq!(source.app_name.as_deref(), Some("Editor"));
  }

  #[test]
  fn text_ends_at_the_first_nul() {
    let decode = |units: &[u16]| {
      let bytes: Vec<u8> = units.iter().flat_map(|unit| unit.to_ne_bytes()).collect();
      decode_windows_text(&bytes)
    };
    let units = |text: &str| text.encode_utf16().collect::<Vec<_>>();

    assert_eq!(
      decode(&units("copied\r\n\0\0\0")).unwrap(),
      "copied\r\n"
    );
    assert_eq!(decode(&units("no nul 繁 😀")).unwrap(), "no nul 繁 😀");
    assert_eq!(decode(&[]).unwrap(), "");
    // Half of a character in the unused part of the block, and in the text itself
    assert_eq!(decode(&[0x61, 0, 0xD800, 0x62]).unwrap(), "a");
    assert!(decode(&[0x61, 0xD800, 0x62, 0]).is_err());
  }

  #[test]
  fn does_not_name_an_app_after_its_web_view() {
    let is_web_view = |path: &str| is_web_view(std::path::Path::new(path));
    assert!(is_web_view(
      r"C:\Program Files (x86)\Microsoft\EdgeWebView\Application\1.0\msedgewebview2.exe"
    ));
    assert!(!is_web_view(r"C:\Program Files (x86)\Microsoft\Edge\Application\msedge.exe"));
  }

  #[test]
  fn names_a_process_by_its_program() {
    let path = process_path(std::process::id()).unwrap();
    let current_exe = std::env::current_exe().unwrap();
    assert!(path
      .file_name()
      .unwrap()
      .eq_ignore_ascii_case(current_exe.file_name().unwrap()));
    assert!(app_name_of(&path).is_some_and(|name| !name.is_empty()));

    let explorer = std::path::PathBuf::from(std::env::var("SystemRoot").unwrap()).join("explorer.exe");
    assert!(file_description(&explorer).is_some_and(|description| !description.is_empty()));
  }
}

//! A file with the settings, to take them to another computer.
//!
//! Only the settings in `SETTINGS` are written and read. The passcode, the protected collections
//! and everything that belongs to one computer are never in the file.

use serde::{Deserialize, Serialize};
use serde_json::{Map, Value};

use crate::app_windows::{ONE_PANEL, SPLIT_SETTING};
use crate::hotkeys::keys;
use crate::models::Setting;
use crate::services::settings_service::SettingsMap;

const FORMAT: &str = "pastebar-settings";
const FORMAT_VERSION: u32 = 1;
pub const MAX_SIZE: usize = 20_000_000;

enum Kind {
  Bool,
  Text,
  OneOf(&'static [&'static str]),
  /// A JSON list, saved as text
  Templates,
  Hotkey,
  /// The smallest and the largest number
  Int(i32, i32),
}
use Kind::*;

/// The settings page cannot show a list with anything else
#[derive(Deserialize)]
#[allow(dead_code)]
struct Template {
  id: String,
  name: String,
  value: String,
}

const SETTINGS: &[(&str, Kind)] = &[
  ("autoClearSettingsDuration", Int(1, 1_000)),
  (
    "autoClearSettingsDurationType",
    OneOf(&["days", "weeks", "months", "year"]),
  ),
  ("autoMaskWordsList", Text),
  ("clipNotesHoverCardsDelayMS", Int(0, 60_000)),
  ("clipNotesMaxHeight", Int(0, 10_000)),
  ("clipNotesMaxWidth", Int(0, 10_000)),
  ("clipTextMaxLength", Int(0, i32::MAX)),
  ("clipTextMinLength", Int(0, i32::MAX)),
  ("copyPasteDelay", Int(0, 60)),
  ("copyPasteSequenceIsReversOrder", Bool),
  ("copyPasteSequencePinnedDelay", Int(0, 60)),
  ("datePlaceholderFormat", Text),
  ("defaultNoteIconType", Text),
  ("deleteConfirmation", OneOf(&["ask", "askSafely", "doNotAsk"])),
  ("enabledSpecialPasteOperations", Text),
  ("globalTemplates", Templates),
  ("globalTemplatesEnabled", Bool),
  ("historyDetectLanguageMinLines", Int(0, i32::MAX)),
  ("historyDetectLanguagesEnabledList", Text),
  ("historyDetectLanguagesPrioritizedList", Text),
  ("historyExclusionAppList", Text),
  ("historyExclusionList", Text),
  ("historySecretAppList", Text),
  ("historyLimit", Int(100, 1_000_000)),
  ("historyPreviewLineLimit", Int(0, i32::MAX)),
  ("hotKeysShowHideMainAppWindow", Hotkey),
  ("hotKeysShowHideQuickPasteWindow", Hotkey),
  ("hotKeysShowHideQuickClipPasteWindow", Hotkey),
  ("isAutoClearSettingsEnabled", Bool),
  ("isAutoCloseOnCopyPaste", Bool),
  ("isAutoFavoriteOnDoubleCopyEnabled", Bool),
  ("isAutoGenerateLinkCardsEnabled", Bool),
  ("isAutoMaskWordsListEnabled", Bool),
  ("isAutoPreviewLinkCardsEnabled", Bool),
  ("isBottomBarHidden", Bool),
  ("isClipNotesHoverCardsEnabled", Bool),
  ("isConcealedCopySecret", Bool),
  ("isDatePlaceholdersEnabled", Bool),
  ("isDoubleClickTrayToOpenEnabledOnWindows", Bool),
  ("isEscapeHidesWindow", Bool),
  ("isExclusionAppListEnabled", Bool),
  ("isExclusionListEnabled", Bool),
  ("isHideCollectionsOnNavBar", Bool),
  ("isHideMacOSDockIcon", Bool),
  ("isHistoryAutoTrimOnCaputureEnabled", Bool),
  ("isHistorySearchHidden", Bool),
  ("isHistoryAutoUpdateOnCaputureEnabled", Bool),
  ("isHistoryDetectLanguageEnabled", Bool),
  ("isHistoryEnabled", Bool),
  ("isHistoryLimitEnabled", Bool),
  ("isHistoryPanelVisibleOnly", Bool),
  ("isHistoryTimeHidden", Bool),
  ("isImageCaptureDisabled", Bool),
  ("isKeepMainWindowClosedOnRestartEnabled", Bool),
  ("isKeepPinnedOnClearEnabled", Bool),
  ("isKeepStarredOnClearEnabled", Bool),
  ("isLeftClickTrayDisabledOnWindows", Bool),
  ("isLeftClickTrayToOpenEnabledOnWindows", Bool),
  ("isMainWindowOnTop", Bool),
  ("isMenuItemCopyOnlyEnabled", Bool),
  ("isMoreLinesOnRight", Bool),
  ("isMultipleClipsOpenEnabled", Bool),
  ("isNoteIconsEnabled", Bool),
  ("isPasteHidesPasteBar", Bool),
  ("isQuickClipPasteKeyHelpShown", Bool),
  ("isQuickPasteAutoClose", Bool),
  ("isQuickPasteCopyOnly", Bool),
  ("isQuickPasteHidesWindows", Bool),
  ("isQuickPastePlainLinks", Bool),
  ("isSavedClipsPanelVisibleOnly", Bool),
  ("isSearchNameOrLabelOnly", Bool),
  ("isSecretAppListEnabled", Bool),
  ("isShowCollectionNameOnNavBar", Bool),
  ("isShowDisabledCollectionsOnNavBarMenu", Bool),
  ("isShowHistoryCaptureOnLockedScreen", Bool),
  ("isShowNavBarItemsOnHoverOnly", Bool),
  ("isSimplifiedLayout", Bool),
  ("isSingleClickKeyboardFocus", Bool),
  ("isSingleClickToCopyPaste", Bool),
  ("isSingleClickToCopyPasteQuickWindow", Bool),
  ("isSkipSameTextCopyEnabled", Bool),
  ("isSmallWindowAllowed", Bool),
  ("isSpecialCopyPasteHistoryEnabled", Bool),
  ("isTitleBarHidden", Bool),
  ("newClipBorderWidth", Int(0, 5)),
  ("pasteSequenceEachSeparator", Text),
  ("specialPasteCategoriesOrder", Text),
  ("timePlaceholderFormat", Text),
  ("userSelectedLanguage", Text),
];

#[derive(Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
struct SettingsFile {
  format: String,
  version: u32,
  app_version: String,
  /// Null for a setting that was never changed
  settings: Map<String, Value>,
  /// What the page keeps itself, such as the font size. The page checks it.
  #[serde(default)]
  page: Value,
}

pub struct ReadSettings {
  pub settings: Vec<Setting>,
  pub page: Value,
}

/// The text of the file. Must run on the main thread, because of the hotkeys.
pub fn write(current: &SettingsMap, page: Value, app_version: String) -> Result<String, String> {
  let mut settings = Map::new();
  for (name, kind) in SETTINGS {
    let value = current.get(*name).map_or(Value::Null, |setting| match kind {
      Bool => setting.value_bool.into(),
      Text | OneOf(_) | Templates | Hotkey => setting.value_text.clone().into(),
      Int(..) => setting.value_int.into(),
    });
    // So that the file can always be read again
    if to_setting(name, kind, &value).is_some() {
      settings.insert(name.to_string(), value);
    } else if !matches!(kind, Hotkey) {
      // Not left out: a switch that deletes history would be there without its number
      return Err(format!("Wrong value: {}", name));
    }
  }

  let text = serde_json::to_string_pretty(&SettingsFile {
    format: FORMAT.to_string(),
    version: FORMAT_VERSION,
    app_version,
    settings,
    page,
  })
  .map_err(|e| e.to_string())?;
  if text.len() > MAX_SIZE {
    return Err("The settings are too large".to_string());
  }
  Ok(text)
}

/// What has to be saved. Settings that are not known are left out, and one wrong value is an
/// error for the whole file. Must run on the main thread, because of the hotkeys.
pub fn read(text: &str, current: &SettingsMap) -> Result<ReadSettings, String> {
  // Some editors put a sign at the start that JSON does not allow
  let file: SettingsFile = serde_json::from_str(text.trim_start_matches('\u{feff}'))
    .map_err(|_| "Not a settings file".to_string())?;
  if file.format != FORMAT {
    return Err("Not a settings file".to_string());
  }
  if file.version != FORMAT_VERSION {
    return Err(format!("Made with PasteBar {}", file.app_version));
  }

  let mut settings = Vec::new();
  for (name, kind) in SETTINGS {
    let Some(value) = file.settings.get(*name) else {
      continue;
    };
    // The same as a setting that was never saved
    if value.is_null() && !current.contains_key(*name) {
      continue;
    }
    settings.push(to_setting(name, kind, value).ok_or_else(|| format!("Wrong value: {}", name))?);
  }

  // With only one panel there is nothing to split
  let is_one_panel = settings.iter().any(|setting| {
    ONE_PANEL.contains(&setting.name.as_str()) && setting.value_bool == Some(true)
  });
  if is_one_panel {
    settings.push(Setting {
      name: SPLIT_SETTING.to_string(),
      value_text: None,
      value_bool: Some(false),
      value_int: None,
    });
  }
  Ok(ReadSettings {
    settings,
    page: file.page,
  })
}

fn to_setting(name: &str, kind: &Kind, value: &Value) -> Option<Setting> {
  let mut setting = Setting {
    name: name.to_string(),
    value_text: None,
    value_bool: None,
    value_int: None,
  };
  match kind {
    _ if value.is_null() => {}
    Bool => setting.value_bool = Some(value.as_bool()?),
    Text => setting.value_text = Some(value.as_str()?.to_string()),
    OneOf(texts) => {
      let text = texts.iter().find(|text| value.as_str() == Some(**text))?;
      setting.value_text = Some(text.to_string());
    }
    Templates => {
      let text = value.as_str()?;
      if !text.is_empty() {
        // A struct can also be read from a list, so the objects are checked first
        for template in serde_json::from_str::<Vec<Map<String, Value>>>(text).ok()? {
          serde_json::from_value::<Template>(Value::Object(template)).ok()?;
        }
      }
      setting.value_text = Some(text.to_string());
    }
    Hotkey => {
      let text = value.as_str()?;
      // Earlier versions could save some that do not work
      if !text.trim().is_empty() {
        keys::check(&keys::parse(text)?).ok()?;
      }
      setting.value_text = Some(text.to_string());
    }
    Int(min, max) => {
      let number = i32::try_from(value.as_i64()?).ok()?;
      if !(*min..=*max).contains(&number) {
        return None;
      }
      setting.value_int = Some(number);
    }
  }
  Some(setting)
}

/// Whether history items can be deleted that are kept now
pub fn deletes_history(changed: &[Setting], current: &SettingsMap) -> bool {
  let mut after = current.clone();
  after.extend(
    changed
      .iter()
      .map(|setting| (setting.name.clone(), setting.clone())),
  );
  let is_on = |name: &str| {
    after
      .get(name)
      .and_then(|setting| setting.value_bool)
      .unwrap_or(false)
  };
  let value = |map: &SettingsMap, name: &str| {
    map
      .get(name)
      .map(|s| (s.value_bool, s.value_int, s.value_text.clone()))
  };
  let is_changed = |names: &[&str]| {
    names
      .iter()
      .any(|name| value(&after, name) != value(current, name))
  };

  let limit = [
    "isHistoryLimitEnabled",
    "historyLimit",
    "isKeepPinnedOnClearEnabled",
    "isKeepStarredOnClearEnabled",
  ];
  let auto_clear = [
    "isAutoClearSettingsEnabled",
    "autoClearSettingsDuration",
    "autoClearSettingsDurationType",
    "isKeepPinnedOnClearEnabled",
    "isKeepStarredOnClearEnabled",
  ];
  (is_on(limit[0]) && is_changed(&limit)) || (is_on(auto_clear[0]) && is_changed(&auto_clear))
}

#[cfg(test)]
mod tests {
  use super::*;
  use regex::Regex;
  use std::collections::BTreeSet;

  /// They belong to one computer, or to its passcode. A new setting is in this list or in
  /// `SETTINGS`.
  const LEFT_OUT: &[&str] = &[
    "announcementShownIn",
    "appLastUpdateDate",
    "appLastUpdateVersion",
    "appToursCompletedList",
    "appToursSkippedList",
    "hasPinProtectedCollections",
    "idleScreenAutoLockTimeInMinutes",
    "isAnonymousAnalyticsEnabled",
    "isAppLocked",
    "isFirstRun",
    "isFirstRunAfterUpdate",
    "isIdleScreenAutoLockEnabled",
    "isScreenLockPassCodeRequireOnStart",
    "isSkipAutoStartPrompt",
    "isSplitView",
    "lastOpenWindows",
    "licenseKey",
    "protectedCollections",
    "screenLockPassCode",
    "screenLockPassCodeLength",
    "screenLockRecoveryPasswordMasked",
  ];

  fn map(list: &[(&str, Value)]) -> SettingsMap {
    list
      .iter()
      .map(|(name, value)| {
        let setting = Setting {
          name: name.to_string(),
          value_bool: value.as_bool(),
          value_text: value.as_str().map(String::from),
          value_int: value.as_i64().map(|n| n as i32),
        };
        (name.to_string(), setting)
      })
      .collect()
  }

  fn file(settings: Value) -> String {
    serde_json::json!({
      "format": FORMAT, "version": 1, "appVersion": "0.8.0", "settings": settings, "page": {}
    })
    .to_string()
  }

  fn source(path: &str) -> String {
    let path = std::path::Path::new(env!("CARGO_MANIFEST_DIR")).join(path);
    std::fs::read_to_string(&path).unwrap_or_else(|e| panic!("{}: {}", path.display(), e))
  }

  #[test]
  fn every_setting_is_exported_or_left_out() {
    let ui = "../packages/pastebar-app-ui/src/";
    let mut names = BTreeSet::new();
    let mut find = |text: &str, pattern: &str| {
      let before = names.len();
      for found in Regex::new(pattern).unwrap().captures_iter(text) {
        names.insert(found[1].to_string());
      }
      assert!(names.len() > before, "nothing found with {}", pattern);
    };

    let store = source(&format!("{ui}store/settingsStore.ts"));
    find(&store, r"updateSetting\(\s*'(\w+)'");
    let app = source(&format!("{ui}App.tsx"));
    find(&app, r"settings\.(\w+)\?\.value(?:Bool|Text|Int)");
    let options = source(&format!("{ui}store/options.ts"));
    let options = options.split("export type Options").next().unwrap();
    find(options, r"(?m)^  (\w+):");
    find(&source("src/hotkeys/registry.rs"), r#""(hotKeys\w+)""#);
    find(
      &source("src/app_windows.rs"),
      r#"_SETTING: &str = "(\w+)""#,
    );

    let known: BTreeSet<String> = SETTINGS
      .iter()
      .map(|(name, _)| *name)
      .chain(LEFT_OUT.iter().copied())
      .map(String::from)
      .collect();
    let missing: Vec<_> = names.difference(&known).collect();
    assert!(
      missing.is_empty(),
      "Add them to SETTINGS, or to LEFT_OUT if they belong to one computer: {:?}",
      missing
    );
    assert!(!SETTINGS.iter().any(|(name, _)| LEFT_OUT.contains(name)));
  }

  #[test]
  fn another_computer_gets_the_same_settings() {
    let here = map(&[
      ("isHistoryEnabled", false.into()),
      ("autoMaskWordsList", "one\ntwo".into()),
      ("copyPasteDelay", 3.into()),
      ("globalTemplates", r#"[{"id":"1","name":"a","value":"b","isEnabled":true}]"#.into()),
      ("screenLockPassCode", "secret".into()),
      ("protectedCollections", "secret".into()),
    ]);
    let page = serde_json::json!({ "fontSize": "110%" });
    let text = write(&here, page.clone(), "0.8.0".to_string()).unwrap();
    assert!(!text.contains("secret"));
    assert!(!LEFT_OUT.iter().any(|name| text.contains(name)));

    let there = map(&[
      ("isHistoryEnabled", true.into()),
      ("isEscapeHidesWindow", true.into()),
    ]);
    let read = read(&text, &there).unwrap();
    assert_eq!(read.page, page);
    let saved: SettingsMap = read
      .settings
      .into_iter()
      .map(|setting| (setting.name.clone(), setting))
      .collect();
    assert_eq!(saved["isHistoryEnabled"].value_bool, Some(false));
    assert_eq!(saved["autoMaskWordsList"].value_text.as_deref(), Some("one\ntwo"));
    assert_eq!(saved["copyPasteDelay"].value_int, Some(3));
    // Changed there, and never here
    assert_eq!(saved["isEscapeHidesWindow"].value_bool, None);
    assert_eq!(saved.len(), 5);
  }

  #[test]
  fn only_known_settings_with_good_values_are_read() {
    let read_settings = |settings: Value| read(&file(settings), &SettingsMap::new());
    let found = read_settings(serde_json::json!({
      "screenLockPassCode": "x", "isAppLocked": true, "somethingNew": 1, "historyLimit": 500
    }));
    let found = found.unwrap().settings;
    assert_eq!(found.len(), 1);
    assert_eq!(found[0].name, "historyLimit");

    for wrong in [
      serde_json::json!({ "historyLimit": 1 }),
      serde_json::json!({ "historyLimit": "500" }),
      serde_json::json!({ "autoClearSettingsDuration": 0 }),
      serde_json::json!({ "copyPasteDelay": 99_999_999_999_i64 }),
      serde_json::json!({ "isHistoryEnabled": "yes" }),
      serde_json::json!({ "globalTemplates": "[1]" }),
      serde_json::json!({ "globalTemplates": r#"[{"id":"1","name":{},"value":"b"}]"# }),
      serde_json::json!({ "globalTemplates": r#"[["1","a","b"]]"# }),
      serde_json::json!({ "autoClearSettingsDurationType": "years" }),
      serde_json::json!({ "autoClearSettingsDuration": 2_000_000_000 }),
      serde_json::json!({ "clipTextMinLength": -1 }),
      serde_json::json!({ "copyPasteDelay": 1_000 }),
      serde_json::json!({ "hotKeysShowHideMainAppWindow": "A" }),
      serde_json::json!({ "hotKeysShowHideMainAppWindow": "Shift+A" }),
      serde_json::json!({ "hotKeysShowHideMainAppWindow": "Control+V" }),
      serde_json::json!({ "hotKeysShowHideMainAppWindow": "Control+" }),
      serde_json::json!({ "isHistoryEnabled": true, "userSelectedLanguage": 5 }),
    ] {
      assert!(read_settings(wrong.clone()).is_err(), "{}", wrong);
    }

    let one_panel = read_settings(serde_json::json!({ "isHistoryPanelVisibleOnly": true }));
    let names: Vec<_> = one_panel.unwrap().settings.into_iter().map(|s| s.name).collect();
    assert_eq!(names, ["isHistoryPanelVisibleOnly", "isSplitView"]);

    for text in ["", "{}", "[]", "text", r#"{"format":"other"}"#] {
      assert!(read(text, &SettingsMap::new()).is_err(), "{}", text);
    }
    let newer = file(serde_json::json!({})).replace("\"version\":1", "\"version\":2");
    assert!(read(&newer, &SettingsMap::new()).is_err());
  }

  #[test]
  fn warns_before_history_is_deleted() {
    let warns = |changed: &[(&str, Value)], current: &[(&str, Value)]| {
      let changed: Vec<Setting> = map(changed).into_values().collect();
      deletes_history(&changed, &map(current))
    };
    let on = ("isHistoryLimitEnabled", Value::from(true));
    let clear = ("isAutoClearSettingsEnabled", Value::from(true));
    let limit = |number: i32| ("historyLimit", Value::from(number));

    assert!(warns(&[on.clone(), limit(100)], &[]));
    assert!(warns(&[clear.clone()], &[]));
    assert!(warns(&[limit(100)], &[on.clone(), limit(500)]));
    assert!(warns(
      &[("isKeepPinnedOnClearEnabled", false.into())],
      &[clear.clone(), ("isKeepPinnedOnClearEnabled", true.into())]
    ));
    assert!(!warns(&[on.clone(), limit(100)], &[on.clone(), limit(100)]));
    assert!(!warns(&[limit(100)], &[]));
    assert!(!warns(&[("isHistoryEnabled", true.into())], &[on, clear]));
  }
}

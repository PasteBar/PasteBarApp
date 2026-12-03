use regex::Regex;
use serde::{Deserialize, Serialize};

use crate::app_windows;
use crate::tray;
use crate::models::{ClipboardHistory, Setting};
use crate::services::utils::{debug_output, mask_value};
use crate::services::{collections_service, history_service};

use crate::services::translations::translations::Translations;

use std::collections::HashMap;
use std::sync::Mutex;
use tauri::State;
pub struct DbItems(pub Mutex<Vec<collections_service::AssociatedMenu>>);
pub struct DbRecentHistoryItems(pub Mutex<Vec<ClipboardHistory>>);

/// One line of the tray menu. The menu is plain data until the tray needs it, so that it can be
/// compared with the one that is already there.
#[derive(Clone, Debug, PartialEq)]
pub enum MenuEntry {
  Item {
    id: String,
    text: String,
    is_enabled: bool,
    accelerator: Option<String>,
  },
  Submenu {
    text: String,
    entries: Vec<MenuEntry>,
  },
  Separator,
}

impl MenuEntry {
  fn item(id: impl Into<String>, text: impl Into<String>) -> Self {
    Self::Item {
      id: id.into(),
      text: text.into(),
      is_enabled: true,
      accelerator: None,
    }
  }

  fn submenu(text: impl Into<String>, entries: Vec<MenuEntry>) -> Self {
    Self::Submenu {
      text: text.into(),
      entries,
    }
  }

  fn disabled(mut self) -> Self {
    if let Self::Item { is_enabled, .. } = &mut self {
      *is_enabled = false;
    }
    self
  }

  #[cfg(target_os = "macos")]
  fn accelerator(mut self, keys: &str) -> Self {
    if let Self::Item { accelerator, .. } = &mut self {
      *accelerator = Some(keys.to_string());
    }
    self
  }
}

#[derive(Serialize, Deserialize, Debug)]
pub struct MenuStructure {
  pub title: String,
  pub id: String,
  pub tooltip: String,
}

#[derive(Serialize, Deserialize, Debug)]
pub struct AssociatedItemTree {
  pub item: collections_service::AssociatedMenu,
  pub children: Vec<AssociatedItemTree>,
}

#[tauri::command]
pub fn build_system_menu(
  app_handle: tauri::AppHandle,
  db_items_state: tauri::State<DbItems>,
  db_recent_history_items_state: tauri::State<DbRecentHistoryItems>,
  app_settings: tauri::State<Mutex<HashMap<String, Setting>>>,
) {
  update_system_menu(
    &app_handle,
    db_items_state,
    db_recent_history_items_state,
    app_settings,
  )
  .unwrap()
}

pub fn update_system_menu(
  app_handle: &tauri::AppHandle,
  db_items_state: State<DbItems>,
  db_recent_history_items_state: State<DbRecentHistoryItems>,
  app_settings: State<Mutex<HashMap<String, Setting>>>,
) -> Result<(), String> {
  match build_tray_menu(db_items_state, db_recent_history_items_state, app_settings) {
    Ok(entries) => {
      tray::set_menu(app_handle, entries);
      Ok(())
    }
    Err(error_msg) => {
      Err(format!("Failed to build tray menu: {}", error_msg))
    }
  }
}

fn get_active_collection_with_menu_items(
) -> Result<Vec<collections_service::AssociatedMenu>, diesel::result::Error> {
  let collection_with_items = collections_service::get_active_collection_with_menu_items()?;
  Ok(collection_with_items.items)
}

fn build_tree(
  items: &[collections_service::AssociatedMenu],
  parent_id: &Option<String>,
) -> Vec<AssociatedItemTree> {
  let mut filtered_and_sorted: Vec<_> = items
    .iter()
    .filter(|&item| item.parent_id == *parent_id && !item.is_deleted && item.is_active)
    .collect(); // Collect the filtered items into a vector

  filtered_and_sorted.sort_by(|a, b| a.order_number.cmp(&b.order_number)); // Sorting the vector based on order_number

  filtered_and_sorted
    .iter()
    .map(|&item| {
      let children = build_tree(items, &Some(item.item_id.clone()));
      AssociatedItemTree {
        item: item.clone(),
        children,
      }
    })
    .collect::<Vec<AssociatedItemTree>>()
}

fn add_items_to_menu(
  menu: &mut Vec<MenuEntry>,
  items: &[AssociatedItemTree],
  is_app_locked: bool,
) {
  for item_tree in items {
    let item = &item_tree.item;

    if item.is_separator {
      menu.push(MenuEntry::Separator);
    } else if item.is_folder && !is_app_locked {
      let mut entries = Vec::new();
      add_items_to_menu(&mut entries, &item_tree.children, is_app_locked);
      menu.push(MenuEntry::submenu(&item.name, entries));
    } else {
      let entry = MenuEntry::item(&item.item_id, &item.name);
      if is_app_locked || (item.is_disabled && !item.is_folder) {
        menu.push(entry.disabled());
      } else {
        menu.push(entry);
      }
    }
  }
}

pub fn build_tray_menu(
  db_items_state: State<DbItems>,
  db_recent_history_items_state: State<DbRecentHistoryItems>,
  app_settings: State<Mutex<HashMap<String, Setting>>>,
) -> Result<Vec<MenuEntry>, String> {
  let db_items_result = get_active_collection_with_menu_items();
  let db_recent_history_items_result = match history_service::get_recent_clipboard_histories(10) {
    Ok(items) => items,
    Err(_) => Vec::new(),
  };

  let settings_map = app_settings.lock().unwrap();

  let mut is_history_enabled = true;
  let mut is_app_locked = false;
  let is_split = app_windows::is_split_in(&settings_map);

  if let Some(setting) = settings_map.get("isAppLocked") {
    if let Some(value_bool) = setting.value_bool {
      is_app_locked = value_bool;
    }
  }

  if let Some(setting) = settings_map.get("isHistoryEnabled") {
    if let Some(value_bool) = setting.value_bool {
      is_history_enabled = value_bool;
    }
  }

  let mut auto_mask_words_list = Vec::new();

  if let Some(setting) = settings_map.get("isAutoMaskWordsListEnabled") {
    if let Some(value_bool) = setting.value_bool {
      if value_bool {
        auto_mask_words_list = settings_map
          .get("autoMaskWordsList")
          .and_then(|s| s.value_text.as_ref())
          .map_or(Vec::new(), |exclusion_list_text| {
            exclusion_list_text.lines().map(String::from).collect()
          });
      }
    }
  }

  // A click on a menu item locks the items first and then the settings
  drop(settings_map);

  match db_items_result {
    Ok(db_items) => {
      let tree = build_tree(&db_items, &None);
      let menu = build_system_tray_menu(
        &tree,
        &db_recent_history_items_result,
        is_history_enabled,
        is_app_locked,
        is_split,
        auto_mask_words_list,
      );
      let mut locked_state = db_items_state.0.lock().unwrap();
      *locked_state = db_items;
      let mut locked_recent_history_state = db_recent_history_items_state.0.lock().unwrap();
      *locked_recent_history_state = db_recent_history_items_result;

      Ok(menu)
    }
    Err(e) => {
      println!("Error retrieving items from the database: {:?}", e);
      Err("Failed to retrieve items from database".to_string())
    }
  }
}

fn build_system_tray_menu(
  tree: &[AssociatedItemTree],
  recent_history: &Vec<ClipboardHistory>,
  is_history_enabled: bool,
  is_app_locked: bool,
  is_split: bool,
  auto_mask_words_list: Vec<String>,
) -> Vec<MenuEntry> {
  let mut menu = Vec::new();
  let history_entry =
    recent_history_entry(recent_history, auto_mask_words_list, is_history_enabled, is_app_locked);

  #[cfg(target_os = "macos")]
  {
    add_open_items(&mut menu, is_app_locked, is_split);
    if let Some(history_entry) = &history_entry {
      menu.push(history_entry.clone());
      menu.push(MenuEntry::Separator);
    }
  }

  if tree.is_empty() {
    menu.push(MenuEntry::item(
      "add_first_menu_item",
      Translations::get("add_first_item_here"),
    ));
  } else {
    add_items_to_menu(&mut menu, tree, is_app_locked);
  }

  menu.push(MenuEntry::Separator);

  #[cfg(target_os = "windows")]
  {
    menu.extend(history_entry);
    add_open_items(&mut menu, is_app_locked, is_split);
  }

  let quit = MenuEntry::item("quit", Translations::get("quit"));
  #[cfg(target_os = "macos")]
  let quit = quit.accelerator("CmdOrCtrl+Q");
  menu.push(quit);

  menu
}

fn recent_history_entry(
  recent_history: &[ClipboardHistory],
  auto_mask_words_list: Vec<String>,
  is_history_enabled: bool,
  is_app_locked: bool,
) -> Option<MenuEntry> {
  if recent_history.is_empty() {
    return None;
  }

  let title = Translations::get("recent_history");
  if is_app_locked {
    return Some(MenuEntry::item("history_is_disabled", title).disabled());
  }
  Some(MenuEntry::submenu(
    title,
    recent_history_entries(recent_history, auto_mask_words_list, is_history_enabled),
  ))
}

/// Open PasteBar, which is a group with both windows while the view is split, and Quick Paste
fn add_open_items(menu: &mut Vec<MenuEntry>, is_app_locked: bool, is_split: bool) {
  let item = |id: &str, text: &str| MenuEntry::item(id, Translations::get(text));

  #[cfg(target_os = "macos")]
  let with_shortcut = |item: MenuEntry| item.accelerator("CmdOrCtrl+O");
  #[cfg(not(target_os = "macos"))]
  let with_shortcut = |item: MenuEntry| item;

  if is_app_locked {
    menu.push(with_shortcut(item("open", "unlock_pastebar")));
    return;
  }

  let quick_paste = item("open_quick_paste", "open_quick_paste");
  let open = if is_split {
    MenuEntry::submenu(
      Translations::get("open_pastebar"),
      vec![
        item("open_history", "history_window"),
        item("open", "boards_window"),
        with_shortcut(item("open_both", "both_windows")),
        MenuEntry::Separator,
        item("join_windows", "join_windows"),
      ],
    )
  } else {
    with_shortcut(item("open", "open_pastebar"))
  };

  // Open PasteBar is nearest to the tray icon, which is below the menu on Windows and above it
  // on macOS
  if cfg!(target_os = "windows") {
    menu.extend([quick_paste, open]);
  } else {
    menu.extend([open, quick_paste]);
  }
}

fn recent_history_entries(
  recent_history: &[ClipboardHistory],
  auto_mask_words_list: Vec<String>,
  is_history_enabled: bool,
) -> Vec<MenuEntry> {
  let mut entries = Vec::new();

  if !is_history_enabled {
    entries.push(
      MenuEntry::item(
        "history_is_disabled",
        Translations::get("history_capture_is_disabled"),
      )
      .disabled(),
    );
  }

  entries.extend(create_recent_history_items(
    recent_history,
    auto_mask_words_list,
  ));
  entries.push(MenuEntry::Separator);

  let id = if is_history_enabled {
    "disable_history_capture"
  } else {
    "enable_history_capture"
  };
  let toggle = MenuEntry::item(id, Translations::get(id));
  #[cfg(target_os = "macos")]
  let toggle = toggle.accelerator("CmdOrCtrl+H");
  entries.push(toggle);

  entries
}

fn create_recent_history_items(
  recent_history: &[ClipboardHistory],
  auto_mask_words_list: Vec<String>,
) -> Vec<MenuEntry> {
  // Precompile the regex patterns for each word in auto_mask_words_list
  let regex_patterns: Vec<Regex> = auto_mask_words_list
    .iter()
    .map(|word| Regex::new(&format!(r"(?i){}", regex::escape(word))).unwrap())
    .collect();

  recent_history
    .iter()
    .enumerate()
    .map(|(_index, item)| {
      let value = item
        .value
        .as_ref()
        .unwrap_or(&"".to_string())
        .trim()
        .split_whitespace()
        .collect::<Vec<&str>>()
        .join(" ");

      let title = if let Some(true) = item.is_image {
        format!(
          "{} {}x{}",
          Translations::get("clipboard_image_size"),
          item.image_width.unwrap_or_default(),
          item.image_height.unwrap_or_default()
        )
      } else if value.chars().count() > 35 {
        format!("{}...", value.chars().take(35).collect::<String>())
      } else {
        value
      };

      let final_title = if item.is_masked == Some(true) {
        let mut masked_title = title.clone();
        mask_value(&mut masked_title)
      } else if !auto_mask_words_list.is_empty() && item.has_masked_words == Some(true) {
        let mut title_value = title.clone();

        for (word, pattern) in auto_mask_words_list.iter().zip(&regex_patterns) {
          let masked_word = mask_value(&mut word.clone());
          title_value = pattern.replace_all(&title_value, &masked_word).to_string();
        }

        title_value
      } else {
        title
      };

      let entry = MenuEntry::item(&item.history_id, final_title);

      #[cfg(target_os = "macos")]
      let entry = entry.accelerator(&((_index + 1) % 10).to_string());

      entry
    })
    .collect()
}

#[cfg(test)]
mod tests {
  use super::*;

  fn item(id: &str, order: i32, flags: &[&str], parent: Option<&str>) -> serde_json::Value {
    let has = |flag| flags.contains(&flag);
    serde_json::json!({
      "itemId": id, "name": format!("Name {id}"), "parentId": parent, "orderNumber": order,
      "isActive": !has("inactive"), "isDeleted": false, "isDisabled": has("disabled"),
      "isFolder": has("folder"), "isSeparator": has("separator"), "isBoard": false,
      "isClip": false, "isMenu": true, "createdAt": 0, "updatedAt": 0,
      "createdDate": "2026-01-01T00:00:00", "updatedDate": "2026-01-01T00:00:00",
      "tabId": null, "collectionId": "c",
    })
  }

  fn tree(items: Vec<serde_json::Value>) -> Vec<AssociatedItemTree> {
    let items: Vec<collections_service::AssociatedMenu> = items
      .into_iter()
      .map(|item| serde_json::from_value(item).unwrap())
      .collect();
    build_tree(&items, &None)
  }

  /// One line for each entry, with the disabled ones in brackets
  fn lines(entries: &[MenuEntry], depth: usize) -> Vec<String> {
    let indent = "  ".repeat(depth);
    entries
      .iter()
      .flat_map(|entry| match entry {
        MenuEntry::Separator => vec![format!("{indent}---")],
        MenuEntry::Item { id, is_enabled, .. } if *is_enabled => vec![format!("{indent}{id}")],
        MenuEntry::Item { id, .. } => vec![format!("{indent}({id})")],
        MenuEntry::Submenu { text, entries } => {
          let mut result = vec![format!("{indent}{text}:")];
          result.extend(lines(entries, depth + 1));
          result
        }
      })
      .collect()
  }

  fn example() -> Vec<AssociatedItemTree> {
    tree(vec![
      item("second", 2, &["disabled"], None),
      item("first", 1, &[], None),
      item("line", 3, &["separator"], None),
      item("folder", 4, &["folder"], None),
      item("inside", 1, &[], Some("folder")),
      item("hidden", 5, &["inactive"], None),
    ])
  }

  #[test]
  fn shows_items_in_order() {
    let mut menu = Vec::new();
    add_items_to_menu(&mut menu, &example(), false);
    assert_eq!(
      lines(&menu, 0),
      ["first", "(second)", "---", "Name folder:", "  inside"]
    );
  }

  #[test]
  fn shows_nothing_inside_folders_while_locked() {
    let mut menu = Vec::new();
    add_items_to_menu(&mut menu, &example(), true);
    assert_eq!(lines(&menu, 0), ["(first)", "(second)", "---", "(folder)"]);
  }

  #[test]
  fn opens_windows_from_the_menu() {
    let open_items = |is_app_locked, is_split| {
      let mut menu = Vec::new();
      add_open_items(&mut menu, is_app_locked, is_split);
      lines(&menu, 0)
    };

    assert_eq!(open_items(true, true), ["open"]);
    let mut joined = open_items(false, false);
    joined.sort();
    assert_eq!(joined, ["open", "open_quick_paste"]);

    let split = open_items(false, true);
    for line in ["  open_history", "  open", "  open_both", "  join_windows"] {
      assert!(split.iter().any(|l| l == line), "{split:?}");
    }
  }

  #[test]
  fn can_be_compared() {
    let build = || {
      let mut menu = Vec::new();
      add_items_to_menu(&mut menu, &example(), false);
      menu
    };
    assert_eq!(build(), build());
    let mut changed = build();
    changed[0] = MenuEntry::item("first", "Another name");
    assert_ne!(changed, build());
  }
}

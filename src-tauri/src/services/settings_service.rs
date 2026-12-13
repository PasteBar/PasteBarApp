use diesel::prelude::*;
use diesel::result::Error;
use std::collections::HashMap;
use std::sync::{Arc, Mutex, PoisonError, RwLock};

use crate::db::{try_db_connection, DbConnection};
use crate::models::Setting;

use crate::schema::settings::dsl::*;

pub type SettingsMap = HashMap<String, Setting>;

/// The settings in memory. Reading gives a copy that does not change, so nobody waits while a
/// setting is saved, or while someone else works with the settings.
pub struct AppSettings {
  current: RwLock<Arc<SettingsMap>>,
  /// One save at a time, so that memory and database have the same order
  saving: Mutex<()>,
  /// What could not be saved. It is used until it is saved, or until the next start.
  unsaved: Mutex<SettingsMap>,
}

impl AppSettings {
  pub fn new(map: SettingsMap) -> Self {
    Self {
      current: RwLock::new(Arc::new(map)),
      saving: Mutex::new(()),
      unsaved: Mutex::new(SettingsMap::new()),
    }
  }

  pub fn all(&self) -> Arc<SettingsMap> {
    self
      .current
      .read()
      .unwrap_or_else(PoisonError::into_inner)
      .clone()
  }

  pub fn get(&self, setting_name: &str) -> Option<Setting> {
    self.all().get(setting_name).cloned()
  }

  pub fn get_bool(&self, setting_name: &str, default: bool) -> bool {
    self
      .all()
      .get(setting_name)
      .and_then(|setting| setting.value_bool)
      .unwrap_or(default)
  }

  /// Changes it until the next start, without saving it.
  pub fn set_in_memory(&self, setting: Setting) {
    self
      .unsaved
      .lock()
      .unwrap_or_else(PoisonError::into_inner)
      .insert(setting.name.clone(), setting.clone());

    let mut current = self
      .current
      .write()
      .unwrap_or_else(PoisonError::into_inner);
    let mut map = (**current).clone();
    map.insert(setting.name.clone(), setting);
    *current = Arc::new(map);
  }

  pub fn save(&self, setting: &Setting) -> Result<(), Error> {
    self.save_all(std::slice::from_ref(setting))
  }

  /// Saves all of them or none.
  pub fn save_all(&self, changed: &[Setting]) -> Result<(), Error> {
    if changed.is_empty() {
      return Ok(());
    }
    let _saving = self.saving.lock().unwrap_or_else(PoisonError::into_inner);
    // After the wait, because the data can be in another folder now
    self.save_with(&mut try_db_connection()?, changed)
  }

  /// Changes settings from their current values and saves them, in one step: a save from another window waits,
  /// so neither change is lost. Gives the saved ones.
  pub fn update_with<F: FnOnce(&SettingsMap) -> Vec<Setting>>(
    &self,
    change: F,
  ) -> Result<Vec<Setting>, Error> {
    let _saving = self.saving.lock().unwrap_or_else(PoisonError::into_inner);
    let changed = change(&self.all());
    if !changed.is_empty() {
      self.save_with(&mut try_db_connection()?, &changed)?;
    }
    Ok(changed)
  }

  fn save_with(&self, connection: &mut DbConnection, changed: &[Setting]) -> Result<(), Error> {
    connection.immediate_transaction(|connection| {
      changed
        .iter()
        .try_for_each(|setting| save_setting(connection, setting))
    })?;

    let mut unsaved = self.unsaved.lock().unwrap_or_else(PoisonError::into_inner);
    for setting in changed {
      unsaved.remove(&setting.name);
    }

    // All of them, because the database can be another one since the last time
    let mut map = load_settings(connection).unwrap_or_else(|e| {
      eprintln!("Failed to load the settings: {}", e);
      let mut map = (*self.all()).clone();
      map.extend(
        changed
          .iter()
          .map(|setting| (setting.name.clone(), setting.clone())),
      );
      map
    });
    map.extend(unsaved.clone());
    *self
      .current
      .write()
      .unwrap_or_else(PoisonError::into_inner) = Arc::new(map);
    Ok(())
  }
}

/// The list of apps, one per line, with the app added when it is not in it yet (in any case)
pub fn with_app_added(list: &str, app: &str) -> String {
  let app = app.trim();
  let mut apps: Vec<&str> = list
    .lines()
    .map(str::trim)
    .filter(|line| !line.is_empty())
    .collect();
  if !app.is_empty() && !apps.iter().any(|line| line.to_lowercase() == app.to_lowercase()) {
    apps.push(app);
  }
  apps.join("\n")
}

/// The list of apps, one per line, without the app (in any case)
pub fn with_app_removed(list: &str, app: &str) -> String {
  let app = app.trim().to_lowercase();
  list
    .lines()
    .map(str::trim)
    .filter(|line| !line.is_empty() && line.to_lowercase() != app)
    .collect::<Vec<_>>()
    .join("\n")
}

/// The words that are masked in the history, when that is turned on
pub fn auto_mask_words(map: &SettingsMap) -> Vec<String> {
  let is_enabled = map
    .get("isAutoMaskWordsListEnabled")
    .and_then(|setting| setting.value_bool)
    .unwrap_or(false);
  if !is_enabled {
    return Vec::new();
  }
  map
    .get("autoMaskWordsList")
    .and_then(|setting| setting.value_text.as_ref())
    .map_or(Vec::new(), |words| words.lines().map(String::from).collect())
}

pub fn load_all_settings() -> Result<SettingsMap, Error> {
  let mut connection = try_db_connection()?;
  load_settings(&mut connection)
}

fn load_settings(connection: &mut SqliteConnection) -> Result<SettingsMap, Error> {
  Ok(
    settings
      .load::<Setting>(connection)?
      .into_iter()
      .map(|setting| (setting.name.clone(), setting))
      .collect(),
  )
}

fn save_setting(connection: &mut SqliteConnection, setting: &Setting) -> Result<(), Error> {
  let updated = diesel::update(settings.find(&setting.name))
    .set((
      value_text.eq(&setting.value_text),
      value_bool.eq(&setting.value_bool),
      value_int.eq(&setting.value_int),
    ))
    .execute(connection)?;

  if updated == 0 {
    diesel::insert_into(settings)
      .values(setting)
      .execute(connection)?;
  }
  Ok(())
}

#[cfg(test)]
mod tests {
  use super::*;

  #[test]
  fn an_app_is_added_to_the_list_once() {
    assert_eq!(with_app_added("", "KeePass"), "KeePass");
    assert_eq!(with_app_added("KeePass\n", " Bitwarden "), "KeePass\nBitwarden");
    // Already in it, in another case; empty lines and spaces go
    assert_eq!(with_app_added(" keepass \n\nBitwarden", "KeePass"), "keepass\nBitwarden");
    assert_eq!(with_app_added("KeePass", "  "), "KeePass");
  }

  #[test]
  fn an_app_is_removed_from_the_list() {
    assert_eq!(with_app_removed("KeePass\nBitwarden", "KeePass"), "Bitwarden");
    // In any case and with spaces; empty lines go
    assert_eq!(with_app_removed(" keepass \n\nBitwarden", " KeePass "), "Bitwarden");
    assert_eq!(with_app_removed("KeePass", "KeePass"), "");
    // Not in it: the list stays
    assert_eq!(with_app_removed("KeePass\nBitwarden", "Notepad"), "KeePass\nBitwarden");
  }

  fn setting(setting_name: &str, text: Option<&str>, flag: Option<bool>) -> Setting {
    Setting {
      name: setting_name.to_string(),
      value_text: text.map(String::from),
      value_bool: flag,
      value_int: None,
    }
  }

  fn app_settings(list: Vec<Setting>) -> AppSettings {
    AppSettings::new(
      list
        .into_iter()
        .map(|setting| (setting.name.clone(), setting))
        .collect(),
    )
  }

  #[test]
  fn uses_the_default_without_a_value() {
    let app_settings = app_settings(vec![
      setting("off", None, Some(false)),
      setting("text", Some("a"), None),
    ]);
    assert!(!app_settings.get_bool("off", true));
    assert!(app_settings.get_bool("text", true));
    assert!(app_settings.get_bool("missing", true));
    assert!(!app_settings.get_bool("missing", false));
  }

  #[test]
  fn a_copy_stays_as_it_was() {
    let app_settings = app_settings(vec![setting("a", None, Some(false))]);
    let before = app_settings.all();
    app_settings.set_in_memory(setting("a", None, Some(true)));
    assert_eq!(before["a"].value_bool, Some(false));
    assert!(app_settings.get_bool("a", false));
  }

  #[test]
  fn masks_words_only_when_it_is_on() {
    let words = |flag| {
      auto_mask_words(
        &app_settings(vec![
          setting("isAutoMaskWordsListEnabled", None, flag),
          setting("autoMaskWordsList", Some("one\ntwo words"), None),
        ])
        .all(),
      )
    };
    assert_eq!(words(Some(true)), ["one", "two words"]);
    assert!(words(Some(false)).is_empty());
    assert!(words(None).is_empty());
  }

  #[test]
  fn keeps_what_could_not_be_saved() {
    let mut connection = crate::db::memory_connection();
    let app_settings = app_settings(vec![]);
    app_settings.set_in_memory(setting("isAppLocked", None, Some(true)));

    let other = [setting("a", None, Some(true)), setting("b", None, Some(true))];
    app_settings.save_with(&mut connection, &other).unwrap();
    assert!(app_settings.get_bool("isAppLocked", false));
    assert!(app_settings.get_bool("a", false) && app_settings.get_bool("b", false));

    // Unlocked again
    let unlocked = [setting("isAppLocked", None, Some(false))];
    app_settings.save_with(&mut connection, &unlocked).unwrap();
    assert!(!app_settings.get_bool("isAppLocked", true));
  }

  #[test]
  fn saves_new_and_existing_settings() {
    let mut connection = crate::db::memory_connection();
    save_setting(&mut connection, &setting("a", Some("1"), None)).unwrap();
    save_setting(&mut connection, &setting("b", None, Some(true))).unwrap();
    save_setting(&mut connection, &setting("a", Some("2"), None)).unwrap();

    let map = load_settings(&mut connection).unwrap();
    assert_eq!(map["a"].value_text.as_deref(), Some("2"));
    assert_eq!(map["b"].value_bool, Some(true));
  }
}

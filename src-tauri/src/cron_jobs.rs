use crate::commands::history_commands;
use crate::services::history_service;
use crate::services::settings_service::load_all_settings;
use crate::services::utils::debug_output;
use clokwerk::Scheduler;
pub static SCHEDULER: once_cell::sync::Lazy<std::sync::Mutex<Scheduler>> =
  once_cell::sync::Lazy::new(|| std::sync::Mutex::new(Scheduler::new()));

pub fn setup_cron_jobs() {
  let mut scheduler = SCHEDULER.lock().unwrap();

  run_history_cleanup_job();

  scheduler
    .every(clokwerk::Interval::Hours(1))
    .run(run_history_cleanup_job);
}

fn run_history_cleanup_job() {
  let settings = match load_all_settings() {
    Ok(settings) => settings,
    Err(e) => {
      eprintln!("Failed to load the settings: {}", e);
      return;
    }
  };

  if let Err(e) = history_service::apply_history_limit(&settings) {
    eprintln!("Failed to apply the history limit: {}", e);
  }

  let auto_clear_enabled = settings
    .get("isAutoClearSettingsEnabled")
    .and_then(|s| s.value_bool)
    .unwrap_or(false);

  if auto_clear_enabled {
    let duration_type: String = settings
      .get("autoClearSettingsDurationType")
      .and_then(|s| s.value_text.clone())
      .unwrap_or("months".to_string());
    let duration = settings
      .get("autoClearSettingsDuration")
      .and_then(|s| s.value_int)
      .unwrap_or(1);

    let keep_pinned = settings
      .get("isKeepPinnedOnClearEnabled")
      .and_then(|s| s.value_bool)
      .unwrap_or(false);
    
    let keep_starred = settings
      .get("isKeepStarredOnClearEnabled")
      .and_then(|s| s.value_bool)
      .unwrap_or(false);

    let deleted_count = history_commands::clear_clipboard_history_older_than(
      duration_type, 
      duration.to_string(),
      Some(keep_pinned),
      Some(keep_starred)
    );

    debug_output(|| {
      println!("Deleted {} items from clipboard history", deleted_count);
    });
  }
}

pub fn run_pending_jobs() {
  let mut scheduler = SCHEDULER.lock().unwrap();
  scheduler.run_pending();
}

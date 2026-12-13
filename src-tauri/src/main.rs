#![cfg_attr(
  all(not(debug_assertions), target_os = "windows"),
  windows_subsystem = "windows"
)]

#[cfg(target_os = "macos")]
#[macro_use]
extern crate objc;

mod app_lock;
mod app_windows;
mod clipboard;
mod commands;
mod constants;
mod cron_jobs;
mod db;
mod deep_links;
mod helpers;
mod hotkeys;
#[cfg(all(target_os = "macos", feature = "app-store"))]
mod login_item;
mod main_window;
mod menu;
mod metadata;
mod models;
mod quick_paste;
mod quickpaste_position;
mod schema;
mod services;
mod simple_cache;
mod start_log;
mod tray;
#[cfg(target_os = "macos")]
mod window_ext;
#[cfg(target_os = "macos")]
mod window_order;

use dotenv::dotenv;
use tauri::{Manager, WindowEvent};

use app_windows::OpenWindows;
use commands::*;
use services::settings_service::{load_all_settings, AppSettings};
use services::translations::translations::Translations;

fn main() {
  start_log::init();
  dotenv().ok();

  let context = tauri::generate_context!();
  let version = context.config().version.clone().unwrap_or_default();
  start_log::set_starting(&context.config().identifier, &version);

  let builder = tauri::Builder::default()
    // Must be the first plugin
    .plugin(tauri_plugin_single_instance::init(|app, args, _cwd| {
      // The deep link plugin gets the links
      if !args.iter().any(|arg| deep_links::is_link(arg)) {
        app_windows::spawn_open(app, OpenWindows::MAIN);
      }
    }))
    .plugin(tauri_plugin_deep_link::init())
    .plugin(tauri_plugin_clipboard_manager::init())
    .plugin(tauri_plugin_dialog::init())
    .plugin(tauri_plugin_global_shortcut::Builder::new().build())
    .plugin(tauri_plugin_opener::init())
    .plugin(tauri_plugin_os::init())
    .plugin(tauri_plugin_process::init());
  // The Mac App Store updates the app itself
  #[cfg(not(feature = "app-store"))]
  let builder = builder.plugin(tauri_plugin_updater::Builder::new().build());

  builder
    .on_page_load(|webview, payload| {
      // The old page can have been recording a hotkey
      if payload.event() == tauri::webview::PageLoadEvent::Started {
        hotkeys::spawn_stop_recording(webview.app_handle(), webview.label());
      }
    })
    .on_window_event(|window, event| {
      hotkeys::on_window_event(window.app_handle(), window.label(), event);

      // AppKit can show the window buttons again after these
      let hide_window_buttons = || {
        #[cfg(target_os = "macos")]
        if matches!(window.label(), "main" | "history") {
          use window_ext::WindowButtons;
          window.hide_window_buttons();
        }
      };

      match event {
        WindowEvent::CloseRequested { api, .. } => {
          // Quick Paste is made again each time, and is not one of the windows that are remembered
          if window.label() != quick_paste::LABEL {
            if let Err(e) = app_windows::hide(window.app_handle(), window.label()) {
              eprintln!("Failed to hide the window: {}", e);
            }
            api.prevent_close();
          }
        }
        WindowEvent::Focused(false) => {}
        WindowEvent::ThemeChanged(..)
        | WindowEvent::Resized(..)
        | WindowEvent::ScaleFactorChanged { .. }
        | WindowEvent::Focused(true) => hide_window_buttons(),
        _ => {}
      }
    })
    .setup(|app| {
      db::init(app);
      app.manage(AppSettings::new(load_all_settings()?));
      let settings = app.state::<AppSettings>().all();
      cron_jobs::setup_cron_jobs();

      #[cfg(target_os = "macos")]
      if settings
        .get("isHideMacOSDockIcon")
        .and_then(|setting| setting.value_bool)
        .unwrap_or(false)
      {
        app.set_activation_policy(tauri::ActivationPolicy::Accessory);
      }

      #[cfg(target_os = "windows")]
      tray::save_missing_click_settings(app.handle());

      app_lock::lock_at_start(app.handle());

      #[cfg(target_os = "macos")]
      main_window::set_menu(app)?;

      if let Some(language) = settings
        .get("userSelectedLanguage")
        .and_then(|setting| setting.value_text.as_ref())
      {
        Translations::set_user_language(language);
      }

      main_window::create(app)?;

      match menu::build_tray_menu(app.handle()) {
        Ok(menu) => tray::create(app.handle(), menu)?,
        Err(e) => eprintln!("{}", e),
      }

      #[cfg(debug_assertions)]
      app_windows::open_devtools_at_start(app.handle());

      deep_links::init(app);
      hotkeys::init(app.handle());

      Ok(())
    })
    .invoke_handler(tauri::generate_handler![
      app_commands::app_ready,
      app_windows::quit_app,
      app_windows::show_window,
      app_windows::hide_window,
      app_windows::toggle_windows,
      app_windows::split_windows,
      app_windows::join_windows,
      app_commands::get_app_settings,
      app_commands::get_bool_setting,
      app_commands::update_setting,
      app_commands::add_to_secret_app_list,
      app_commands::remove_from_secret_app_list,
      history_commands::set_clipboard_history_masked,
      tray::update_left_click_tray_env,
      backup_restore_commands::create_backup,
      backup_restore_commands::list_backups,
      backup_restore_commands::restore_backup,
      backup_restore_commands::delete_backup,
      backup_restore_commands::get_data_paths,
      backup_restore_commands::export_settings,
      backup_restore_commands::check_settings_file,
      backup_restore_commands::import_settings,
      tabs_commands::delete_tab,
      tabs_commands::create_tab,
      tabs_commands::update_tab,
      tabs_commands::update_tabs,
      items_commands::upload_image_file_to_item_id,
      items_commands::create_item,
      items_commands::duplicate_item,
      items_commands::duplicate_menu_item,
      items_commands::update_item_by_id,
      items_commands::update_items_by_ids,
      items_commands::update_menu_item_by_id,
      items_commands::update_menu_items_by_ids,
      items_commands::update_item_value_by_history_id,
      items_commands::delete_item_by_id,
      items_commands::delete_items_by_ids,
      items_commands::delete_image_by_item_by_id,
      items_commands::delete_menu_item_by_id,
      items_commands::delete_menu_items_by_ids,
      items_commands::update_pinned_items_by_ids,
      items_commands::unpin_all_items_clips,
      items_commands::move_pinned_clip_item_up_down,
      items_commands::add_image_to_item_id,
      items_commands::link_clip_to_menu_item,
      items_commands::save_to_file_clip_item,
      clipboard_commands::copy_text,
      clipboard_commands::copy_paste,
      clipboard_commands::copy_history_item,
      clipboard_commands::copy_paste_history_item,
      clipboard_commands::copy_paste_clip_item,
      clipboard_commands::copy_clip_item,
      clipboard_commands::run_form_fill,
      clipboard_commands::run_template_fill,
      link_metadata_commands::fetch_link_metadata,
      link_metadata_commands::fetch_path_metadata,
      link_metadata_commands::fetch_link_track_metadata,
      link_metadata_commands::validate_audio,
      link_metadata_commands::delete_link_metadata,
      link_metadata_commands::get_link_metadata_by_item_id,
      link_metadata_commands::copy_link_metadata_to_new_item_id,
      link_metadata_commands::download_audio,
      collections_commands::get_collections,
      collections_commands::create_collection,
      collections_commands::get_collection,
      collections_commands::delete_collection_by_id,
      collections_commands::get_active_collection_with_menu_items,
      collections_commands::get_active_collection_with_clips,
      collections_commands::update_moved_menu_items_in_collection,
      collections_commands::update_collection_by_id,
      collections_commands::select_collection_by_id,
      collections_commands::update_moved_clips_in_collection,
      download_update::download_and_execute,
      history_commands::get_clipboard_history,
      history_commands::get_clipboard_history_pinned,
      history_commands::get_clipboard_history_by_id,
      history_commands::get_shown_clipboard_history_by_id,
      history_commands::delete_clipboard_history_by_ids,
      history_commands::find_clipboard_histories_by_value_or_filters,
      history_commands::get_recent_clipboard_histories,
      history_commands::get_clipboard_histories_within_date_range,
      history_commands::clear_clipboard_history_older_than,
      history_commands::count_history_items_over_limit,
      history_commands::set_history_limit,
      history_commands::clear_recent_clipboard_history,
      history_commands::count_clipboard_histories,
      history_commands::insert_clipboard_history,
      history_commands::update_clipboard_history_by_id,
      history_commands::update_clipboard_history_by_ids,
      history_commands::update_pinned_clipboard_history_by_ids,
      history_commands::unpin_all_clipboard_history_items,
      history_commands::move_pinned_item_up_down,
      history_commands::find_clipboard_history_by_id,
      history_commands::search_clipboard_histories_by_value_or_filters,
      history_commands::save_to_file_history_item,
      history_commands::get_history_items_source_apps,
      menu::build_system_menu,
      app_commands::get_device_id,
      shell_commands::check_path,
      shell_commands::path_type_check,
      shell_commands::run_shell_command,
      request_commands::run_web_request,
      request_commands::run_web_scraping,
      request_commands::send_error_report,
      translations_commands::update_translation_keys,
      translations_commands::change_menu_language,
      security_commands::hash_password,
      security_commands::verify_password,
      security_commands::store_os_password,
      security_commands::verify_os_password,
      security_commands::delete_os_password,
      security_commands::get_stored_os_password,
      user_settings_command::cmd_get_custom_db_path,
      // user_settings_command::cmd_set_custom_db_path, // Replaced by cmd_set_and_relocate_db
      // user_settings_command::cmd_remove_custom_db_path, // Replaced by cmd_revert_to_default_db_location
      user_settings_command::cmd_create_directory,
      user_settings_command::cmd_validate_custom_db_path,
      user_settings_command::cmd_check_custom_data_path,
      user_settings_command::cmd_set_and_relocate_data,
      user_settings_command::cmd_revert_to_default_data_location,
      user_settings_command::cmd_get_all_settings,
      user_settings_command::cmd_get_setting,
      user_settings_command::cmd_set_setting,
      user_settings_command::cmd_remove_setting,
      format_converter_commands::format_convert,
      app_commands::ask_osx_accessibility,
      app_commands::open_osx_accessibility_preferences,
      app_commands::check_osx_accessibility_preferences,
      app_commands::open_path_or_app,
      app_commands::autostart,
      app_commands::is_autostart_enabled,
      quick_paste::open_quickpaste_window,
      quick_paste::open_quickclip_window,
      quick_paste::quickpaste_hide_paste_close,
      quick_paste::get_quickpaste_mode,
      quick_paste::paste_and_hide,
      quick_paste::quickclip_copy_only,
      quick_paste::is_quickpaste_open,
      quick_paste::quickpaste_page_started,
      tray::set_icon,
      hotkeys::get_hotkeys,
      hotkeys::start_recording_hotkey,
      hotkeys::stop_recording_hotkey,
      hotkeys::set_hotkey,
      hotkeys::clear_hotkey
    ])
    .plugin(clipboard::init())
    .plugin(
      window_state::Builder::default()
        // Opens next to the cursor, and saves its size itself
        .with_denylist(&[quick_paste::LABEL])
        .build(),
    )
    .build(context)
    .expect("Error While Running PasteBar App")
    .run(|_app, _event| {
      // macOS starts a second PasteBar this way, and also after a click on the Dock icon
      #[cfg(target_os = "macos")]
      if let tauri::RunEvent::Reopen {
        has_visible_windows: false,
        ..
      } = _event
      {
        app_windows::spawn_open(_app, OpenWindows::MAIN);
      }
    });
}

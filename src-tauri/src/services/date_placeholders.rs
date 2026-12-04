//! `{{date}}`, `{{time}}` and `{{datetime}}` in clips, also with a format: `{{date:DD.MM.YYYY}}`.
//! The same formats are in `lib/date-placeholders.ts`, which shows them in the app.

use super::settings_service::SettingsMap;
use chrono::{DateTime, Datelike, Local, Timelike};
use lazy_static::lazy_static;
use regex::{Captures, Regex};

lazy_static! {
  static ref PLACEHOLDER: Regex =
    Regex::new(r"(?i)\{\{\s*(datetime|date|time)\s*(?::([^{}\r\n]*))?\}\}").unwrap();
  static ref FORMAT_PART: Regex = Regex::new(
    r"\[([^\]]*)\]|Y+|M+|D+|H+|h+|m+|s+|A+|a+"
  )
  .unwrap();
}

/// Nothing is changed while the setting is off. The names in `own_names` belong to the user.
pub fn fill_dates(text: &str, settings: &SettingsMap, own_names: &[&str]) -> String {
  fill_dates_at(text, settings, own_names, Local::now())
}

fn fill_dates_at(
  text: &str,
  settings: &SettingsMap,
  own_names: &[&str],
  now: DateTime<Local>,
) -> String {
  let is_enabled = settings
    .get("isDatePlaceholdersEnabled")
    .and_then(|s| s.value_bool)
    .unwrap_or(false);
  if !is_enabled || !text.contains("{{") {
    return text.to_string();
  }

  let saved_format = |name: &str, default: &str| {
    settings
      .get(name)
      .and_then(|s| s.value_text.clone())
      .filter(|format| !format.trim().is_empty())
      .unwrap_or_else(|| default.to_string())
  };

  PLACEHOLDER
    .replace_all(text, |found: &Captures| {
      let name = found[1].to_lowercase();
      let format = found.get(2).map_or("", |format| format.as_str().trim());
      if !format.is_empty() {
        return format_date(now, format);
      }
      if own_names.iter().any(|own| own.trim().to_lowercase() == name) {
        return found[0].to_string();
      }

      let date = || saved_format("datePlaceholderFormat", "YYYY-MM-DD");
      let time = || saved_format("timePlaceholderFormat", "HH:mm");
      let format = match name.as_str() {
        "date" => date(),
        "time" => time(),
        _ => format!("{} {}", date(), time()),
      };
      format_date(now, &format)
    })
    .to_string()
}

fn format_date(now: DateTime<Local>, format: &str) -> String {
  FORMAT_PART
    .replace_all(format, |found: &Captures| {
      if let Some(text) = found.get(1) {
        return text.as_str().to_string();
      }
      let two = |number: u32| format!("{:02}", number);
      let hour_12 = now.hour12().1;
      match &found[0] {
        "YYYY" => format!("{:04}", now.year()),
        "YY" => two(now.year() as u32 % 100),
        "MM" => two(now.month()),
        "M" => now.month().to_string(),
        "DD" => two(now.day()),
        "D" => now.day().to_string(),
        "HH" => two(now.hour()),
        "H" => now.hour().to_string(),
        "hh" => two(hour_12),
        "h" => hour_12.to_string(),
        "mm" => two(now.minute()),
        "m" => now.minute().to_string(),
        "ss" => two(now.second()),
        "s" => now.second().to_string(),
        "A" => if now.hour12().0 { "PM" } else { "AM" }.to_string(),
        "a" => if now.hour12().0 { "pm" } else { "am" }.to_string(),
        other => other.to_string(),
      }
    })
    .to_string()
}

#[cfg(test)]
mod tests {
  use super::*;
  use crate::models::Setting;
  use chrono::TimeZone;

  fn settings(values: &[(&str, &str)]) -> SettingsMap {
    let setting = |name: &str, value_bool, value_text: Option<&str>| {
      let setting = Setting {
        name: name.to_string(),
        value_text: value_text.map(String::from),
        value_bool,
        value_int: None,
      };
      (name.to_string(), setting)
    };
    std::iter::once(setting("isDatePlaceholdersEnabled", Some(true), None))
      .chain(values.iter().map(|(name, value)| setting(name, None, Some(value))))
      .collect()
  }

  fn fill(text: &str, settings: &SettingsMap, own_names: &[&str]) -> String {
    let now = Local.with_ymd_and_hms(2026, 3, 7, 15, 4, 9).unwrap();
    fill_dates_at(text, settings, own_names, now)
  }

  #[test]
  fn nothing_changes_while_it_is_off() {
    let text = "{{date}} {{time:HH}} {{datetime}}";
    assert_eq!(fill(text, &SettingsMap::new(), &[]), text);
  }

  #[test]
  fn dates_and_times_are_filled() {
    let standard = settings(&[]);
    for (text, filled) in [
      ("on {{date}}.", "on 2026-03-07."),
      ("{{ Date }} {{TIME}}", "2026-03-07 15:04"),
      ("{{datetime}}", "2026-03-07 15:04"),
      ("{{date:DD.MM.YYYY}}", "07.03.2026"),
      ("{{date: D/M/YY }}", "7/3/26"),
      ("{{time:h:mm:ss A}}", "3:04:09 PM"),
      ("{{datetime:YYYYMMDD[T]HHmmss}}", "20260307T150409"),
      ("{{date:}}", "2026-03-07"),
      ("{{dates}} {{update}} ${date} {date}", "{{dates}} {{update}} ${date} {date}"),
    ] {
      assert_eq!(fill(text, &standard, &[]), filled, "{text}");
    }
  }

  #[test]
  fn the_saved_formats_are_used() {
    let saved = settings(&[
      ("datePlaceholderFormat", "DD.MM.YYYY"),
      ("timePlaceholderFormat", "h:mm A"),
    ]);
    assert_eq!(fill("{{date}}|{{time}}|{{datetime}}", &saved, &[]), "07.03.2026|3:04 PM|07.03.2026 3:04 PM");
  }

  #[test]
  fn fields_of_the_user_win() {
    let text = "{{date}} {{time}} {{date:YYYY}}";
    assert_eq!(fill(text, &settings(&[]), &["Date"]), "{{date}} 15:04 2026");
  }

  #[test]
  fn twelve_hours() {
    let at = |hour| format_date(Local.with_ymd_and_hms(2026, 3, 7, hour, 0, 0).unwrap(), "hh a");
    assert_eq!([at(0), at(11), at(12), at(13)], ["12 am", "11 am", "12 pm", "01 pm"]);
  }
}

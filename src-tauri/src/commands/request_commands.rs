use crate::services::request_service::{self, Content, ContentScraping, HttpRequest, HttpScraping};

#[tauri::command(async)]
pub async fn run_web_request(request: HttpRequest) -> Result<Content, String> {
  request_service::run_web_request(request).await
}

#[tauri::command(async)]
pub async fn run_web_scraping(request: HttpScraping) -> Result<ContentScraping, String> {
  request_service::run_web_scraping(request).await
}

/// Only one address, so that the page cannot send data anywhere else.
#[cfg(debug_assertions)]
const ERROR_REPORT_URL: &str = "http://localhost:8788/api/error-report";
#[cfg(not(debug_assertions))]
const ERROR_REPORT_URL: &str = "https://contact.pastebar.app/api/error-report";

#[derive(serde::Deserialize)]
struct ErrorReportResponse {
  code: i32,
}

#[tauri::command]
pub async fn send_error_report(report: serde_json::Value) -> Result<(), String> {
  let response: ErrorReportResponse = reqwest::Client::new()
    .post(ERROR_REPORT_URL)
    .json(&report)
    .timeout(std::time::Duration::from_secs(15))
    .send()
    .await
    .map_err(|e| e.to_string())?
    .json()
    .await
    .map_err(|e| e.to_string())?;

  if response.code == 200 {
    Ok(())
  } else {
    Err(format!("The error report was not accepted: {}", response.code))
  }
}

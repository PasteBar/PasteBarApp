use crate::services::shell_service::{self, ExecHomeDir, OutputRegexFilter, OutputTemplate};

#[tauri::command]
pub async fn run_shell_command(
  exec_cmd: String,
  exec_home_dir: Option<ExecHomeDir>,
  output_template: Option<OutputTemplate>,
  output_regex_filter: Option<OutputRegexFilter>,
) -> Result<String, String> {
  shell_service::run_shell_command_async(
    exec_cmd,
    exec_home_dir,
    output_template,
    output_regex_filter,
  )
  .await
}

#[tauri::command(async)]
pub fn check_path(path: &str) -> Result<String, String> {
  shell_service::check_path(path)
}

#[tauri::command(async)]
pub fn path_type_check(path: &str) -> Result<String, String> {
  shell_service::path_type_check(path)
}

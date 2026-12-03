import { invoke } from '@tauri-apps/api/core'

export function appReady() {
  return invoke<null>('app_ready')
}

/** Opens this window, or the one with the label, also when it is minimized. */
export function showWindow(label?: string) {
  return invoke<null>('show_window', { label })
}

/** Hides this window. The view stays split. */
export function hideWindow() {
  return invoke<null>('hide_window')
}

/** Hides all windows, or opens those that were open last. */
export function toggleWindows() {
  return invoke<null>('toggle_windows')
}

/** Shows the history in its own window, until the windows are joined. */
export function splitWindows() {
  return invoke<null>('split_windows')
}

export function joinWindows() {
  return invoke<null>('join_windows')
}

/** Closing the main window is not enough while the history window exists. */
export function quitApp() {
  return invoke<null>('quit_app')
}

export function appSettings() {
  return invoke<null>('get_app_settings')
}

/** The saved value of an on/off setting, or null when it was never saved. */
export function getBoolSetting(name: string) {
  return invoke<boolean | null>('get_bool_setting', { name })
}

/** Fails when the report did not arrive. */
export function sendErrorReport(report: Record<string, unknown>) {
  return invoke<null>('send_error_report', { report })
}

export type Content = { body: string }

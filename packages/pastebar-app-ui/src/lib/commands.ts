declare global {
  interface Window {
    __TAURI_INVOKE__<T>(cmd: string, args?: Record<string, unknown>): Promise<T>
  }
}

const invoke = () => window.__TAURI_INVOKE__

export function appReady() {
  return invoke()<null>('app_ready')
}

export function appSettings() {
  return invoke()<null>('get_app_settings')
}

/** The saved value of an on/off setting, or null when it was never saved. */
export function getBoolSetting(name: string) {
  return invoke()<boolean | null>('get_bool_setting', { name })
}

export type Content = { body: string }

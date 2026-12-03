import { getCurrentWindow } from '@tauri-apps/api/window'

/** The window that shows this page. Its close() only asks, and destroy() really closes it. */
export const appWindow = getCurrentWindow()

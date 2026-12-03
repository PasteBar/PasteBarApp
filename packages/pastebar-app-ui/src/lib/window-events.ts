import { emit, listen, type Event } from '@tauri-apps/api/event'

import { appWindow } from './window'

/** Tauri does not say which window sent an event, so it is sent along. */
type WindowMessage<T> = {
  windowLabel: string
  payload?: T
}

/** Sends an event to all windows, also to this one, for listenToWindows. */
export function emitToWindows(event: string, payload?: unknown) {
  return emit(event, { windowLabel: appWindow.label, payload })
}

/** Listens to events of emitToWindows from all windows, also from this one. */
export function listenToWindows<T = unknown>(
  event: string,
  handler: (event: Event<T> & { windowLabel: string }) => void
) {
  return listen<WindowMessage<T>>(event, e => {
    handler({
      ...e,
      payload: e.payload.payload as T,
      windowLabel: e.payload.windowLabel,
    })
  })
}

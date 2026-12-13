import { invoke } from '@tauri-apps/api/core'
import type { TFunction } from 'i18next'

export type HotkeyAction = 'toggleWindows' | 'quickPaste' | 'quickClipPaste'

export type HotkeyProblem =
  | 'unavailable'
  | 'usedByOtherHotkey'
  | 'unreadable'
  | 'unsupportedKey'
  | 'needsModifier'
  | 'reserved'
  | 'notSaved'

export type Hotkey = {
  action: HotkeyAction
  /** What to show, or null without a hotkey */
  label: string | null
  /** Why it does not work */
  problem: HotkeyProblem | null
}

export type RecordedKeys = {
  ctrl: boolean
  shift: boolean
  alt: boolean
  meta: boolean
  code: string
  keyCode: number
}

/** Sent to all windows with the new hotkeys */
export const HOTKEYS_CHANGED_EVENT = 'hotkeys-changed'

// One after the other, so that the end of one recording cannot overtake the start of the next
let lastCall: Promise<unknown> = Promise.resolve()

function callInOrder<T>(command: string, args?: Record<string, unknown>) {
  const call = lastCall.then(() => invoke<T>(command, args))
  lastCall = call.catch(() => {})
  return call
}

export function getHotkeys() {
  return invoke<Hotkey[]>('get_hotkeys')
}

/** Pauses all hotkeys until the recording ends, so that this window gets the keys. */
export function startRecordingHotkey() {
  return callInOrder<null>('start_recording_hotkey')
}

export function stopRecordingHotkey() {
  return callInOrder<null>('stop_recording_hotkey')
}

/** Fails with a HotkeyProblem. Then the old hotkey stays. */
export function setHotkey(action: HotkeyAction, keys: RecordedKeys) {
  return callInOrder<null>('set_hotkey', { action, keys })
}

export function clearHotkey(action: HotkeyAction) {
  return callInOrder<null>('clear_hotkey', { action })
}

export function getHotkeyName(t: TFunction, action: HotkeyAction) {
  switch (action) {
    case 'toggleWindows':
      return t('Show/Hide Main App Window', { ns: 'settings2' })
    case 'quickPaste':
      return t('Show/Hide Quick Paste Window', { ns: 'settings2' })
    case 'quickClipPaste':
      return t('Show/Hide Quick Clip Paste Window', { ns: 'settings2' })
  }
}

export function getHotkeyProblemText(t: TFunction, problem: HotkeyProblem) {
  switch (problem) {
    case 'unavailable':
      return t('Another app or the system already uses this hotkey.', { ns: 'settings2' })
    case 'usedByOtherHotkey':
      return t('PasteBar already uses this hotkey.', { ns: 'settings2' })
    case 'unreadable':
      return t('This hotkey cannot be read. Please set it again.', { ns: 'settings2' })
    case 'unsupportedKey':
      return t('This key cannot be used.', { ns: 'settings2' })
    case 'needsModifier':
      return t('Add Ctrl, Alt or Cmd/Win.', { ns: 'settings2' })
    case 'reserved':
      return t('Other apps need this hotkey. Please use another one.', {
        ns: 'settings2',
      })
    default:
      return t('Could not save this setting.', { ns: 'settings2' })
  }
}

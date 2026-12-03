import { settingsStore } from '~/store/settingsStore'

// Longer than a double click, which is 500 ms by default on Windows
const PAUSE_MS = 600

let lastClickAt = 0
let isKeyHeld = false

window.addEventListener('keydown', e => (isKeyHeld = e.repeat), true)
window.addEventListener('keyup', () => (isKeyHeld = false), true)
window.addEventListener('pointerdown', () => (isKeyHeld = false), true)

/**
 * What a click on "Delete", or the Delete key, has to do now: show the question, delete, or
 * nothing, because it is the second half of a double click or a key that is held.
 *
 * Call it once for each click, also for the first one.
 */
export function nextDeleteStep({
  isAsked,
  isHistory = false,
}: {
  isAsked: boolean
  isHistory?: boolean
}): 'ask' | 'delete' | 'ignore' {
  const { deleteConfirmation } = settingsStore.getState()
  const now = Date.now()
  const isTooSoon = now - lastClickAt < PAUSE_MS
  lastClickAt = now

  if (deleteConfirmation === 'ask') {
    return isAsked ? 'delete' : 'ask'
  }
  if (isKeyHeld) {
    return 'ignore'
  }
  if (deleteConfirmation === 'doNotAsk' && isHistory) {
    return 'delete'
  }
  return !isAsked ? 'ask' : isTooSoon ? 'ignore' : 'delete'
}

import { settingsStore } from '~/store/settingsStore'

// Longer than a double click, which is 500 ms by default on Windows
const PAUSE_MS = 600

let lastClickAt = 0
let isKeyHeld = false
let isDoubleClick = false

window.addEventListener('keydown', e => (isKeyHeld = e.repeat), true)
window.addEventListener('keyup', () => (isKeyHeld = false), true)
window.addEventListener(
  'mousedown',
  e => {
    isKeyHeld = false
    // With the interval of the system, which can be longer than the pause above
    isDoubleClick = e.detail > 1
  },
  true
)
window.addEventListener('keydown', () => (isDoubleClick = false), true)

const isSomethingOpen = () =>
  document.querySelector('[role="dialog"], [role="alertdialog"], [role="menu"]') !== null

/**
 * What a click on "Delete", or the Delete key, has to do now: show the question, delete, or
 * nothing, because it is the second half of a double click or a key that is held.
 *
 * Call it once for each click, also for the first one.
 */
export function nextDeleteStep({
  isAsked,
  isHistory = false,
  isKeyInList = false,
}: {
  isAsked: boolean
  isHistory?: boolean
  /** The Delete key for the items that are selected in the list, maybe behind a dialog */
  isKeyInList?: boolean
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
    return isKeyInList && isSomethingOpen() ? 'ignore' : 'delete'
  }
  return !isAsked ? 'ask' : isTooSoon || isDoubleClick ? 'ignore' : 'delete'
}

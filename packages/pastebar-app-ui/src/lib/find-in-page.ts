import { showWindow } from './commands'
import { emitToWindows, listenToWindows } from './window-events'

const EVENT = 'find-in-history'
/** For a history window that is only created now, and does not listen yet */
const ASKED_AT = 'find-in-history-asked-at'
const MAX_WAIT = 10_000

/** The open clips with text that are on the page now. Others can be open on another tab. */
export const shownOpenClips = new Set<string>()

const isVisible = (selector: string) =>
  Boolean(document.querySelector(selector)?.getClientRects().length)

/** Puts the cursor into the search of the page, or of the history window */
export async function findInPage(isSplitPanelView: boolean) {
  if (isVisible('#side-panel_tour #history-find_tour')) {
    window.dispatchEvent(new Event(EVENT))
    return
  }

  const field = document.querySelector<HTMLInputElement>(
    '#app-settings-find, #menu-find_tour input'
  )
  if (field) {
    field.focus()
    field.select()
  } else if (isSplitPanelView && window.isMainWindow) {
    localStorage.setItem(ASKED_AT, String(Date.now()))
    await showWindow('history')
    await emitToWindows(EVENT)
  }
}

/**
 * Calls it when the main window wants to find something, and this window shows another page. It tells
 * whether the page is left.
 */
export function listenToFindOnOtherPage(goToHistory: () => boolean) {
  if (!window.isHistoryWindow) return
  const unlisten = listenToWindows(EVENT, () => {
    // The history finds out on its own then
    if (!isVisible('#side-panel_tour #history-find_tour') && !goToHistory()) {
      localStorage.removeItem(ASKED_AT)
    }
  })
  return () => {
    unlisten.then(stop => stop())
  }
}

/**
 * Calls it when somebody wants to find something in the history that this window shows. It tells
 * whether the search has the cursor now.
 */
export function listenToFindInHistory(find: () => boolean) {
  let timer: ReturnType<typeof setTimeout>
  const findNow = () => {
    clearTimeout(timer)
    if (find()) {
      localStorage.removeItem(ASKED_AT)
    } else if (
      window.isHistoryWindow &&
      Date.now() - Number(localStorage.getItem(ASKED_AT)) < MAX_WAIT
    ) {
      // The list is not there yet
      timer = setTimeout(findNow, 100)
    }
  }
  window.addEventListener(EVENT, findNow)
  const unlisten = window.isHistoryWindow ? listenToWindows(EVENT, findNow) : undefined
  if (window.isHistoryWindow && localStorage.getItem(ASKED_AT)) {
    findNow()
  }

  return () => {
    clearTimeout(timer)
    window.removeEventListener(EVENT, findNow)
    unlisten?.then(stop => stop())
  }
}

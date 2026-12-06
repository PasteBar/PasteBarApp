/**
 * The sizes of the boards that the panel groups save in localStorage: the pinned board against the
 * boards (`ClipsDashboard`), and the boards in each tab (`<tab>-panel-group-<row>`).
 */
const PREFIX = 'PanelGroup:sizes:'
const isBoardSizes = (key: string) =>
  key === `${PREFIX}ClipsDashboard` ||
  (key.startsWith(PREFIX) && /-panel-group-\d+$/.test(key))

/** The boards open with their default sizes again. Returns how many saved sizes were removed. */
export function resetBoardSizes() {
  try {
    const keys = Object.keys(localStorage).filter(isBoardSizes)
    keys.forEach(key => localStorage.removeItem(key))
    return keys.length
  } catch (error) {
    console.error('Failed to reset the board sizes', error)
    return 0
  }
}

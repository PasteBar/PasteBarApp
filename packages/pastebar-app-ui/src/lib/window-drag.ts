import { LogicalPosition } from '@tauri-apps/api/dpi'

import { appWindow } from '~/lib/window'

const isMac = navigator.userAgent.includes('Mac')

/** The drag that is going on. An older one does not move the window any more. */
let currentDrag = 0

/**
 * On macOS, the drag of Tauri starts with the event that macOS handled last when the page asks for it.
 * That can be a move instead of the press: then the window did not move, or jumped with its corner
 * under the mouse, for example on the first drag after Quick Paste. So the page moves the window
 * itself there: by as much as the mouse has moved since the press.
 */
export function dragWindow(press: MouseEvent) {
  if (!isMac) {
    appWindow.startDragging().catch(console.error)
    return
  }

  const drag = ++currentDrag
  const start = { x: press.screenX, y: press.screenY }
  let mouse = start
  let origin: { x: number; y: number } | undefined
  let isMoving = false
  let isDone = false
  // Also when the mouse is back where it was pressed, which moves the window back
  let hasMoved = false

  const move = async () => {
    // Also after the release, for a move that came before it. Never for a press without a move: a
    // double click maximizes the window in the meantime.
    if (!origin || isMoving || drag !== currentDrag || !hasMoved) return
    isMoving = true
    // Only the last position counts, while the one before is still on its way
    let target: { x: number; y: number } | undefined
    do {
      target = { x: origin.x + mouse.x - start.x, y: origin.y + mouse.y - start.y }
      await appWindow
        .setPosition(new LogicalPosition(target.x, target.y))
        .catch(console.error)
    } while (
      drag === currentDrag &&
      (origin.x + mouse.x - start.x !== target.x ||
        origin.y + mouse.y - start.y !== target.y)
    )
    isMoving = false
  }

  const handleMove = (event: MouseEvent) => {
    // The button was released outside of the window
    if (event.buttons !== 1) return stop()
    mouse = { x: event.screenX, y: event.screenY }
    if (mouse.x !== start.x || mouse.y !== start.y) hasMoved = true
    move()
  }
  const stop = () => {
    if (isDone) return
    isDone = true
    window.removeEventListener('mousemove', handleMove, true)
    window.removeEventListener('mouseup', stop, true)
    window.removeEventListener('blur', stop)
  }

  window.addEventListener('mousemove', handleMove, true)
  window.addEventListener('mouseup', stop, true)
  window.addEventListener('blur', stop)

  Promise.all([appWindow.outerPosition(), appWindow.scaleFactor()])
    .then(([position, scale]) => {
      const logical = position.toLogical(scale)
      origin = { x: logical.x, y: logical.y }
      move()
    })
    .catch(error => {
      console.error(error)
      stop()
    })
}

// As drag.js of Tauri, which handles `data-tauri-drag-region`
const CLICKABLE_TAGS = new Set([
  'A',
  'BUTTON',
  'INPUT',
  'SELECT',
  'TEXTAREA',
  'LABEL',
  'SUMMARY',
])
const INTERACTIVE_ROLES = new Set([
  'button',
  'link',
  'menuitem',
  'tab',
  'checkbox',
  'radio',
  'switch',
  'option',
])

function isClickable(element: HTMLElement) {
  const editable = element.getAttribute('contenteditable')
  const tabIndex = element.getAttribute('tabindex')
  return (
    CLICKABLE_TAGS.has(element.tagName) ||
    (editable !== null && editable !== 'false') ||
    (tabIndex !== null && tabIndex !== '-1') ||
    INTERACTIVE_ROLES.has(element.getAttribute('role') ?? '')
  )
}

function isDragRegion(path: EventTarget[]) {
  for (const element of path) {
    if (!(element instanceof HTMLElement)) continue
    const value = element.getAttribute('data-tauri-drag-region')
    if (isClickable(element) && value === null) return false
    if (value === null) continue
    if (value === 'false') return false
    if (value === 'deep') return true
    if (value === '' || value === 'true') return element === path[0]
  }
  return false
}

// Before drag.js, and only for a single press: Tauri still maximizes the window on a double click
if (isMac) {
  document.addEventListener(
    'mousedown',
    event => {
      if (
        event.button !== 0 ||
        event.detail !== 1 ||
        !isDragRegion(event.composedPath())
      ) {
        return
      }
      // As drag.js: no text cursor, and the press goes no further
      event.preventDefault()
      event.stopImmediatePropagation()
      dragWindow(event)
    },
    true
  )
}

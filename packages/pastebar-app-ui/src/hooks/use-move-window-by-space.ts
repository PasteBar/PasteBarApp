import { useEffect } from 'react'
import { uiStoreAtom } from '~/store'
import { useAtomValue } from 'jotai'

import { appWindow } from '~/lib/window'

/** So that a click stays a click */
const DISTANCE = 4

const RESIZE_HANDLE = '[data-split-view-resize-handle]'

/** What does something itself, with all that is in it. Items that can be dragged have `data-keeps-mouse`. */
const OCCUPIED = [
  '.history-item',
  '.simplebar-track',
  '.os-scrollbar',
  '[data-panel-resize-handle-id]',
  '.simplebar-large-view',
  '[data-keeps-mouse]',
  '[role="option"]',
  '[role="dialog"]',
  '[role="alertdialog"]',
  '[role="listbox"]',
  '[role="menu"]',
  'button, a, input, textarea, select, label, img, svg, iframe, [contenteditable="true"]',
].join(', ')

/** An empty place in or between the panels, without text and without something to click */
function isSpace(target: EventTarget | null) {
  if (!(target instanceof Element) || document.body.style.pointerEvents === 'none') {
    return false
  }
  // Its grip in the middle still resizes the panels
  if (target.matches(RESIZE_HANDLE)) return true

  return (
    window.location.pathname.startsWith('/history') &&
    !target.closest(OCCUPIED) &&
    // Moves the window anyway
    !target.matches('[data-tauri-drag-region]') &&
    ['auto', 'default'].includes(getComputedStyle(target).cursor) &&
    ![...target.childNodes].some(
      node => node.nodeType === Node.TEXT_NODE && node.textContent?.trim()
    )
  )
}

function moveWindow() {
  // The page does not see that the button is released
  window.dispatchEvent(new PointerEvent('pointercancel'))
  appWindow.startDragging().catch(console.error)
}

/** Without a title bar, the window can be moved by the empty places in it */
export function useMoveWindowBySpace(isEnabled: boolean) {
  const { isMacOSX } = useAtomValue(uiStoreAtom)

  useEffect(() => {
    if (!isEnabled) return

    let start: { x: number; y: number } | undefined

    const handleDown = (event: MouseEvent) => {
      start = undefined
      if (event.button !== 0 || !isSpace(event.target)) return
      // This click closes the popup for the selected text
      if (window.getSelection()?.isCollapsed === false) return
      // The panels would be resized too
      if ((event.target as Element).matches(RESIZE_HANDLE)) event.stopPropagation()
      // macOS only moves a window with the event of the press
      if (isMacOSX) moveWindow()
      else start = { x: event.clientX, y: event.clientY }
    }
    const handleMove = (event: MouseEvent) => {
      if (!start) return
      if (event.buttons !== 1) {
        start = undefined
      } else if (
        Math.hypot(event.clientX - start.x, event.clientY - start.y) >= DISTANCE
      ) {
        start = undefined
        moveWindow()
      }
    }
    const handleSelect = (event: Event) => {
      if (start) event.preventDefault()
    }

    window.addEventListener('mousedown', handleDown, true)
    window.addEventListener('mousemove', handleMove, true)
    document.addEventListener('selectstart', handleSelect)
    return () => {
      window.removeEventListener('mousedown', handleDown, true)
      window.removeEventListener('mousemove', handleMove, true)
      document.removeEventListener('selectstart', handleSelect)
    }
  }, [isEnabled, isMacOSX])
}

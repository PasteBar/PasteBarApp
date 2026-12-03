import { useEffect, useRef } from 'react'
import {
  currentNavigationContext,
  keyboardSelectedClipId,
  keyboardSelectedItemId,
  settingsStoreAtom,
  shouldKeyboardNavigationBeDisabled,
  showExpandViewBoardId,
  showLargeViewClipId,
  showLargeViewHistoryId,
} from '~/store'
import { useAtomValue } from 'jotai'

const OPEN_LAYERS = ['dialog', 'alertdialog', 'menu', 'listbox']
  .map(role => `[role="${role}"][data-state="open"]`)
  .join(', ')

function isTyping() {
  const element = document.activeElement
  if (element instanceof HTMLInputElement && element.type === 'search') {
    // Escape empties it first
    return element.value !== ''
  }
  return (
    element instanceof HTMLElement &&
    (element.isContentEditable || element.matches('input, textarea, select'))
  )
}

/** Something that Escape closes or ends, or that must not be lost */
function isSomethingOpen() {
  return (
    isTyping() ||
    // Clips, boards and menu items that are edited, questions, the lock screen and tours
    shouldKeyboardNavigationBeDisabled.value ||
    Boolean(
      showLargeViewHistoryId.value ||
        showLargeViewClipId.value ||
        showExpandViewBoardId.value ||
        currentNavigationContext.value ||
        keyboardSelectedItemId.value ||
        keyboardSelectedClipId.value
    ) ||
    !(window.getSelection()?.isCollapsed ?? true) ||
    document.querySelector(OPEN_LAYERS) !== null
  )
}

/** Escape hides the window when there is nothing else to close. */
export function useEscapeHidesWindow(hide: () => void) {
  const { isEscapeHidesWindow } = useAtomValue(settingsStoreAtom)
  const hideRef = useRef(hide)
  hideRef.current = hide

  useEffect(() => {
    if (!isEscapeHidesWindow) return

    let canHide = false
    let isMouseDown = false
    const handleMouse = (event: PointerEvent) => {
      isMouseDown = event.type === 'pointerdown'
    }

    // Before the page closes what is open
    const handleFirst = (event: KeyboardEvent) => {
      canHide =
        event.key === 'Escape' &&
        !(event.ctrlKey || event.altKey || event.metaKey || event.shiftKey) &&
        !event.repeat &&
        !event.isComposing &&
        // Escape also ends dragging
        !isMouseDown &&
        !isSomethingOpen()
    }
    const handleLast = (event: KeyboardEvent) => {
      if (canHide && !event.defaultPrevented) hideRef.current()
      canHide = false
    }

    const mouseEvents = ['pointerdown', 'pointerup', 'pointercancel'] as const
    mouseEvents.forEach(name => window.addEventListener(name, handleMouse, true))
    window.addEventListener('keydown', handleFirst, true)
    window.addEventListener('keydown', handleLast)
    return () => {
      mouseEvents.forEach(name => window.removeEventListener(name, handleMouse, true))
      window.removeEventListener('keydown', handleFirst, true)
      window.removeEventListener('keydown', handleLast)
    }
  }, [isEscapeHidesWindow])
}

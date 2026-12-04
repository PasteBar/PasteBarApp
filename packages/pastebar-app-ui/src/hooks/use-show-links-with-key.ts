import { useEffect } from 'react'

const EVENTS = ['keydown', 'keyup', 'pointermove'] as const

/** While Ctrl or Command is held, which open links in `.plain-links`, they look like links */
export function useShowLinksWithKey(isEnabled: boolean) {
  useEffect(() => {
    if (!isEnabled) return

    const show = (isShown: boolean) =>
      document.documentElement.toggleAttribute('data-shows-links', isShown)
    // Also when the mouse moves: the key can be pressed or released in another window
    const update = (event: KeyboardEvent | PointerEvent) =>
      show(event.ctrlKey || event.metaKey)
    const hide = () => show(false)

    EVENTS.forEach(name => window.addEventListener(name, update, true))
    window.addEventListener('blur', hide)
    return () => {
      EVENTS.forEach(name => window.removeEventListener(name, update, true))
      window.removeEventListener('blur', hide)
      hide()
    }
  }, [isEnabled])
}

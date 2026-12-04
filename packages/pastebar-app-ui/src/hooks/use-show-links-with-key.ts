import { useEffect } from 'react'
import { uiStoreAtom } from '~/store'
import { useAtomValue } from 'jotai'

const EVENTS = ['keydown', 'keyup', 'pointermove'] as const

/** While Ctrl is held, or Command on a Mac, links in `.plain-links` look like links */
export function useShowLinksWithKey(isEnabled: boolean) {
  const { isMacOSX } = useAtomValue(uiStoreAtom)

  useEffect(() => {
    if (!isEnabled) return

    const show = (isShown: boolean) =>
      document.documentElement.toggleAttribute('data-shows-links', isShown)
    // Also when the mouse moves: the key can be pressed or released in another window
    const update = (event: KeyboardEvent | PointerEvent) =>
      show(isMacOSX ? event.metaKey : event.ctrlKey)
    const hide = () => show(false)

    EVENTS.forEach(name => window.addEventListener(name, update, true))
    window.addEventListener('blur', hide)
    return () => {
      EVENTS.forEach(name => window.removeEventListener(name, update, true))
      window.removeEventListener('blur', hide)
      hide()
    }
  }, [isEnabled, isMacOSX])
}

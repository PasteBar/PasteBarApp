import { useEffect, useRef } from 'react'

/**
 * The keys of the screens with a demo, as in the steps of a tour: the arrows when they are released, and Escape.
 * Only presses that reach the page count. The recorder of a hotkey takes its keys before, and their release, which
 * comes here when the hotkey is saved, is not for the screens. Each new press starts over in the capture, before the
 * recorder, which is added later.
 */
export function useIntroKeys(
  isActive: boolean,
  /** The screen shown: a key that was pressed on another one is not for it */
  screen: unknown,
  handlers: { onNext: () => void; onPrevious?: () => void; onEscape?: () => void }
) {
  const handlersRef = useRef(handlers)
  handlersRef.current = handlers

  useEffect(() => {
    if (!isActive) return
    const pressed = new Set<string>()
    const forget = (event: KeyboardEvent) => {
      if (!event.repeat) pressed.delete(event.key)
    }
    const remember = (event: KeyboardEvent) => {
      if (event.repeat) return
      // The dialog of the screens prevents Escape itself. The recorder of a hotkey stops it before.
      if (event.key === 'Escape') handlersRef.current.onEscape?.()
      if (!event.defaultPrevented) pressed.add(event.key)
    }
    const move = (event: KeyboardEvent) => {
      if (!pressed.delete(event.key) || event.defaultPrevented) return
      if (event.key === 'ArrowRight') handlersRef.current.onNext()
      if (event.key === 'ArrowLeft') handlersRef.current.onPrevious?.()
    }
    window.addEventListener('keydown', forget, true)
    window.addEventListener('keydown', remember)
    window.addEventListener('keyup', move)
    return () => {
      window.removeEventListener('keydown', forget, true)
      window.removeEventListener('keydown', remember)
      window.removeEventListener('keyup', move)
    }
  }, [isActive, screen])
}

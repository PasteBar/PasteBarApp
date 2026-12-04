import { RefObject, useEffect, useState } from 'react'

const SHOW_DELAY = 150
const HIDE_DELAY = 600

/** At the edge that shows the bar, on the place of the bar, or somewhere else */
export type Place = 'edge' | 'bar' | 'outside'

/**
 * Shows a hidden bar when the mouse stays at an edge, and hides it when the mouse leaves it. It stays
 * while a menu of it is open or somebody types in it.
 */
export function useBarOnHover({
  isEnabled,
  isShownFirst = false,
  barRef,
  getPlace,
}: {
  isEnabled: boolean
  isShownFirst?: boolean
  barRef: RefObject<HTMLElement | null>
  /** Must not change */
  getPlace: (event: PointerEvent) => Place
}) {
  const [isShown, setIsShown] = useState(isShownFirst)

  useEffect(() => {
    if (!isEnabled) {
      setIsShown(false)
      return
    }

    let showTimer: ReturnType<typeof setTimeout> | undefined
    let hideTimer: ReturnType<typeof setTimeout> | undefined
    const stopShowing = () => {
      clearTimeout(showTimer)
      showTimer = undefined
    }
    const isInUse = () =>
      Boolean(
        barRef.current?.querySelector('[data-state="open"], [aria-expanded="true"]') ||
          barRef.current?.querySelector('input:focus')
      )
    const hide = () => {
      if (!isInUse()) setIsShown(false)
    }

    const handleMove = (event: PointerEvent) => {
      clearTimeout(hideTimer)
      const place = getPlace(event)
      if (place === 'outside') {
        stopShowing()
        hide()
      } else if (place === 'bar' || event.buttons) {
        // Also while something is dragged to the edge
        stopShowing()
      } else if (document.body.style.pointerEvents !== 'none') {
        // Not over a question or the lock screen, where it cannot be clicked
        showTimer ??= setTimeout(() => setIsShown(true), SHOW_DELAY)
      }
    }
    const handleLeave = () => {
      stopShowing()
      clearTimeout(hideTimer)
      hideTimer = setTimeout(hide, HIDE_DELAY)
    }

    window.addEventListener('pointermove', handleMove)
    document.documentElement.addEventListener('pointerleave', handleLeave)
    return () => {
      stopShowing()
      clearTimeout(hideTimer)
      window.removeEventListener('pointermove', handleMove)
      document.documentElement.removeEventListener('pointerleave', handleLeave)
    }
  }, [isEnabled])

  return [isShown, setIsShown] as const
}

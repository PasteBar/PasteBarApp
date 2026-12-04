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
    let place: Place | undefined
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
    const show = () => {
      // Not over a question or the lock screen, where it cannot be clicked
      if (document.body.style.pointerEvents !== 'none') {
        showTimer ??= setTimeout(() => setIsShown(true), SHOW_DELAY)
      }
    }

    const handleMove = (event: PointerEvent) => {
      clearTimeout(hideTimer)
      place = getPlace(event)
      if (place === 'outside') {
        stopShowing()
        hide()
      } else if (place === 'bar' || event.buttons) {
        // Also while something is dragged to the edge
        stopShowing()
      } else {
        show()
      }
    }
    // A finger only taps
    const handleDown = (event: PointerEvent) => {
      if (event.pointerType !== 'touch') return
      place = getPlace(event)
      stopShowing()
      if (place === 'edge') show()
      else if (place === 'outside') hide()
    }
    const handleLeave = (event: PointerEvent) => {
      if (event.pointerType === 'touch') return
      place = 'outside'
      stopShowing()
      clearTimeout(hideTimer)
      hideTimer = setTimeout(hide, HIDE_DELAY)
    }

    // A menu of it is closed, and the mouse does not move
    const menus = new MutationObserver(() => {
      if (place === 'outside') hide()
    })
    if (barRef.current) {
      menus.observe(barRef.current, { attributeFilter: ['aria-expanded'], subtree: true })
    }

    window.addEventListener('pointermove', handleMove)
    window.addEventListener('pointerdown', handleDown)
    document.documentElement.addEventListener('pointerleave', handleLeave)
    return () => {
      stopShowing()
      clearTimeout(hideTimer)
      menus.disconnect()
      window.removeEventListener('pointermove', handleMove)
      window.removeEventListener('pointerdown', handleDown)
      document.documentElement.removeEventListener('pointerleave', handleLeave)
    }
  }, [isEnabled])

  return [isShown, setIsShown] as const
}

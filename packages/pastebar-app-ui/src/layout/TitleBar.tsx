import { ReactNode, useEffect, useRef, useState } from 'react'
import { openOnBoardingTourName, settingsStoreAtom } from '~/store'
import { useAtomValue } from 'jotai'

import { useMoveWindowBySpace } from '~/hooks/use-move-window-by-space'

/** The first pixels of the window only resize it on Windows, and do not reach the page. */
const EDGE_HEIGHT = 16
const BAR_HEIGHT = 41
const SHOW_DELAY = 150
const HIDE_DELAY = 600

/**
 * Keeps the bar at the top, or hides it until the mouse stays at the top edge. It is never
 * unmounted, because the shortcuts and messages of the app are in it.
 */
export function TitleBar({ children }: { children: ReactNode }) {
  const { isTitleBarHidden } = useAtomValue(settingsStoreAtom)
  const [isShown, setIsShown] = useState(false)
  const barRef = useRef<HTMLDivElement>(null)
  useMoveWindowBySpace(isTitleBarHidden)

  useEffect(() => {
    document.documentElement.classList.toggle('title-bar-hidden', isTitleBarHidden)
    if (!isTitleBarHidden) return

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
      if (event.clientY > BAR_HEIGHT) {
        stopShowing()
        hide()
      } else if (event.clientY > EDGE_HEIGHT || event.buttons) {
        // Also while something is dragged to the top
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
      setIsShown(false)
      window.removeEventListener('pointermove', handleMove)
      document.documentElement.removeEventListener('pointerleave', handleLeave)
    }
  }, [isTitleBarHidden])

  const isVisible = isShown || Boolean(openOnBoardingTourName.value)

  return (
    <div
      ref={barRef}
      data-keeps-mouse
      // The global search is opened with a key
      onFocus={() => isTitleBarHidden && setIsShown(true)}
      className={
        isTitleBarHidden
          ? `absolute left-0 w-full h-[41px] z-[60] transition-opacity duration-150 ${
              isVisible ? 'top-0 opacity-100 shadow-md' : 'top-[-50px] opacity-0'
            }`
          : 'contents'
      }
    >
      {children}
    </div>
  )
}

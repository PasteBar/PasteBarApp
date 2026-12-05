import { ReactNode, useEffect, useRef } from 'react'
import { openOnBoardingTourName, settingsStoreAtom } from '~/store'
import { useAtomValue } from 'jotai'

import { Place, useBarOnHover } from '~/hooks/use-bar-on-hover'
import { useMoveWindowBySpace } from '~/hooks/use-move-window-by-space'

/** The first pixels of the window only resize it on Windows, and do not reach the page. */
const EDGE_HEIGHT = 16
const BAR_HEIGHT = 41

const getPlace = ({ clientY }: PointerEvent): Place =>
  clientY > BAR_HEIGHT ? 'outside' : clientY > EDGE_HEIGHT ? 'bar' : 'edge'

/**
 * Keeps the bar at the top, or hides it until the mouse stays at the top edge. It is never
 * unmounted, because the shortcuts and messages of the app are in it.
 */
export function TitleBar({ children }: { children: ReactNode }) {
  const { isTitleBarHidden: isHiddenSetting } = useAtomValue(settingsStoreAtom)
  // In its place during a tour, so that it does not cover what a step shows
  const isTitleBarHidden = isHiddenSetting && !openOnBoardingTourName.value
  const barRef = useRef<HTMLDivElement>(null)
  const [isShown, setIsShown] = useBarOnHover({
    isEnabled: isTitleBarHidden,
    barRef,
    getPlace,
  })
  useMoveWindowBySpace(isTitleBarHidden)

  useEffect(() => {
    document.documentElement.classList.toggle('title-bar-hidden', isTitleBarHidden)
  }, [isTitleBarHidden])

  const isVisible = isShown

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

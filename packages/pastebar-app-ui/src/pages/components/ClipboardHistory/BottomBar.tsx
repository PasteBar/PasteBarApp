import { ReactNode, useCallback, useRef } from 'react'
import { settingsStoreAtom } from '~/store'
import { useAtomValue } from 'jotai'

import { Place, useBarOnHover } from '~/hooks/use-bar-on-hover'

/** Above the end of the panel. The last pixels of the window only resize it on Windows. */
const BAR_HEIGHT = 48
const EDGE_HEIGHT = 10

/**
 * The bar below the history. When it is hidden, it comes over the end of the list while the mouse is at
 * the bottom of the panel. It is never unmounted, because some shortcuts are in it.
 */
export function BottomBar({
  isBelowList,
  isFullHeight,
  isShownFirst,
  children,
}: {
  /** Not hidden, or needed for something, such as the trash while an item is dragged */
  isBelowList: boolean
  /** The panel fills the window. If not, it has round corners. */
  isFullHeight: boolean
  /** The mouse is on it when the page opens */
  isShownFirst: boolean
  children: ReactNode
}) {
  const { isBottomBarHidden } = useAtomValue(settingsStoreAtom)
  const barRef = useRef<HTMLDivElement>(null)

  const getPlace = useCallback(({ clientX, clientY }: PointerEvent): Place => {
    const panel = barRef.current?.parentElement?.getBoundingClientRect()
    if (!panel || clientX < panel.left - 12 || clientX > panel.right + 12) {
      return 'outside'
    }
    const aboveEnd = panel.bottom - clientY
    return aboveEnd > BAR_HEIGHT ? 'outside' : aboveEnd > EDGE_HEIGHT ? 'bar' : 'edge'
  }, [])

  const [isShown] = useBarOnHover({
    isEnabled: isBottomBarHidden,
    isShownFirst,
    barRef,
    getPlace,
  })

  return (
    <div
      ref={barRef}
      className={
        isBelowList
          ? 'contents'
          : `absolute -left-3 -right-3 z-20 bg-slate-200 dark:bg-slate-800 border-t border-slate-300 dark:border-slate-700 shadow-[0_-4px_8px_-4px_rgb(0_0_0/0.15)] transition-all duration-150 ${
              isFullHeight ? '-bottom-3.5 pb-3.5' : '-bottom-[9px] pb-[9px] rounded-b-xl'
            } ${isShown ? '' : 'translate-y-full opacity-0 invisible'}`
      }
    >
      {children}
    </div>
  )
}

import { ReactNode, useCallback, useEffect, useRef, useState } from 'react'
import { settingsStoreAtom } from '~/store'
import { useAtomValue } from 'jotai'

import { Place, useBarOnHover } from '~/hooks/use-bar-on-hover'

/** The space above the list */
const EDGE_HEIGHT = 16
/** Longer than a double click */
const MOVE_DELAY = 600

/**
 * Whether the search is above the list. It stays there for a moment after it was used, because the list
 * moves up when it goes, and a click that ends the search must still hit its item.
 */
export function useIsSearchAboveList(isNeeded: boolean) {
  const [isKept, setIsKept] = useState(isNeeded)

  useEffect(() => {
    if (isNeeded) {
      setIsKept(true)
      return
    }
    let timer: ReturnType<typeof setTimeout>
    const leaveLater = () => {
      timer = setTimeout(() => {
        // Not while an item is pressed or dragged
        if (document.documentElement.matches(':active')) leaveLater()
        else setIsKept(false)
      }, MOVE_DELAY)
    }
    leaveLater()
    return () => clearTimeout(timer)
  }, [isNeeded])

  return isNeeded || isKept
}

/**
 * The search above the history. When it is hidden, it comes over the start of the list while the mouse
 * is at the top of the panel.
 */
export function HistorySearchBar({
  isAboveList,
  isFullHeight,
  isPinZone,
  children,
}: {
  isAboveList: boolean
  /** The panel fills the window. If not, it has round corners. */
  isFullHeight: boolean
  /** An item is dragged, and can be dropped here to pin it */
  isPinZone: boolean
  children: ReactNode
}) {
  const { isHistorySearchHidden, isTitleBarHidden } = useAtomValue(settingsStoreAtom)
  const barRef = useRef<HTMLDivElement>(null)

  const getPlace = useCallback(({ clientX, clientY }: PointerEvent): Place => {
    const bar = barRef.current
    const panel = bar?.parentElement?.getBoundingClientRect()
    if (!bar || !panel || clientX < panel.left - 12 || clientX > panel.right + 12) {
      return 'outside'
    }
    const belowTop = clientY - panel.top + EDGE_HEIGHT
    // It has no height of its own above the list
    const height = bar.offsetHeight || 68
    if (belowTop < 0 || belowTop > height) return 'outside'
    return belowTop > EDGE_HEIGHT ? 'bar' : 'edge'
  }, [])

  const [isShown, setIsShown] = useBarOnHover({
    isEnabled: isHistorySearchHidden,
    barRef,
    getPlace,
  })

  return (
    <div
      ref={barRef}
      onBlur={event => {
        if (
          event.target instanceof HTMLInputElement &&
          !barRef.current?.querySelector(':hover')
        ) {
          setIsShown(false)
        }
      }}
      className={
        isAboveList
          ? 'contents'
          : `absolute -left-3 -right-3 -top-4 px-3 z-20 bg-slate-200 dark:bg-slate-800 border-b border-slate-300 dark:border-slate-700 shadow-[0_4px_8px_-4px_rgb(0_0_0/0.15)] ${
              // The title bar comes at the same time, but not while something is dragged
              isTitleBarHidden && !isPinZone ? 'pt-[49px]' : 'pt-4'
            } ${isFullHeight ? '' : 'rounded-t-xl'} ${
              // The place to drop an item is measured at once
              isPinZone ? '' : 'transition-all duration-150'
            } ${isShown || isPinZone ? '' : '-translate-y-full opacity-0 invisible'}`
      }
    >
      {children}
    </div>
  )
}

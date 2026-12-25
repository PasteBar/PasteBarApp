import { useCallback, useEffect, useLayoutEffect, useRef, type RefObject } from 'react'
import { flushSync } from 'react-dom'
import type { VariableSizeList } from 'react-window'

import { estimateHistoryRowHeight } from '~/lib/history-row-height'

import type { ClipboardHistoryItem } from '~/types/history'

/** rowTop: where the list shows the row now */
export type SetRowHeight = (index: number, height: number, rowTop: number) => void

/** Heights kept for items that are no longer in the list, before they are removed */
const MAX_HEIGHTS_OUTSIDE_LIST = 500

interface RowHeightsOptions {
  clipboardHistory: ClipboardHistoryItem[]
  historyPreviewLineLimit?: number | null
  isHistoryTimeHidden: boolean
  /** Given when the visible rows have to stay where they are when items are added above them. Another key is another
   * list, such as the results of a search. */
  keepPlaceKey?: string
}

/** The heights of the rows in a list of the history, which keep the visible rows in place when others change */
export function useHistoryRowHeights(options: RowHeightsOptions) {
  const optionsRef = useRef(options)
  optionsRef.current = options
  const { clipboardHistory, keepPlaceKey, historyPreviewLineLimit, isHistoryTimeHidden } =
    options

  // By the id of the item: a new item at the top moves all indexes
  const heights = useRef(new Map<string, number>())
  // The refs in the pages are new functions on each render, so React clears them while the rows are measured.
  // These keep the list and its scroller.
  const mountedList = useRef<VariableSizeList | null>(null)
  const mountedScroller = useRef<HTMLElement | null>(null)
  /** The list whose rows were placed last, until the effect below has seen the new one */
  const previousList = useRef({ items: clipboardHistory, keepPlaceKey })
  /** The heights in that list, of the rows that were measured again since the list changed */
  const previousHeights = useRef(new Map<string, number>())
  /** How far the list still has to scroll, because rows above the visible ones changed their height */
  const pendingScrollShift = useRef(0)

  const keepMountedList = useCallback((list: VariableSizeList | null) => {
    if (list && list !== mountedList.current) {
      mountedList.current = list
      // Its first rows were measured before it was here
      list.resetAfterIndex(0)
    }
  }, [])

  // The list keeps the heights it got for its rows. Those of rows that were not measured yet are estimated from the
  // width and the settings below: when they change, it gets the new estimates, so that a row measured later is
  // compared with the height the list gave it.
  const widthObserver = useRef<ResizeObserver | null>(null)

  const keepMountedScroller = useCallback((element: HTMLElement | null) => {
    if (!element || element === mountedScroller.current) {
      return
    }
    mountedScroller.current = element
    widthObserver.current?.disconnect()
    if (typeof ResizeObserver === 'undefined') {
      return
    }
    let width = element.clientWidth
    widthObserver.current = new ResizeObserver(() => {
      if (element.clientWidth !== width) {
        width = element.clientWidth
        mountedList.current?.resetAfterIndex(0)
      }
    })
    widthObserver.current.observe(element)
  }, [])

  useEffect(() => () => widthObserver.current?.disconnect(), [])

  useEffect(() => {
    mountedList.current?.resetAfterIndex(0)
  }, [historyPreviewLineLimit, isHistoryTimeHidden])

  const getItemHeight = useCallback((item: ClipboardHistoryItem): number => {
    const { historyPreviewLineLimit, isHistoryTimeHidden } = optionsRef.current
    return (
      heights.current.get(String(item.historyId)) ??
      estimateHistoryRowHeight(item, {
        listWidth: mountedScroller.current?.clientWidth || 340,
        previewLineLimit: historyPreviewLineLimit,
        isTimeShown: Boolean(item.showTimeAgo) && !isHistoryTimeHidden,
      })
    )
  }, [])

  const getRowHeight = useCallback((index: number): number => {
    const item = optionsRef.current.clipboardHistory[index]
    return item ? getItemHeight(item) : 60
  }, [])

  const shiftScroll = useCallback((shift: number) => {
    pendingScrollShift.current += shift
    // The rows for the new position are rendered together with the new heights, before anything is painted
    mountedList.current?.setState(
      (state: { scrollOffset: number }) => ({
        scrollOffset: Math.max(0, state.scrollOffset + shift),
      }),
      () => {
        // After scrollToItem the list still writes its own scrollOffset to the scroller, the shift included
        const isWrittenByList = (
          mountedList.current as unknown as {
            state?: { scrollUpdateWasRequested?: boolean }
          } | null
        )?.state?.scrollUpdateWasRequested
        if (mountedScroller.current && !isWrittenByList) {
          mountedScroller.current.scrollTop += pendingScrollShift.current
        }
        pendingScrollShift.current = 0
      }
    )
  }, [])

  // Browsers do not keep the scroll position for rows with "top", so when a row above the visible ones gets another
  // height, the list scrolls by the difference and the visible rows stay.
  const setRowHeight = useCallback<SetRowHeight>((index, size, rowTop) => {
    const item = optionsRef.current.clipboardHistory[index]
    if (!item) {
      return
    }
    const id = String(item.historyId)
    const isFirstTime = !heights.current.has(id)
    const oldSize = getRowHeight(index)
    heights.current.set(id, size)

    // The rows are measured before the effect below: it compares the whole lists
    const { keepPlaceKey, clipboardHistory } = optionsRef.current
    if (
      keepPlaceKey !== undefined &&
      previousList.current.items !== clipboardHistory &&
      previousList.current.keepPlaceKey === keepPlaceKey
    ) {
      if (!previousHeights.current.has(id)) {
        previousHeights.current.set(id, oldSize)
      }
      return
    }

    const list = mountedList.current
    const scroller = mountedScroller.current
    if (oldSize === size || !list || !scroller) {
      return
    }
    // Also for a row at the edge, but not when somebody opens or closes it: its top stays then
    const isAbove =
      rowTop + oldSize <= scroller.scrollTop ||
      (isFirstTime && rowTop < scroller.scrollTop)

    list.resetAfterIndex(index)
    if (isAbove) {
      shiftScroll(size - oldSize)
    }
  }, [])

  // The list keeps the places of the rows by index, and these are other items now
  useLayoutEffect(() => {
    const previous = previousList.current
    const oldHeights = previousHeights.current
    previousList.current = { items: clipboardHistory, keepPlaceKey }
    previousHeights.current = new Map()
    mountedList.current?.resetAfterIndex(0)

    keepPlace(previous, oldHeights)

    // The heights would otherwise grow with every copy while the window is open. Not at each change: an item that is
    // copied again can be missing from the list for a moment, and its height is needed to keep the place.
    if (heights.current.size > clipboardHistory.length + MAX_HEIGHTS_OUTSIDE_LIST) {
      const ids = new Set(clipboardHistory.map(item => String(item.historyId)))
      for (const id of heights.current.keys()) {
        if (!ids.has(id)) {
          heights.current.delete(id)
        }
      }
    }
  }, [clipboardHistory])

  /** The first visible item that is still in the list stays where it was */
  function keepPlace(
    previous: { items: ClipboardHistoryItem[]; keepPlaceKey?: string },
    oldHeights: Map<string, number>
  ) {
    const scrollTop = mountedScroller.current?.scrollTop ?? 0
    if (
      keepPlaceKey === undefined ||
      previous.keepPlaceKey !== keepPlaceKey ||
      previous.items === clipboardHistory ||
      scrollTop <= 0
    ) {
      return
    }

    const newPlaces = new Map<string, { index: number; top: number }>()
    let newTop = 0
    clipboardHistory.forEach((item, index) => {
      newPlaces.set(String(item.historyId), { index, top: newTop })
      newTop += getItemHeight(item)
    })
    // The first visible item that is still there keeps its place. Not one that was copied again and went to the top:
    // the item below it is another one then.
    let oldTop = 0
    let candidate: { index: number; shift: number } | null = null
    for (const item of previous.items) {
      const height = oldHeights.get(String(item.historyId)) ?? getItemHeight(item)
      const place = newPlaces.get(String(item.historyId))
      if (place && candidate && place.index === candidate.index + 1) {
        break
      }
      if (place && oldTop + height > scrollTop) {
        candidate = { index: place.index, shift: place.top - oldTop }
      }
      oldTop += height
    }
    if (candidate?.shift) {
      shiftScroll(candidate.shift)
    }
  }

  return { getRowHeight, setRowHeight, keepMountedList, keepMountedScroller }
}

interface MeasureRowOptions {
  rowRef: RefObject<HTMLDivElement | null>
  /** Only in a list: pinned items have none */
  index?: number
  rowTop?: number | string
  clipboard?: ClipboardHistoryItem
  setRowHeight: SetRowHeight
  /** What can change the height of the row */
  dependencies: unknown[]
}

/** Tells the list how high the row is */
export function useMeasureHistoryRow({
  rowRef,
  index,
  rowTop = 0,
  clipboard,
  setRowHeight,
  dependencies,
}: MeasureRowOptions) {
  const measureRow = () => {
    const element = rowRef.current
    if (!element?.clientHeight || index === undefined) {
      return
    }
    // The size of these images is not known before they are loaded: the row keeps the height it had
    const image =
      clipboard?.isImageData || (clipboard?.isLink && clipboard?.isImage)
        ? element.querySelector('img')
        : null
    if (image && !image.complete) {
      return
    }
    setRowHeight(index, element.clientHeight + 4, Number(rowTop))
  }
  const measureRowRef = useRef(measureRow)
  measureRowRef.current = measureRow

  // Before the row is painted, so that the rows below it are never shown at a wrong place.
  // The heights are used by index, and a row stays mounted when it moves: measure it at its new place.
  useLayoutEffect(() => {
    measureRowRef.current()
  }, [index, ...dependencies])

  // A mounted row can also change its height in place, such as an image that is loaded, a video when the history gets
  // wider, or when its time is shown or hidden: measure it again then
  useEffect(() => {
    const element = rowRef.current
    if (!element || index === undefined || typeof ResizeObserver === 'undefined') {
      return
    }
    let height = element.clientHeight
    const observer = new ResizeObserver(() => {
      if (element.clientHeight !== height) {
        height = element.clientHeight
        // Still in this frame
        flushSync(() => measureRowRef.current())
      }
    })
    observer.observe(element)
    return () => observer.disconnect()
  }, [index])
}

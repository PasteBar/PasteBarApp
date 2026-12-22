import { UniqueIdentifier } from '@dnd-kit/core/dist/types'
import { invoke } from '@tauri-apps/api/core'
import { timeAgoCache, timeAgoInstance } from '~/locales/locales'
import { atomWithStore } from 'jotai-zustand'
import { createStore } from 'zustand/vanilla'

import { hasEmoji, maskValue } from '~/lib/utils'

import { invokeFetcher } from '~/hooks/queries/use-invoke'

import { ClipboardHistoryItem, LinkMetadata } from '~/types/history'

import { CLIPBOARD_HISTORY_SCROLL_PAGE_SIZE } from './constants'
import { settingsStore } from './settingsStore'

export interface ClipboardHistoryStoreState {
  scrollToTopHistoryList: (force?: boolean) => void
  clipboardHistoryIdsURLErrors: UniqueIdentifier[]
  addToClipboardHistoryIdsURLErrors: (historyId: UniqueIdentifier) => void
  addToGenerateLinkMetaDataInProgress: (historyId: UniqueIdentifier) => void
  removeToGenerateLinkMetaDataInProgress: (historyId: UniqueIdentifier) => void
  clipboardHistoryGenerateLinkMetaDataInProgress: UniqueIdentifier[]
  historyListSimpleBar: React.RefObject<HTMLElement | null> | null
  clipboardHistory: ClipboardHistoryItem[]
  newClipboardHistory: ClipboardHistoryItem[]
  foundClipboardHistory: ClipboardHistoryItem[]
  /** The search results that foundClipboardHistory shows, as the search gave them: masked since, they are
   * another list, and they are still these results */
  foundClipboardHistorySource: ClipboardHistoryItem[] | null
  newClipboardHistoryCount: number
  setHistoryListSimpleBar: (historyListSimpleBar: React.RefObject<HTMLElement | null>) => void
  generateLinkMetaData: (
    historyId: UniqueIdentifier,
    url: string,
    isPreviewOnly?: boolean
  ) => Promise<LinkMetadata | void>
  removeLinkMetaData: (historyId: UniqueIdentifier) => Promise<void>
  updateClipboardHistory: (isScrollToTop?: boolean) => void
  /** Keeps everything else that is shown, also what is not in the query cache. */
  removeFromShownClipboardHistory: (historyIds: UniqueIdentifier[]) => void
  /** Adds the items after the last shown one, whatever was copied since. */
  loadOlderClipboardHistory: () => Promise<void>
  /** Made Secret: masked at once in every list shown, also the older rows and the held back ones */
  maskShownClipboardHistory: (historyId: UniqueIdentifier) => void
  /** Not Secret any more: its text again in every list shown */
  unmaskShownClipboardHistory: (historyId: UniqueIdentifier, shown: ShownText) => void
  setClipboardHistory: (
    history: ClipboardHistoryItem[],
    force?: boolean,
    isFound?: boolean,
    isPinned?: boolean
  ) => void
}

/** The text of a history item as the lists show it (`get_shown_clipboard_history_by_id`) */
export type ShownText = Pick<
  ClipboardHistoryItem,
  | 'value'
  | 'valuePreview'
  | 'valueMorePreviewLines'
  | 'valueMorePreviewChars'
  | 'hasMaskedWords'
  | 'isMasked'
>

/**
 * Items made Secret while this window is open. A search or a page read before that can come later: its text
 * of them is masked too.
 */
const maskedHistoryIds = new Set<UniqueIdentifier>()

/**
 * Not Secret any more: lists fetched from now on are shown as they come. Its rows already shown are unmasked
 * by unmaskShownClipboardHistory, with its text read again.
 */
export function forgetLaterMask(historyId: UniqueIdentifier) {
  maskedHistoryIds.delete(historyId)
}

/** The list with this item masked, as maskShownClipboardHistory masks it. The same list without it */
export function withMaskedItem<T extends ClipboardHistoryItem>(
  list: T[] | undefined,
  historyId: UniqueIdentifier
): T[] | undefined {
  if (!list?.some(item => item.historyId === historyId && !item.isMasked)) return list
  return list.map(item =>
    item.historyId !== historyId || item.isMasked
      ? item
      : {
          ...item,
          isMasked: true,
          value: maskValue(item.value),
          valuePreview: maskValue(item.valuePreview),
        }
  )
}

/**
 * The items made Secret meanwhile masked, as maskShownClipboardHistory does. The same list when none is: the
 * pages know a result by its list.
 */
export function withLaterMasks(list: ClipboardHistoryItem[]) {
  if (
    maskedHistoryIds.size === 0 ||
    !list.some(item => !item.isMasked && maskedHistoryIds.has(item.historyId))
  ) {
    return list
  }
  return list.map(item =>
    item.isMasked || !maskedHistoryIds.has(item.historyId)
      ? item
      : {
          ...item,
          isMasked: true,
          value: maskValue(item.value),
          valuePreview: maskValue(item.valuePreview),
        }
  )
}

/** Adds the links and times that the list shows. */
function addDisplayFields(clipboardHistory: ClipboardHistoryItem[]) {
  let previousTimeAgo: string | null = null
  const now = Date.now()

  clipboardHistory.forEach((clipboard, i) => {
    if (clipboard.links) {
      try {
        clipboard.arrLinks = JSON.parse(clipboard.links as string)
      } catch (e) {
        clipboard.arrLinks = []
      }
    }

    if (clipboard.hasEmoji) {
      clipboard.hasEmoji = hasEmoji(clipboard.value as string)
    }

    const updatedAt = clipboard.updatedAt

    let cacheEntry = timeAgoCache.get(updatedAt)

    if (!cacheEntry || now - cacheEntry.timestamp > 60 * 1000 || i === 0) {
      const clipboardItemTimeAgo = timeAgoInstance().format(updatedAt, {
        round: 'floor',
      })
      const clipboardItemTimeAgoShort = timeAgoInstance().format(
        updatedAt,
        'twitter-first-minute',
        { round: 'floor' }
      )

      cacheEntry = {
        timestamp: now,
        timeAgo: clipboardItemTimeAgo,
        timeAgoShort: clipboardItemTimeAgoShort,
      }

      timeAgoCache.set(updatedAt, cacheEntry)
    }

    clipboard.timeAgo = cacheEntry.timeAgo
    clipboard.timeAgoShort = cacheEntry.timeAgoShort
    clipboard.showTimeAgo = i === 0 || cacheEntry.timeAgo !== previousTimeAgo

    previousTimeAgo = cacheEntry.timeAgo
  })
}

export const clipboardHistoryStore = createStore<ClipboardHistoryStoreState>()(
  (set, get) => ({
    clipboardHistory: [],
    clipboardHistoryIdsURLErrors: [],
    newClipboardHistory: [],
    foundClipboardHistory: [],
    foundClipboardHistorySource: null,
    clipboardHistoryGenerateLinkMetaDataInProgress: [],
    newClipboardHistoryCount: 0,
    historyListSimpleBar: null,
    addToGenerateLinkMetaDataInProgress: (historyId: UniqueIdentifier) => {
      set(() => ({
        clipboardHistoryGenerateLinkMetaDataInProgress: [
          ...get().clipboardHistoryGenerateLinkMetaDataInProgress,
          historyId,
        ],
      }))
    },
    removeToGenerateLinkMetaDataInProgress: (historyId: UniqueIdentifier) => {
      set(() => ({
        clipboardHistoryGenerateLinkMetaDataInProgress:
          get().clipboardHistoryGenerateLinkMetaDataInProgress.filter(
            id => id !== historyId
          ),
      }))
    },
    addToClipboardHistoryIdsURLErrors: (historyId: UniqueIdentifier) => {
      set(() => ({
        clipboardHistoryIdsURLErrors: [...get().clipboardHistoryIdsURLErrors, historyId],
      }))
    },
    scrollToTopHistoryList(force = false) {
      const { historyListSimpleBar } = get()
      if (
        historyListSimpleBar?.current &&
        (settingsStore.getState().isHistoryAutoUpdateOnCaputureEnabled || force)
      ) {
        historyListSimpleBar?.current.scrollTo({ top: 0, behavior: 'auto' })
      }
    },
    setHistoryListSimpleBar(historyListSimpleBar: React.RefObject<HTMLElement | null>) {
      set(() => ({
        historyListSimpleBar,
      }))
    },
    async removeLinkMetaData(historyId: UniqueIdentifier) {
      try {
        const clipboard = get().clipboardHistory.find(
          clipboard => clipboard.historyId === historyId
        )
        const options = clipboard?.historyOptions
          ? JSON.parse(clipboard.historyOptions)
          : {}

        options.noLinkCard = true
        await invokeFetcher('update_clipboard_history_by_id', {
          historyId,
          updatedData: {
            historyOptions: JSON.stringify(options),
          },
        })
        return await invokeFetcher('delete_link_metadata', {
          historyId,
        })
      } catch (error) {
        console.error(`Error removing link metadata for historyId ${historyId}:`, error)
      }
    },
    async generateLinkMetaData(
      historyId: UniqueIdentifier,
      url: string,
      isPreviewOnly = false
    ) {
      if (url.endsWith('.mp3')) {
        const metadata = await invokeFetcher('fetch_link_metadata', {
          historyId,
          url,
          isPreviewOnly,
        })
        return await invokeFetcher('fetch_link_track_metadata', {
          previewMetadata: metadata,
          isPreviewOnly,
          historyId: historyId.toString(),
          url,
        })
      }

      return await invokeFetcher('fetch_link_metadata', {
        historyId,
        url,
        isPreviewOnly,
      })
    },
    setClipboardHistory: (
      clipboardHistory: ClipboardHistoryItem[],
      force = false,
      isFound = false
    ) => {
      const source = clipboardHistory
      clipboardHistory = withLaterMasks(clipboardHistory)
      const shownHistory = get().clipboardHistory
      const isPaused =
        !settingsStore.getState().isHistoryAutoUpdateOnCaputureEnabled &&
        shownHistory.length > 0 &&
        !force

      // While paused, new captures are held back. Older items are added by
      // loadOlderClipboardHistory.
      const _clipboardHistory = isPaused ? shownHistory : clipboardHistory

      addDisplayFields(_clipboardHistory)

      if (isPaused) {
        // Not the position of the first shown item: after 50 copies it is not in this list
        const firstShown = shownHistory[0]
        const newClipboardHistoryCount = clipboardHistory.filter(
          ({ historyId, updatedAt }) =>
            historyId !== firstShown.historyId && updatedAt > firstShown.updatedAt
        ).length

        // Made Secret, or not: shown at once, a masked text must not stay readable
        // In the list and in the search results
        const fresh = new Map(clipboardHistory.map(item => [item.historyId, item]))
        const reconcile = (list: ClipboardHistoryItem[]) => {
          let isChanged = false
          const changed = list.map(item => {
            const freshItem = fresh.get(item.historyId)
            if (!freshItem || Boolean(freshItem.isMasked) === Boolean(item.isMasked)) {
              return item
            }
            isChanged = true
            return freshItem
          })
          if (isChanged) addDisplayFields(changed)
          return isChanged ? changed : list
        }
        const shown = reconcile(shownHistory)
        const found = reconcile(get().foundClipboardHistory)

        set(() => ({
          clipboardHistory: shown,
          foundClipboardHistory: found,
          newClipboardHistoryCount,
          newClipboardHistory: clipboardHistory,
        }))
        return
      }

      // Search results do not show the captures waiting in newClipboardHistory
      if (isFound) {
        set(() => ({
          foundClipboardHistory: _clipboardHistory,
          foundClipboardHistorySource: source,
        }))
        return
      }

      set(() => ({
        clipboardHistory: _clipboardHistory,
        newClipboardHistory: [],
        newClipboardHistoryCount: 0,
      }))
    },
    maskShownClipboardHistory: (historyId: UniqueIdentifier) => {
      maskedHistoryIds.add(historyId)
      // A list without it stays the same list
      const mask = (list: ClipboardHistoryItem[]) =>
        withMaskedItem(list, historyId) ?? list
      set(({ clipboardHistory, foundClipboardHistory, newClipboardHistory }) => ({
        clipboardHistory: mask(clipboardHistory),
        foundClipboardHistory: mask(foundClipboardHistory),
        newClipboardHistory: mask(newClipboardHistory),
      }))
    },
    unmaskShownClipboardHistory: (historyId, shown) => {
      // Made Secret again since: the event of the unmask came late, the item stays masked
      if (shown.isMasked) {
        maskedHistoryIds.add(historyId)
        return
      }
      maskedHistoryIds.delete(historyId)
      const text: ShownText = {
        value: shown.value,
        valuePreview: shown.valuePreview,
        valueMorePreviewLines: shown.valueMorePreviewLines,
        valueMorePreviewChars: shown.valueMorePreviewChars,
        hasMaskedWords: shown.hasMaskedWords,
        isMasked: false,
      }
      const unmask = (list: ClipboardHistoryItem[]) =>
        list.map(item => (item.historyId === historyId ? { ...item, ...text } : item))
      set(({ clipboardHistory, foundClipboardHistory, newClipboardHistory }) => ({
        clipboardHistory: unmask(clipboardHistory),
        foundClipboardHistory: unmask(foundClipboardHistory),
        newClipboardHistory: unmask(newClipboardHistory),
      }))
    },
    removeFromShownClipboardHistory: (historyIds: UniqueIdentifier[]) => {
      const isDeleted = ({ historyId }: ClipboardHistoryItem) =>
        historyIds.includes(historyId)

      set(({ clipboardHistory, newClipboardHistory, newClipboardHistoryCount }) => ({
        clipboardHistory: clipboardHistory.filter(item => !isDeleted(item)),
        newClipboardHistory: newClipboardHistory.filter(item => !isDeleted(item)),
        newClipboardHistoryCount:
          newClipboardHistoryCount -
          newClipboardHistory.slice(0, newClipboardHistoryCount).filter(isDeleted).length,
      }))
    },
    loadOlderClipboardHistory: async () => {
      const shownHistory = get().clipboardHistory
      const lastShown = shownHistory[shownHistory.length - 1]
      if (!lastShown) return

      const shownIds = new Set(shownHistory.map(({ historyId }) => historyId))
      const limit = CLIPBOARD_HISTORY_SCROLL_PAGE_SIZE * 2
      // The position of the next item is not exactly the number of shown ones: items were
      // copied since, which moves it down, or deleted, which moves it up
      let offset = Math.max(0, shownHistory.length - CLIPBOARD_HISTORY_SCROLL_PAGE_SIZE)
      let isSearchingBack = true

      for (;;) {
        const page = await invoke<ClipboardHistoryItem[]>('get_clipboard_history', {
          limit,
          offset,
        })
        const isOlder = ({ historyId, updatedAt }: ClipboardHistoryItem) =>
          !shownIds.has(historyId) && updatedAt <= lastShown.updatedAt

        // The list was replaced in the meantime
        if (get().clipboardHistory !== shownHistory) return

        // So many were deleted that the next item can be before this page
        if (isSearchingBack && offset > 0 && (page.length === 0 || isOlder(page[0]))) {
          offset = Math.max(0, offset - limit)
          continue
        }
        isSearchingBack = false

        const olderHistory = withLaterMasks(page.filter(isOlder))

        if (olderHistory.length > 0) {
          const clipboardHistory = [...shownHistory, ...olderHistory]
          addDisplayFields(clipboardHistory)
          set(() => ({ clipboardHistory }))
          return
        }
        if (page.length < limit) return
        offset += page.length
      }
    },
    updateClipboardHistory: (isScrollToTop = true) => {
      const { newClipboardHistory, scrollToTopHistoryList, setClipboardHistory } = get()
      setClipboardHistory(
        newClipboardHistory.length > 0 ? newClipboardHistory : get().clipboardHistory,
        true
      )
      if (isScrollToTop) {
        scrollToTopHistoryList(true)
      }
    },
  })
)

export const clipboardHistoryStoreAtom = atomWithStore(clipboardHistoryStore)

if (import.meta.env.TAURI_ENV_DEBUG) {
  // @ts-expect-error
  window.clipboardHistoryStore = clipboardHistoryStore
}

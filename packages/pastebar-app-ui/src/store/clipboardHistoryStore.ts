import { UniqueIdentifier } from '@dnd-kit/core/dist/types'
import { invoke } from '@tauri-apps/api/core'
import { timeAgoCache, timeAgoInstance } from '~/locales/locales'
import { atomWithStore } from 'jotai-zustand'
import { createStore } from 'zustand/vanilla'

import { hasEmoji } from '~/lib/utils'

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
  historyListSimpleBar: React.RefObject<HTMLElement> | null
  clipboardHistory: ClipboardHistoryItem[]
  newClipboardHistory: ClipboardHistoryItem[]
  foundClipboardHistory: ClipboardHistoryItem[]
  newClipboardHistoryCount: number
  setHistoryListSimpleBar: (historyListSimpleBar: React.RefObject<HTMLElement>) => void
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
  setClipboardHistory: (
    history: ClipboardHistoryItem[],
    force?: boolean,
    isFound?: boolean,
    isPinned?: boolean
  ) => void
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
    setHistoryListSimpleBar(historyListSimpleBar: React.RefObject<HTMLElement>) {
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

        set(() => ({
          newClipboardHistoryCount,
          newClipboardHistory: clipboardHistory,
        }))
        return
      }

      // Search results do not show the captures waiting in newClipboardHistory
      if (isFound) {
        set(() => ({ foundClipboardHistory: _clipboardHistory }))
        return
      }

      set(() => ({
        clipboardHistory: _clipboardHistory,
        newClipboardHistory: [],
        newClipboardHistoryCount: 0,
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

        const olderHistory = page.filter(isOlder)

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

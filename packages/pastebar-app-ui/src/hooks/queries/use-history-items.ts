import { useEffect } from 'react'
import { UniqueIdentifier } from '@dnd-kit/core'
import { QueryClient, useInfiniteQuery, useQueryClient } from '@tanstack/react-query'
import { emit } from '@tauri-apps/api/event'
import { invoke } from '@tauri-apps/api/core'
import {
  CLIPBOARD_HISTORY_SCROLL_PAGE_SIZE,
  clipboardHistoryStore,
  clipboardHistoryStoreAtom,
  settingsStore,
  withLaterMasks,
} from '~/store'
import { useAtomValue } from 'jotai'

import { trackHistoryStarred } from '~/lib/analytics'
import { hasEmoji } from '~/lib/utils'

import { ClipboardHistoryItem, UpdatedClipboardHistoryData } from '~/types/history'

import { useInvokeMutation, useInvokeQuery } from './use-invoke'

export function useGetClipboardHistoriesWithinDateRange() {
  const { data: getClipboardHistoriesWithinDateRange } = useInvokeQuery<
    { start_date: Date; end_date: Date },
    ClipboardHistoryItem[]
  >('get_clipboard_histories_within_date_range')

  return {
    getClipboardHistoriesWithinDateRange,
  }
}

export function useGetPinnedClipboardHistories() {
  const { data: pinnedFetched = [] } = useInvokeQuery<
    Record<string, unknown>,
    ClipboardHistoryItem[]
  >('get_clipboard_history_pinned')
  // Made Secret while they were fetched: masked as the other lists are
  const pinnedClipboardHistory = withLaterMasks(pinnedFetched)

  pinnedClipboardHistory.forEach(clipboard => {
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
  })

  return {
    pinnedClipboardHistory,
  }
}

export function useUpdateClipboardHistoryById() {
  const queryClient = useQueryClient()

  const { mutate: updateClipboardHistoryById } = useInvokeMutation<
    { historyId: UniqueIdentifier; updatedData: UpdatedClipboardHistoryData },
    string
  >('update_clipboard_history_by_id', {
    onSuccess: (data, { updatedData }) => {
      if (data === 'ok') {
        if (updatedData.isFavorite) {
          trackHistoryStarred()
        }
        queryClient.invalidateQueries({
          queryKey: ['get_clipboard_history'],
        })
        queryClient.invalidateQueries({
          queryKey: ['get_clipboard_history_pinned'],
        })
      } else {
        console.log('update clipboard error', data)
      }
    },
  })

  return {
    updateClipboardHistoryById,
  }
}

export function useUpdateClipboardHistoryByIds() {
  const queryClient = useQueryClient()

  const { mutate: updateClipboardHistoryByIds } = useInvokeMutation<
    { historyIds: UniqueIdentifier[]; updatedData: UpdatedClipboardHistoryData },
    string
  >('update_clipboard_history_by_ids', {
    onSuccess: (data, { updatedData }) => {
      if (data === 'ok') {
        if (updatedData.isFavorite) {
          trackHistoryStarred()
        }
        queryClient.invalidateQueries({
          queryKey: ['get_clipboard_history'],
        })
        queryClient.invalidateQueries({
          queryKey: ['get_clipboard_history_pinned'],
        })
      } else {
        console.log('update clipboard error', data)
      }
    },
  })

  return {
    updateClipboardHistoryByIds,
  }
}

export function usePinnedClipboardHistoryByIds() {
  const queryClient = useQueryClient()

  const { mutate: pinnedClipboardHistoryByIds } = useInvokeMutation<
    { historyIds: UniqueIdentifier[]; isPinned: boolean },
    string
  >('update_pinned_clipboard_history_by_ids', {
    onSuccess: data => {
      if (data === 'ok') {
        queryClient.invalidateQueries({
          queryKey: ['get_clipboard_history'],
        })
        queryClient.invalidateQueries({
          queryKey: ['get_clipboard_history_pinned'],
        })
      } else {
        console.log('update clipboard error', data)
      }
    },
  })

  return {
    pinnedClipboardHistoryByIds,
  }
}

export function useUnpinAllClipboardHistory() {
  const queryClient = useQueryClient()

  const { mutate: unPinAllClipboardHistory } = useInvokeMutation<
    Record<string, unknown>,
    string
  >('unpin_all_clipboard_history_items', {
    onSuccess: data => {
      if (data === 'ok') {
        queryClient.invalidateQueries({
          queryKey: ['get_clipboard_history'],
        })
        queryClient.invalidateQueries({
          queryKey: ['get_clipboard_history_pinned'],
        })
      } else {
        console.log('update clipboard error', data)
      }
    },
  })

  return {
    unPinAllClipboardHistory,
  }
}
export function useMovePinnedClipboardHistoryUpDown() {
  const queryClient = useQueryClient()

  const { mutate: movePinnedClipboardHistoryUpDown } = useInvokeMutation<
    { historyId: UniqueIdentifier; moveUp?: boolean; moveDown?: boolean },
    string
  >('move_pinned_item_up_down', {
    onSuccess: data => {
      if (data === 'ok') {
        queryClient.invalidateQueries({
          queryKey: ['get_clipboard_history_pinned'],
        })
      } else {
        console.log('update clipboard error', data)
      }
    },
  })

  return {
    movePinnedClipboardHistoryUpDown,
  }
}

export function useInfiniteClipboardHistory() {
  const queryClient = useQueryClient()
  const {
    data: infiniteClipboardHistory,
    isLoading: isClipboardInfiniteHistoryLoading,
    isFetched: isClipboardInfiniteHistoryFetched,
    fetchNextPage: fetchNextClipboardHistoryPage,
    isFetchingNextPage: isClipboardHistoryFetchingNextPage,
    error: isClipboardInfiniteHistoryError,
  } = useInfiniteQuery({
    queryKey: ['get_clipboard_history'],
    queryFn: ({ pageParam }) => {
      const { limit = CLIPBOARD_HISTORY_SCROLL_PAGE_SIZE, offset = 0 } = pageParam ?? {}
      return invoke('get_clipboard_history', {
        limit,
        offset,
      })
    },
    initialPageParam: { limit: CLIPBOARD_HISTORY_SCROLL_PAGE_SIZE, offset: 0 },
    getNextPageParam: (_lastPage, allPages: unknown[]) => {
      const offset = allPages?.reduce<number>(
        (total, page) => total + ((page as unknown[] | undefined)?.length ?? 0),
        0
      )
      return offset ? { limit: CLIPBOARD_HISTORY_SCROLL_PAGE_SIZE, offset } : null
    },
  })

  const { setClipboardHistory } = useAtomValue(clipboardHistoryStoreAtom)

  const loadMoreClipboardHistory = async () => {
    const { clipboardHistory, loadOlderClipboardHistory } = clipboardHistoryStore.getState()
    const fetchedCount = infiniteClipboardHistory?.pages.flat().length ?? 0

    // With auto-update off, the shown list is not the same as the fetched pages
    if (
      clipboardHistory.length > 0 &&
      (!settingsStore.getState().isHistoryAutoUpdateOnCaputureEnabled ||
        clipboardHistory.length > fetchedCount)
    ) {
      await loadOlderClipboardHistory()
    } else {
      await fetchNextClipboardHistoryPage({ cancelRefetch: false })
    }
  }

  useEffect(() => {
    if (Array.isArray(infiniteClipboardHistory?.pages)) {
      const forceUpdate = !infiniteClipboardHistory?.pages.flat().length
      setClipboardHistory(
        infiniteClipboardHistory?.pages.flat() as ClipboardHistoryItem[],
        forceUpdate
      )
    }
  }, [infiniteClipboardHistory])

  return {
    infiniteClipboardHistory,
    invalidateClipboardHistoryQuery: () => {
      queryClient.invalidateQueries({
        queryKey: ['get_clipboard_history'],
      })
      queryClient.invalidateQueries({
        queryKey: ['get_clipboard_history_pinned'],
      })
    },
    isClipboardInfiniteHistoryLoading,
    isClipboardInfiniteHistoryFetched,
    fetchNextClipboardHistoryPage: loadMoreClipboardHistory,
    isClipboardHistoryFetchingNextPage,
    isClipboardInfiniteHistoryError,
  }
}

export function useFindClipboardHistory({
  query = '',
  filters = [],
  codeFilters = [],
  appFilters = [],
}: {
  query?: string
  filters?: string[]
  codeFilters?: string[]
  appFilters?: string[]
}) {
  const queryClient = useQueryClient()
  const {
    data: foundClipboardHistory,
    refetch: refetchFindClipboardHistory,
    isLoading: isFoundClipboardHistoryLoading,
    isFetched: isFlundClipboardHistoryFetched,
    isFetching: isFoundClipboardHistoryFetching,
    error: isFoundClipboardHistoryError,
  } = useInvokeQuery<Record<string, unknown>, ClipboardHistoryItem[]>(
    'find_clipboard_histories_by_value_or_filters',
    {
      query,
      filters,
      codeFilters,
      appFilters,
      useQueryOptions: {
        enabled: false,
        refetchOnWindowFocus: false,
      },
    }
  )

  const { setClipboardHistory } = useAtomValue(clipboardHistoryStoreAtom)

  useEffect(() => {
    if (Array.isArray(foundClipboardHistory)) {
      setClipboardHistory(foundClipboardHistory, true, true)
    }
  }, [foundClipboardHistory])

  return {
    foundClipboardHistory,
    isFoundClipboardHistoryFetching,
    invalidateFindClipboardHistoryQuery: () => {
      queryClient.invalidateQueries({
        queryKey: ['find_clipboard_histories_by_value_or_filters'],
      })
    },
    refetchFindClipboardHistory,
    isFoundClipboardHistoryLoading,
    isFlundClipboardHistoryFetched,
    isFoundClipboardHistoryError,
  }
}

export function useSearchClipboardHistory({
  query = '',
  filters = [],
}: {
  query?: string
  filters?: string[]
}) {
  const queryClient = useQueryClient()
  const {
    data: foundClipboardHistory,
    refetch: refetchSearchClipboardHistory,
    isLoading: isFoundClipboardHistoryLoading,
    isFetched: isFlundClipboardHistoryFetched,
    error: isFoundClipboardHistoryError,
  } = useInvokeQuery<Record<string, unknown>, ClipboardHistoryItem[]>(
    'search_clipboard_histories_by_value_or_filters',
    {
      query,
      filters,
      useQueryOptions: {
        enabled: false,
        refetchOnWindowFocus: false,
      },
    }
  )

  return {
    foundClipboardHistory,
    invalidateSearchClipboardHistoryQuery: () => {
      queryClient.invalidateQueries({
        queryKey: ['search_clipboard_histories_by_value_or_filters'],
      })
    },
    refetchSearchClipboardHistory,
    isFoundClipboardHistoryLoading,
    isFlundClipboardHistoryFetched,
    isFoundClipboardHistoryError,
  }
}

export function useGetClipboardHistoryById() {
  const { data: clipboardHistoryById } = useInvokeQuery<
    { history_id: UniqueIdentifier },
    ClipboardHistoryItem
  >('get_clipboard_history_by_id')

  return {
    clipboardHistoryById,
  }
}

export type DeletedHistoryPayload = {
  historyIds: UniqueIdentifier[]
  isAutoUpdateEnabled: boolean
}

/** After something was copied, start again with the first page. */
export function keepFirstClipboardHistoryPage(queryClient: QueryClient) {
  queryClient.setQueryData(
    ['get_clipboard_history'],
    (oldData: { pages: unknown[]; pageParams: unknown[] } | undefined) =>
      oldData && {
        ...oldData,
        pages: oldData.pages.slice(0, 1),
        pageParams: oldData.pageParams.slice(0, 1),
      }
  )
}

/**
 * Remove deleted items from the search/filter results that are on screen. That
 * query is disabled and only runs on demand, so invalidateQueries and
 * refetchQueries both skip it.
 */
export function removeFromFoundClipboardHistory(
  queryClient: QueryClient,
  { historyIds, isAutoUpdateEnabled }: DeletedHistoryPayload
) {
  queryClient
    .getQueryCache()
    .findAll({ queryKey: ['find_clipboard_histories_by_value_or_filters'] })
    .filter(query => query.getObserversCount() > 0)
    .forEach(async query => {
      const isSearching = query.state.fetchStatus !== 'idle'

      try {
        // A search already running may have read the items before they were deleted
        if (isSearching) {
          await query.cancel({ revert: true })
        }

        const hasResults = query.state.data !== undefined
        if (hasResults) {
          queryClient.setQueryData<ClipboardHistoryItem[]>(
            query.queryKey,
            found => found?.filter(({ historyId }) => !historyIds.includes(historyId))
          )
        }

        // Search again to refill results that were cut off at 100. With auto-update
        // off the user decides when new captures show up, so leave the list as it is.
        if (isSearching || (hasResults && isAutoUpdateEnabled)) {
          await query.fetch()
        }
      } catch (e) {
        console.error('refresh found history error', e)
      }
    })
}

export function useDeleteClipboardHistoryByIds() {
  const queryClient = useQueryClient()

  const { mutate: deleteClipboardHistoryByIds } = useInvokeMutation<
    Record<UniqueIdentifier, unknown>,
    UniqueIdentifier
  >('delete_clipboard_history_by_ids', {
    onSuccess: (data, { historyIds }) => {
      if (data === 'ok') {
        queryClient.invalidateQueries({
          queryKey: ['get_clipboard_history'],
        })
        queryClient.invalidateQueries({
          queryKey: ['get_clipboard_history_pinned'],
        })

        const deleted: DeletedHistoryPayload = {
          historyIds: historyIds as UniqueIdentifier[],
          isAutoUpdateEnabled:
            settingsStore.getState().isHistoryAutoUpdateOnCaputureEnabled,
        }
        removeFromFoundClipboardHistory(queryClient, deleted)
        clipboardHistoryStore.getState().removeFromShownClipboardHistory(deleted.historyIds)

        if (!window.isQuickPasteWindow) {
          emit('update-history-items-quickpaste', deleted)
        }

        invoke('build_system_menu')
      } else {
        console.log('delete clipboard error', data)
      }
    },
  })

  return {
    deleteClipboardHistoryByIds,
  }
}

export function useClearClipboardHistoryOlderThan() {
  const queryClient = useQueryClient()
  const { mutate: clearClipboardHistoryOlderThan } = useInvokeMutation<
    {
      durationType: string
      olderThen: string
      keepPinned?: boolean
      keepStarred?: boolean
    },
    UniqueIdentifier
  >('clear_clipboard_history_older_than', {
    onSuccess: data => {
      if (data === 'ok') {
        queryClient.invalidateQueries({
          queryKey: ['get_clipboard_history'],
        })
        queryClient.invalidateQueries({
          queryKey: ['get_clipboard_history_pinned'],
        })
        invoke('build_system_menu')
      } else {
        console.log('clear clipboard error', data)
      }
    },
  })

  return {
    clearClipboardHistoryOlderThan,
  }
}

export function useClearRecentClipboardHistory() {
  const queryClient = useQueryClient()
  const { mutate: clearRecentClipboardHistory } = useInvokeMutation<
    {
      durationType: string
      duration: string
      keepPinned?: boolean
      keepStarred?: boolean
    },
    UniqueIdentifier
  >('clear_recent_clipboard_history', {
    onSuccess: data => {
      if (data === 'ok') {
        queryClient.invalidateQueries({
          queryKey: ['get_clipboard_history'],
        })
        queryClient.invalidateQueries({
          queryKey: ['get_clipboard_history_pinned'],
        })
        invoke('build_system_menu')
      } else {
        console.log('clear recent clipboard error', data)
      }
    },
  })

  return {
    clearRecentClipboardHistory,
  }
}

import {
  memo,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  type MouseEvent,
  type ReactNode,
} from 'react'
import { useQueryClient } from '@tanstack/react-query'
import { invoke } from '@tauri-apps/api/core'
import { listen } from '@tauri-apps/api/event'
import { settingsStore, settingsStoreAtom } from '~/store'
import { useAtomValue } from 'jotai'
import { Check, ChevronDown, ChevronUp, CircleHelp, Pin, Search, X } from 'lucide-react'
import { useTranslation } from 'react-i18next'

import { bgColor } from '~/lib/utils'
import { appWindow } from '~/lib/window'

import { Box, Input } from '~/components/ui'

import { CLIP_MASKED_EVENT } from '~/store/constants'
import { readOptions } from '~/store/options'

import { useInvokeQuery } from '~/hooks/queries/use-invoke'

import type { Item, Tabs } from '~/types/menu'

import {
  getClipContentText,
  getClipSearchText,
  getClipsShow,
  type ClipsShow,
} from '../components/Dashboard/components/utils'
import { highlightMatchedText } from '../components/helpers'

// Quick Clip Paste: the clips of the boards in the Quick Paste window. Tabs, boards and clips are three columns,
// moved through with the arrow keys; typing opens the search of all clips. The boards and clips have the colors
// of the real ones.

type Column = 0 | 1 | 2
type BoardRow = { board: Item; depth: number; clipCount: number; isPinned?: boolean }
/** `text`: the text of the clip as it is shown, when the words were found in it */
type Found = { clip: Item; path: string; tabId: string; color: string; text?: string }

/** Where the last clip was pasted from, to open there again */
const LAST_KEY = 'quickClipPaste:last'
/** The pinned clips of the collection, as the pinned board of the main window */
const PINNED_ID = 'pinned'
const PINNED_COLOR = 'orange'
const PAGE = 10
const MAX_FOUND = 100

const byOrder = (a: Item, b: Item) => (a.orderNumber ?? 0) - (b.orderNumber ?? 0)

/** The texts of the window, in their own namespace */
/** The clips with the ones in `maskedIds` Secret; the same object when nothing changes */
function withMaskedClips<T extends { clips: Item[] } | null | undefined>(
  data: T,
  maskedIds: Set<string>
): T {
  if (!data || !data.clips.some(clip => maskedIds.has(clip.itemId) && !clip.isMasked))
    return data
  return {
    ...data,
    clips: data.clips.map(clip =>
      maskedIds.has(clip.itemId) && !clip.isMasked ? { ...clip, isMasked: true } : clip
    ),
  }
}

function useTexts() {
  const { t } = useTranslation()
  return (key: string, options?: Record<string, unknown>) =>
    t(key, { ns: 'quickClipPaste', ...options })
}

/** The kind of a clip without a text to show: a key of the texts */
function clipKind(clip: Item) {
  if (clip.isForm) return 'Form'
  if (clip.isTemplate) return 'Template'
  if (clip.isCommand) return 'Command'
  if (clip.isWebRequest) return 'Web Request'
  if (clip.isWebScraping) return 'Web Scraping'
  if (clip.isImage || clip.isImageData) return 'Image'
  if (clip.hasMaskedWords) return 'Masked words'
  return ''
}

function readJson<T>(key: string): T | null {
  try {
    return JSON.parse(localStorage.getItem(key) ?? 'null')
  } catch {
    return null
  }
}

/** The first board of a tab, after the pinned one */
const firstBoardIndex = (rows: BoardRow[]) =>
  rows[0]?.isPinned && rows.length > 1 ? 1 : 0

/** What a clip does when it is pasted: when one of these changed, the clip shown is not the one that runs */
const RUN_FIELDS = [
  'value',
  // Copied when it has no value
  'name',
  'imagePathFullRes',
  // A new image under the same path
  'imageHash',
  // Its dates are not filled in
  'isCode',
  'isForm',
  'isTemplate',
  'isCommand',
  'isWebRequest',
  'isWebScraping',
  'isLink',
  'isPath',
  'isImage',
  'formTemplateOptions',
  'requestOptions',
  // The keys pressed after the paste
  'itemOptions',
] as const satisfies readonly (keyof Item)[]

/** The fields of the clip as it is shown: the backend runs it only when it is saved so still (CLIP_RUN_FIELDS) */
const shownOf = (clip: Item) =>
  Object.fromEntries(RUN_FIELDS.map(field => [field, clip[field] ?? null]))

export default function QuickClipPastePage() {
  const tq = useTexts()
  const {
    isAppReady,
    isQuickPasteCopyOnly,
    isQuickClipPasteKeyHelpShown,
    isSingleClickToCopyPaste,
    isSingleClickToCopyPasteQuickWindow: isSingleClickQuickWindow,
  } = useAtomValue(settingsStoreAtom)
  // As in Quick Paste of the history
  const isSingleClickToCopyPasteQuickWindow =
    isSingleClickToCopyPaste || isSingleClickQuickWindow

  const { data, status, isFetching, refetch } = useInvokeQuery<
    Record<string, never>,
    {
      collection: { collectionId: string; title: string }
      tabs: Tabs[]
      clips: Item[]
    } | null
  >('get_active_collection_with_clips', {})

  // A clip changed or deleted while the window is open: shown as it is now. Edits in another
  // window reach this one when it is in front again, and the output of a command at once.
  const queryClient = useQueryClient()
  // The options being read again: a paste waits for them, and is not done when they could not be read
  const optionsReloadRef = useRef<Promise<boolean> | null>(null)
  const reloadOptionsRef = useRef<(() => Promise<boolean>) | null>(null)
  // The clips being read again when this window comes in front: a paste waits for them too
  const clipsReloadRef = useRef<Promise<void> | null>(null)
  // What was just done with a clip, shown on it for a moment as on a board: copied with Copy only, or pasted
  // or copied with auto close off; or a form, which Copy only does not run
  const [copied, setCopied] = useState<{ id: string; done: Done } | null>(null)
  const copiedTimerRef = useRef<ReturnType<typeof setTimeout> | undefined>(undefined)
  const isClosingRef = useRef(false)
  useEffect(() => () => clearTimeout(copiedTimerRef.current), [])
  // How often this window lost the focus: a paste that waited while it did is not done
  const blurCountRef = useRef(0)
  // Clips made Secret in another window while this one is open
  const maskedIdsRef = useRef(new Set<string>())
  // Clips read before one of them was made Secret: masked before they are shown
  useLayoutEffect(() => {
    if (data && withMaskedClips(data, maskedIdsRef.current) !== data) {
      queryClient.setQueriesData<{ clips: Item[] } | null>(
        { queryKey: ['get_active_collection_with_clips'] },
        current => withMaskedClips(current, maskedIdsRef.current)
      )
    }
  }, [data, queryClient])
  useEffect(() => {
    const refetch = () =>
      queryClient.invalidateQueries({ queryKey: ['get_active_collection_with_clips'] })
    const unlisten = listen('clips://clips-monitor/update', ({ payload }) => {
      if (payload === 'update') refetch()
    })
    // Made Secret in another window: masked here at once, before and also without the clips read again. Kept
    // for clips read before it was saved, as the ones being read when it came.
    const unlistenMasked = listen<{ itemId?: string; isMasked: boolean }>(
      CLIP_MASKED_EVENT,
      ({ payload }) => {
        if (!payload.itemId) return
        if (!payload.isMasked) {
          maskedIdsRef.current.delete(payload.itemId)
          return
        }
        maskedIdsRef.current.add(payload.itemId)
        queryClient.setQueriesData<{ clips: Item[] } | null>(
          { queryKey: ['get_active_collection_with_clips'] },
          data => withMaskedClips(data, maskedIdsRef.current)
        )
      }
    )
    // The Quick Paste options, also changed in another window meanwhile
    const reloadOptions = () =>
      (optionsReloadRef.current = invoke<string>('get_app_settings')
        .then(res => {
          const { settings } = JSON.parse(res)
          settingsStore.setState({
            isQuickPasteCopyOnly: settings.isQuickPasteCopyOnly?.valueBool ?? false,
            isQuickPasteAutoClose: settings.isQuickPasteAutoClose?.valueBool ?? true,
            isSingleClickToCopyPaste:
              settings.isSingleClickToCopyPaste?.valueBool ?? false,
            isSingleClickToCopyPasteQuickWindow:
              settings.isSingleClickToCopyPasteQuickWindow?.valueBool ?? false,
            isQuickClipPasteKeyHelpShown:
              readOptions(settings).isQuickClipPasteKeyHelpShown,
          })
          return true
        })
        .catch(error => {
          console.error('Failed to read the settings', error)
          return false
        }))
    reloadOptionsRef.current = reloadOptions
    const unlistenFocus = appWindow.onFocusChanged(({ payload: isFocused }) => {
      if (isFocused) {
        clipsReloadRef.current = refetch()
        reloadOptions()
      } else {
        blurCountRef.current++
      }
    })
    return () => {
      unlisten.then(off => off())
      unlistenMasked.then(off => off())
      unlistenFocus.then(off => off())
    }
  }, [queryClient])

  const collectionId = data?.collection?.collectionId ?? ''
  const items = data?.clips ?? []

  const tabs = useMemo(
    () =>
      [...(data?.tabs ?? [])]
        .filter(tab => !tab.tabIsHidden)
        .sort((a, b) => a.tabOrderNumber - b.tabOrderNumber),
    [data?.tabs]
  )

  const { boardsById, childBoards, clipsOf, pinnedBoard } = useMemo(() => {
    const boardsById = new Map<string, Item>()
    const childBoards = new Map<string, Item[]>()
    const clipsOf = new Map<string, Item[]>()
    const pinned: Item[] = []
    for (const item of items) {
      if (item.isBoard) {
        boardsById.set(item.itemId, item)
        // A board in a tab, or a sub-board in a board
        const key = item.parentId ?? `tab:${item.tabId}`
        const boards = childBoards.get(key)
        if (boards) boards.push(item)
        else childBoards.set(key, [item])
      } else if (item.isClip && item.parentId) {
        const clips = clipsOf.get(item.parentId)
        if (clips) clips.push(item)
        else clipsOf.set(item.parentId, [item])
        if (item.isPinned) pinned.push(item)
      }
    }
    childBoards.forEach(list => list.sort(byOrder))
    clipsOf.forEach(list => list.sort(byOrder))
    clipsOf.set(
      PINNED_ID,
      pinned.sort((a, b) => a.pinnedOrderNumber - b.pinnedOrderNumber)
    )
    const pinnedBoard = { itemId: PINNED_ID, name: 'Pinned', color: PINNED_COLOR } as Item
    return { boardsById, childBoards, clipsOf, pinnedBoard }
  }, [items])

  // The boards of a tab, with their sub-boards under them, and the pinned board first
  const boardRowsOf = (tabId: string) => {
    const pinnedCount = clipsOf.get(PINNED_ID)?.length ?? 0
    const rows: BoardRow[] = pinnedCount
      ? [{ board: pinnedBoard, depth: 0, clipCount: pinnedCount, isPinned: true }]
      : []
    const add = (boards: Item[] | undefined, depth: number) => {
      for (const board of boards ?? []) {
        rows.push({ board, depth, clipCount: clipsOf.get(board.itemId)?.length ?? 0 })
        add(childBoards.get(board.itemId), depth + 1)
      }
    }
    add(childBoards.get(`tab:${tabId}`), 0)
    return rows
  }

  const [tabIndex, setTabIndex] = useState(0)
  const [boardIndex, setBoardIndex] = useState(0)
  const [clipIndex, setClipIndex] = useState(0)
  const [column, setColumn] = useState<Column>(1)
  const [isShowSearch, setIsShowSearch] = useState(false)
  const [searchTerm, setSearchTerm] = useState('')
  const [foundIndex, setFoundIndex] = useState(0)
  const searchRef = useRef<HTMLInputElement>(null)
  // The collection the window was placed in: another one chosen meanwhile places it again
  const placedCollectionRef = useRef<string | null>(null)

  const tab = tabs[tabIndex]
  const boardRows = useMemo(
    () => (tab ? boardRowsOf(tab.tabId) : []),
    [tab, childBoards, clipsOf]
  )
  const boardRow = boardRows[boardIndex]
  const board = boardRow?.board
  const clips = (board && clipsOf.get(board.itemId)) || []
  const clip = clips[clipIndex]

  // Clips changed in another window: the same tab, board and clip stay chosen, also when a board came
  // before it (the Pinned board). A deleted clip: the one in its place. Runs before the next effect keeps
  // the new choice, which waits for the choice made here.
  const chosenRef = useRef<{ tabId?: string; boardId?: string; clipId?: string }>({})
  const isRestoringRef = useRef(false)
  useEffect(() => {
    const { tabId, boardId, clipId } = chosenRef.current
    if (!data || !tabId || tabs.length === 0) return
    // Its tab deleted or hidden: the tab in its place, as the effects below choose it
    const foundTab = tabs.findIndex(t => t.tabId === tabId)
    const toTab = foundTab >= 0 ? foundTab : Math.min(tabIndex, tabs.length - 1)
    const rows = boardRowsOf(tabs[toTab].tabId)
    const toBoard =
      foundTab >= 0 && boardId ? rows.findIndex(row => row.board.itemId === boardId) : -1
    // Its board deleted: the board in its place, with a clip that is on it
    const shownBoard =
      rows[toBoard >= 0 ? toBoard : Math.min(boardIndex, rows.length - 1)]
    const boardClips = (shownBoard && clipsOf.get(shownBoard.board.itemId)) || []
    const toClip =
      clipId && toBoard >= 0 ? boardClips.findIndex(c => c.itemId === clipId) : -1
    const nextClip =
      toClip >= 0
        ? toClip
        : clipIndex >= boardClips.length
          ? Math.max(0, boardClips.length - 1)
          : clipIndex
    if (
      toTab !== tabIndex ||
      (toBoard >= 0 && toBoard !== boardIndex) ||
      nextClip !== clipIndex
    ) {
      isRestoringRef.current = true
      setTabIndex(toTab)
      if (toBoard >= 0) setBoardIndex(toBoard)
      setClipIndex(nextClip)
    }
  }, [data])
  useEffect(() => {
    if (isRestoringRef.current) {
      isRestoringRef.current = false
      return
    }
    chosenRef.current = {
      tabId: tab?.tabId,
      boardId: board?.itemId,
      clipId: clip?.itemId,
    }
  }, [tab, board, clip])

  // A clip has its own color, or the one of its board
  const colorOf = (target: Item, boardColor?: string | null) =>
    target.color || boardColor || 'slate'

  // Opens on the current tab of the main window. On the board of the last paste, when that is in it.
  useEffect(() => {
    if (placedCollectionRef.current === collectionId || !data || tabs.length === 0) {
      return
    }
    placedCollectionRef.current = collectionId
    const [savedCollectionId, savedTabId] = (
      localStorage.getItem('currentTabs') ?? ''
    ).split(':::')
    const currentTabIndex = Math.max(
      0,
      savedCollectionId === collectionId ? tabs.findIndex(t => t.tabId === savedTabId) : 0
    )
    setTabIndex(currentTabIndex)
    const rows = boardRowsOf(tabs[currentTabIndex].tabId)

    const last = readJson<{
      collectionId: string
      tabId: string
      boardId: string
      clipId: string
    }>(LAST_KEY)
    if (
      last?.collectionId === collectionId &&
      last.tabId === tabs[currentTabIndex]?.tabId
    ) {
      const lastBoardIndex = rows.findIndex(row => row.board.itemId === last.boardId)
      if (lastBoardIndex > -1) {
        const lastClipIndex = (clipsOf.get(last.boardId) ?? []).findIndex(
          c => c.itemId === last.clipId
        )
        setBoardIndex(lastBoardIndex)
        setClipIndex(Math.max(0, lastClipIndex))
        setColumn(lastClipIndex > -1 ? 2 : 1)
        return
      }
    }
    setBoardIndex(firstBoardIndex(rows))
    setClipIndex(0)
    setColumn(rows.length > 0 ? 1 : 0)
  }, [data, tabs])

  // A tab or a board deleted meanwhile: the nearest one is chosen
  useEffect(() => {
    if (tabs.length > 0 && tabIndex >= tabs.length) setTabIndex(tabs.length - 1)
  }, [tabs, tabIndex])
  useEffect(() => {
    if (tab && boardIndex >= boardRows.length)
      setBoardIndex(Math.max(0, boardRows.length - 1))
  }, [tab, boardRows, boardIndex])

  const tabNameOf = useMemo(() => new Map(tabs.map(t => [t.tabId, t.tabName])), [tabs])

  // What the search looks in: the text of each clip as it is shown, without its hidden parts. Made at the first
  // search, not when the window only opens to paste.
  const hasSearch = searchTerm.trim().length > 0
  const searchTextOf = useMemo(() => {
    const texts = new Map<string, { text: string; lower: string }>()
    if (!hasSearch) return texts
    for (const item of items) {
      const text = item.isClip ? getClipSearchText(item) : null
      if (text) texts.set(item.itemId, { text, lower: text.toLowerCase() })
    }
    return texts
  }, [items, hasSearch])

  // All clips of the collection whose name, or text, has the words typed
  const found = useMemo<Found[]>(() => {
    const term = searchTerm.trim().toLowerCase()
    if (!term) {
      return []
    }
    const results: (Found & { isNameMatch: boolean })[] = []
    for (const item of items) {
      if (!item.isClip || !item.parentId) continue
      const isNameMatch = (item.name ?? '').toLowerCase().includes(term)
      const searchText = searchTextOf.get(item.itemId)
      const isValueMatch = Boolean(searchText?.lower.includes(term))
      if (!isNameMatch && !isValueMatch) continue

      const boardNames: string[] = []
      const parentBoard = boardsById.get(item.parentId)
      let parent = parentBoard
      let tabId = item.tabId ?? ''
      while (parent) {
        boardNames.unshift(parent.name)
        tabId = parent.tabId ?? tabId
        parent = parent.parentId ? boardsById.get(parent.parentId) : undefined
      }
      // Not in a hidden tab
      if (!tabNameOf.has(tabId)) continue
      results.push({
        clip: item,
        tabId,
        path: [tabNameOf.get(tabId), ...boardNames].join(' › '),
        color: colorOf(item, parentBoard?.color),
        text: isValueMatch ? searchText?.text : undefined,
        isNameMatch,
      })
    }
    return results
      .sort((a, b) => Number(b.isNameMatch) - Number(a.isNameMatch))
      .slice(0, MAX_FOUND)
  }, [searchTerm, items, boardsById, tabNameOf, searchTextOf])

  const isSearching = searchTerm.trim().length > 0
  useEffect(() => {
    setFoundIndex(0)
  }, [searchTerm])

  // Clips changed meanwhile, with the same words typed: the same clip stays chosen, or the one in its place
  const chosenFoundRef = useRef<{ term?: string; clipId?: string }>({})
  useEffect(() => {
    const { term, clipId } = chosenFoundRef.current
    if (!clipId || term !== searchTerm) return
    const index = found.findIndex(result => result.clip.itemId === clipId)
    if (index >= 0 && index !== foundIndex) setFoundIndex(index)
    else if (index < 0 && foundIndex >= found.length)
      setFoundIndex(Math.max(0, found.length - 1))
  }, [found])
  useEffect(() => {
    chosenFoundRef.current = { term: searchTerm, clipId: found[foundIndex]?.clip.itemId }
  }, [found, foundIndex, searchTerm])

  // One action at a time: a command or a web request can take a while
  const isBusyRef = useRef(false)

  // isClick: a single click, which pastes only when single click is on
  const paste = async (
    target: Item,
    tabId: string,
    boardId = target.parentId,
    isClick = false
  ) => {
    // A form fills its fields with key presses, here they would go to this window. It has no value to copy.
    // Before the settings are read, Copy only is not known yet.
    // Closing after a copy: nothing more, which would keep it open
    if (!isAppReady || isBusyRef.current || isClosingRef.current) {
      return
    }
    isBusyRef.current = true
    const blurCount = blurCountRef.current
    try {
      // Options changed in another window are read when this one comes in front: the paste uses them. When
      // they could not be read, they are read again; still not, Copy only may be on, and nothing is pasted.
      if (
        (await optionsReloadRef.current) === false &&
        (await reloadOptionsRef.current?.()) !== true
      ) {
        return
      }
      const {
        isQuickPasteCopyOnly,
        isQuickPasteAutoClose,
        isSingleClickToCopyPaste: isSingleClick,
        isSingleClickToCopyPasteQuickWindow: isSingleClickHere,
      } = settingsStore.getState()
      // Single click turned off in another window meanwhile: the click only chooses the clip
      if (isClick && !isSingleClick && !isSingleClickHere) {
        return
      }
      // Another collection chosen, or the clip deleted, in the main window meanwhile: not a clip that is
      // not shown any more
      await clipsReloadRef.current?.catch(() => undefined)
      const clipsKey = ['get_active_collection_with_clips', {}]
      const current = queryClient.getQueryData<{ clips: Item[] } | null>(clipsKey)
      // Not read again, or no collection: the clips shown may be from before, nothing is run
      const fresh = current?.clips.find(clip => clip.itemId === target.itemId)
      if (queryClient.getQueryState(clipsKey)?.status !== 'success' || !fresh) {
        // Not read again: read again now, to choose it again then
        if (queryClient.getQueryState(clipsKey)?.status === 'error') refetch()
        return
      }
      // Changed in the main window since it was chosen, into a form or a command for example: it would do
      // something else than the clip that was shown. It is chosen again.
      if (RUN_FIELDS.some(field => fresh[field] !== target[field])) {
        return
      }
      if (isQuickPasteCopyOnly && target.isForm) {
        // Its fields are typed into the app in front: with Copy only there is none, and nothing is copied
        clearTimeout(copiedTimerRef.current)
        setCopied({ id: target.itemId, done: 'form' })
        copiedTimerRef.current = setTimeout(() => setCopied(null), COPIED_SHOWN)
        return
      }
      // Another app came in front while the options or the clips were read: the paste would go there
      if (blurCountRef.current !== blurCount) {
        return
      }
      // Remembered when it can be: a full storage does not stop the paste
      try {
        localStorage.setItem(
          LAST_KEY,
          JSON.stringify({ collectionId, tabId, boardId, clipId: target.itemId })
        )
      } catch (error) {
        console.error('Failed to remember the clip', error)
      }
      if (isQuickPasteCopyOnly) {
        // Not a form, also when the clip became one in another window meanwhile
        const result = await invoke<string>('quickclip_copy_only', {
          itemId: target.itemId,
          shown: shownOf(target),
        })
        // Not closed as if it was copied
        if (result !== 'ok') {
          console.error('Failed to copy the clip', result)
        } else {
          clearTimeout(copiedTimerRef.current)
          setCopied({ id: target.itemId, done: 'copied' })
          // Seen for a moment before it closes
          isClosingRef.current = isQuickPasteAutoClose
          copiedTimerRef.current = isQuickPasteAutoClose
            ? setTimeout(() => appWindow.destroy(), COPIED_CLOSE_DELAY)
            : setTimeout(() => setCopied(null), COPIED_SHOWN)
        }
      } else {
        // Hidden for the paste: open, this window has the focus and would get it. Without auto close it comes
        // back after the paste.
        const result = await invoke<string>('quickpaste_hide_paste_close', {
          itemId: target.itemId,
          shown: shownOf(target),
          keepOpen: !isQuickPasteAutoClose,
        })
        // Open still: what the paste did. Not pasted, only copied: that, as the message says. A form fills
        // fields or only opens its link, nothing that it pasted.
        const done: Done | null =
          result === 'copied_only'
            ? 'copied'
            : result === 'ok' && !target.isForm
              ? 'pasted'
              : null
        if (!isQuickPasteAutoClose && done) {
          clearTimeout(copiedTimerRef.current)
          setCopied({ id: target.itemId, done })
          copiedTimerRef.current = setTimeout(() => setCopied(null), COPIED_SHOWN)
        }
      }
    } catch (error) {
      console.error('Failed to paste the clip', error)
    } finally {
      isBusyRef.current = false
    }
  }

  const pasteSelected = (target: Item, isClick = false) => {
    if (tab) paste(target, tab.tabId, board?.itemId, isClick)
  }

  const selectTab = (index: number) => {
    const next = Math.min(Math.max(index, 0), tabs.length - 1)
    setTabIndex(next)
    setBoardIndex(tabs[next] ? firstBoardIndex(boardRowsOf(tabs[next].tabId)) : 0)
    setClipIndex(0)
  }

  const selectBoard = (index: number) => {
    setBoardIndex(Math.min(Math.max(index, 0), boardRows.length - 1))
    setClipIndex(0)
  }

  const move = (delta: number, isToEnd = false) => {
    const to = (current: number, length: number) =>
      isToEnd ? (delta < 0 ? 0 : length - 1) : current + delta
    if (column === 0) selectTab(to(tabIndex, tabs.length))
    else if (column === 1) selectBoard(to(boardIndex, boardRows.length))
    else
      setClipIndex(Math.min(Math.max(to(clipIndex, clips.length), 0), clips.length - 1))
  }

  const canGoRight =
    column === 0 ? boardRows.length > 0 : column === 1 ? clips.length > 0 : false

  const openSearch = (letter = '') => {
    setIsShowSearch(true)
    if (letter) setSearchTerm(term => term + letter)
    requestAnimationFrame(() => searchRef.current?.focus())
  }

  const closeSearch = () => {
    setSearchTerm('')
    setIsShowSearch(false)
    searchRef.current?.blur()
  }

  // A result of the search, also the first when there are none yet
  const clampFound = (index: number) => Math.max(0, Math.min(index, found.length - 1))

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      const isInSearch = document.activeElement === searchRef.current
      // An input method begins: the search opens for its words. Not the Enter that ends a composition, also
      // in WebKit on macOS.
      if (event.isComposing || event.keyCode === 229) {
        if (event.key !== 'Enter' && !isInSearch) openSearch()
        return
      }
      const isLetter =
        event.key.length === 1 && !event.ctrlKey && !event.metaKey && !event.altKey

      // As in Quick Paste: clears the search, then hides it, then closes the window
      if (event.key === 'Escape') {
        event.preventDefault()
        if (searchTerm) {
          setSearchTerm('')
        } else if (isShowSearch) {
          closeSearch()
        } else {
          appWindow.destroy()
        }
        return
      }
      if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === 'f') {
        event.preventDefault()
        openSearch()
        return
      }
      // No clips, while they are read or when they cannot be: typing still opens the search, the words wait for
      // the clips. Nothing to move in: Tab, Enter and Space reach the Try Again button.
      if (!data) {
        if (isLetter && event.key !== ' ' && !isInSearch) {
          event.preventDefault()
          openSearch(event.key)
        }
        return
      }
      // Shown from before, not read again: Enter reads them again, as Try Again does. A clip would not run.
      if (status === 'error' && event.key === 'Enter') {
        event.preventDefault()
        if (!event.repeat && !isFetching) refetch()
        return
      }

      if (isSearching) {
        if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
          event.preventDefault()
          const delta = event.key === 'ArrowDown' ? 1 : -1
          setFoundIndex(i => clampFound(i + delta))
        } else if (event.key === 'PageDown' || event.key === 'PageUp') {
          event.preventDefault()
          const delta = event.key === 'PageDown' ? PAGE : -PAGE
          setFoundIndex(i => clampFound(i + delta))
        } else if (event.key === 'Enter') {
          event.preventDefault()
          // Held down: its repeats do not run the clip again
          if (event.repeat) return
          const result = found[foundIndex]
          if (result) paste(result.clip, result.tabId)
        } else if (!isInSearch && isLetter) {
          event.preventDefault()
          openSearch(event.key)
        }
        return
      }

      // Typing opens the search. A space does not: it is no word.
      if (isLetter && event.key !== ' ') {
        if (!isInSearch) {
          event.preventDefault()
          openSearch(event.key)
        }
        return
      }

      switch (event.key) {
        case 'ArrowUp':
        case 'ArrowDown':
          event.preventDefault()
          move(event.key === 'ArrowDown' ? 1 : -1)
          break
        case 'PageUp':
        case 'PageDown':
          event.preventDefault()
          move(event.key === 'PageDown' ? PAGE : -PAGE)
          break
        case 'Home':
        case 'End':
          event.preventDefault()
          move(event.key === 'End' ? 1 : -1, true)
          break
        case 'ArrowRight':
          event.preventDefault()
          if (canGoRight) setColumn(c => (c + 1) as Column)
          break
        case 'ArrowLeft':
          event.preventDefault()
          if (column > 0) setColumn(c => (c - 1) as Column)
          break
        case 'Tab':
          event.preventDefault()
          selectTab(tabIndex + (event.shiftKey ? -1 : 1))
          break
        case 'Enter':
          event.preventDefault()
          // Held down: a repeat does not run the clip that the first press moved to
          if (event.repeat) break
          if (column === 2 && clip) pasteSelected(clip)
          else if (canGoRight) setColumn(c => (c + 1) as Column)
          break
      }
    }
    window.addEventListener('keydown', onKeyDown, true)
    return () => window.removeEventListener('keydown', onKeyDown, true)
  })

  // The selected rows stay in view
  useEffect(() => {
    document
      .querySelectorAll('[data-selected="true"]')
      .forEach(row => row.scrollIntoView({ block: 'nearest' }))
  }, [tabIndex, boardIndex, clipIndex, foundIndex, column, isSearching])

  const boardColor = boardRow?.isPinned ? PINNED_COLOR : board?.color || 'slate'
  const tabColor = tab?.tabColor || 'slate'
  // The tabs and the boards lie on a light shade of the selected tab
  const tabTint = `bg-${tabColor}-100 dark:bg-${tabColor}-950 bg-opacity-70 dark:bg-opacity-60`
  // As Clips Show of the board. The pinned board shows the titles.
  const clipsShow: ClipsShow = boardRow?.isPinned
    ? 'title'
    : getClipsShow(board?.itemOptions)

  // Read out by a screen reader: the item that the arrows selected, which Enter pastes in the clips
  const selectedName = isSearching
    ? found[foundIndex]?.clip.name
    : column === 0
      ? tab?.tabName
      : column === 1
        ? board?.name
        : clip?.name

  // A fixed frame: the search on top, the help at the bottom; only the lists in between scroll
  return (
    <Box className="h-screen overflow-hidden flex flex-col gap-2 p-2 bg-white dark:bg-slate-900 select-none">
      {(isShowSearch || isSearching) && (
        <Box className="flex flex-row bg-slate-100 dark:bg-slate-800 rounded-lg items-center h-[34px] shrink-0">
          <Input
            placeholder={`${tq('Find in clips')}...`}
            type="search"
            autoFocus
            ref={searchRef}
            value={searchTerm}
            onChange={e => setSearchTerm(e.target.value)}
            iconLeft={<Search className="h-4 w-4" />}
            classNameInput="w-full pr-0"
            className="text-md ring-offset-0 bg-slate-100 dark:bg-slate-800 border-0"
          />
        </Box>
      )}

      {!data ? (
        // Empty while the clips are read. Not read, or no collection: said so, with a way to read them again.
        <Box className="flex-1 min-h-0">
          {status !== 'pending' && (
            <Empty>
              {tq('The clips cannot be shown')}
              <button
                type="button"
                autoFocus
                className="ml-2 underline disabled:opacity-50"
                disabled={isFetching}
                onClick={() => refetch()}
              >
                {tq('Try Again')}
              </button>
            </Empty>
          )}
        </Box>
      ) : (
        status === 'error' && (
          // Shown from before, not read again: they are not run, a click reads them again
          <Box className="shrink-0 flex items-center px-1 text-xs text-red-600 dark:text-red-400">
            {tq('The clips could not be read again')}
            <button
              type="button"
              className="ml-2 underline disabled:opacity-50"
              disabled={isFetching}
              onClick={() => refetch()}
            >
              {tq('Try Again')}
            </button>
          </Box>
        )
      )}
      {!data ? null : isSearching ? (
        <Box className="flex-1 min-h-0 flex flex-col">
          <Heading>
            {tq('Found {{count}}', {
              count: `${found.length}${found.length === MAX_FOUND ? '+' : ''}` as never,
            })}
          </Heading>
          <Panel className="bg-slate-200 dark:bg-slate-800 gap-2" label={tq('Clips')}>
            {found.length === 0 ? (
              <Empty>{tq('Nothing found')}</Empty>
            ) : (
              found.map((result, index) => (
                <ClipCard
                  key={result.clip.itemId}
                  clip={result.clip}
                  color={result.color}
                  path={result.path}
                  searchTerm={searchTerm.trim()}
                  searchText={result.text}
                  isSelected={index === foundIndex}
                  isFocused
                  copied={copied?.id === result.clip.itemId ? copied : null}
                  onClick={event => {
                    setFoundIndex(index)
                    // The first click of a double click
                    if (isSingleClickToCopyPasteQuickWindow && event.detail === 1)
                      paste(result.clip, result.tabId, undefined, true)
                  }}
                  onDoubleClick={() => {
                    if (!isSingleClickToCopyPasteQuickWindow)
                      paste(result.clip, result.tabId)
                  }}
                />
              ))
            )}
          </Panel>
        </Box>
      ) : (
        // On a narrow screen the window can be narrower than the columns: they scroll then
        <Box className="flex-1 min-h-0 overflow-x-auto grid gap-2 grid-rows-[minmax(0,1fr)] grid-cols-[minmax(100px,0.6fr)_minmax(150px,1fr)_minmax(200px,1.8fr)]">
          {/* Tabs on their own colors, the selected one full */}
          <Box className="flex flex-col min-h-0">
            <Heading>{data.collection?.title ?? tq('Tabs')}</Heading>
            <Panel className={`${tabTint} gap-1`} label={tq('Tabs')}>
              {tabs.length === 0 ? (
                <Empty>{tq('No tabs')}</Empty>
              ) : (
                tabs.map((t, index) => (
                  <TabRow
                    key={t.tabId}
                    tab={t}
                    isSelected={index === tabIndex}
                    isFocused={column === 0}
                    onClick={() => {
                      setColumn(0)
                      selectTab(index)
                    }}
                  />
                ))
              )}
            </Panel>
          </Box>

          {/* Boards, as the headers of the real ones */}
          <Box className="flex flex-col min-h-0">
            <Heading>{tq('Boards')}</Heading>
            <Panel className={`${tabTint} gap-1`} label={tq('Boards')}>
              {boardRows.length === 0 ? (
                <Empty>{tq('No boards')}</Empty>
              ) : (
                boardRows.map((row, index) => (
                  <BoardCard
                    key={row.board.itemId}
                    row={row}
                    isSelected={index === boardIndex}
                    isFocused={column === 1}
                    onClick={() => {
                      setColumn(1)
                      selectBoard(index)
                    }}
                  />
                ))
              )}
            </Panel>
          </Box>

          {/* The clips, on the color of their board */}
          <Box className="flex flex-col min-h-0">
            <Heading>
              {boardRow?.isPinned ? tq('Pinned') : board?.name || tq('Clips')}
            </Heading>
            <Panel
              className={`${bgColor(
                boardColor,
                '200'
              )} bg-opacity-70 dark:bg-opacity-70 items-start gap-1.5`}
              label={tq('Clips')}
              corner={
                // The key help is hidden: this shows it again, as its switch in User Preferences does. Only while
                // the clips do not scroll, as the arrows would be in the way
                !isQuickClipPasteKeyHelpShown && (
                  <button
                    type="button"
                    tabIndex={-1}
                    data-key-help-show
                    title={tq('Show help panel')}
                    aria-label={tq('Show help panel')}
                    className="absolute right-1 bottom-1 flex items-center justify-center w-5 h-5 rounded-full text-slate-500 dark:text-slate-400 opacity-40 hover:opacity-100 hover:bg-white/60 dark:hover:bg-slate-900/50 transition-opacity"
                    onMouseDown={event => event.preventDefault()}
                    onClick={() => {
                      settingsStore.setState({ isQuickClipPasteKeyHelpShown: true })
                      settingsStore
                        .getState()
                        .setOption('isQuickClipPasteKeyHelpShown', true)
                    }}
                  >
                    <CircleHelp size={14} />
                  </button>
                )
              }
            >
              {clips.length === 0 ? (
                <Empty>{tq('No clips')}</Empty>
              ) : (
                clips.map((c, index) => (
                  <ClipCard
                    key={c.itemId}
                    clip={c}
                    isChip
                    clipsShow={clipsShow}
                    color={colorOf(c, boardRow?.isPinned ? PINNED_COLOR : board?.color)}
                    isSelected={index === clipIndex}
                    isFocused={column === 2}
                    copied={copied?.id === c.itemId ? copied : null}
                    onClick={event => {
                      setColumn(2)
                      setClipIndex(index)
                      // The first click of a double click
                      if (isSingleClickToCopyPasteQuickWindow && event.detail === 1)
                        pasteSelected(c, true)
                    }}
                    onDoubleClick={() => {
                      if (!isSingleClickToCopyPasteQuickWindow) pasteSelected(c)
                    }}
                  />
                ))
              )}
            </Panel>
          </Box>
        </Box>
      )}

      {isQuickClipPasteKeyHelpShown && (
        <div className="shrink-0 flex flex-wrap items-center gap-x-3 gap-y-1 px-0.5 text-[11px] leading-4 text-slate-400 dark:text-slate-500">
          <Hint keys="↑ ↓">{tq('move')}</Hint>
          <Hint keys="← →">{tq('tabs · boards · clips')}</Hint>
          <Hint keys="Tab">{tq('next tab')}</Hint>
          <Hint keys="Enter">
            {!isQuickPasteCopyOnly
              ? tq('paste')
              : // A form is not run with Copy only: its keys would go to the window in front
                (isSearching ? found[foundIndex]?.clip : clip)?.isForm
                ? tq('a form is not copied')
                : tq('copy')}
          </Hint>
          <span>{tq('type to find')}</span>
          <Hint keys="Esc">
            {isSearching ? tq('clear') : isShowSearch ? tq('hide find') : tq('close')}
          </Hint>
          {/* Turns the option off, as its switch in User Preferences does. Keeps the focus where it is, and
              is left out of Tab, which goes to the next tab here */}
          <button
            type="button"
            tabIndex={-1}
            data-key-help-hide
            title={tq('Hide help panel')}
            aria-label={tq('Hide help panel')}
            className="ml-auto p-0.5 rounded text-slate-400 hover:text-slate-600 hover:bg-slate-100 dark:text-slate-500 dark:hover:text-slate-300 dark:hover:bg-slate-800"
            onMouseDown={event => event.preventDefault()}
            onClick={() => {
              settingsStore.setState({ isQuickClipPasteKeyHelpShown: false })
              settingsStore
                .getState()
                .setOption('isQuickClipPasteKeyHelpShown', false)
            }}
          >
            <X size={12} />
          </button>
        </div>
      )}
      <div className="sr-only" aria-live="polite" aria-atomic="true">
        {selectedName ?? ''}
      </div>
    </Box>
  )
}

function Heading({ children }: { children: ReactNode }) {
  return (
    <div className="shrink-0 px-1 mb-1 text-[10px] leading-4 uppercase tracking-wide font-semibold text-slate-400 dark:text-slate-500 truncate">
      {children}
    </div>
  )
}

/** A rounded, colored list that scrolls by itself */
/** corner: a button over the bottom right corner, where the down arrow would be: shown only while the
 * list does not scroll */
function Panel({
  className,
  label,
  corner,
  children,
}: {
  className: string
  label: string
  corner?: ReactNode
  children: ReactNode
}) {
  const listRef = useRef<HTMLDivElement>(null)
  const [canScroll, setCanScroll] = useState({ up: false, down: false })

  // Whether there is more above or below: on scrolling, on a resize of the window and on new items
  const update = () => {
    const list = listRef.current
    if (!list) return
    const up = list.scrollTop > 1
    const down = list.scrollTop + list.clientHeight < list.scrollHeight - 1
    setCanScroll(current =>
      current.up === up && current.down === down ? current : { up, down }
    )
  }

  useEffect(() => {
    const list = listRef.current
    if (!list) return
    const observer = new ResizeObserver(update)
    observer.observe(list)
    return () => observer.disconnect()
  }, [])

  useEffect(update)

  const scrollBy = (direction: 1 | -1) =>
    listRef.current?.scrollBy({
      top: direction * listRef.current.clientHeight * 0.8,
      behavior: 'smooth',
    })

  return (
    <div className="relative flex-1 min-h-0 flex flex-col">
      <div
        ref={listRef}
        role="listbox"
        aria-label={label}
        onScroll={update}
        className={`flex-1 min-h-0 overflow-y-auto scroll-py-2 flex flex-col p-1.5 rounded-lg ${
          canScroll.up || canScroll.down ? 'pr-9' : ''
        } ${className}`}
      >
        {children}
      </div>
      {!canScroll.up && !canScroll.down && corner}
      {canScroll.up && <ScrollArrow isUp onClick={() => scrollBy(-1)} />}
      {canScroll.down && <ScrollArrow onClick={() => scrollBy(1)} />}
    </div>
  )
}

/** Shows that a list has more above or below, and scrolls it */
function ScrollArrow({ isUp = false, onClick }: { isUp?: boolean; onClick: () => void }) {
  const tq = useTexts()
  const Icon = isUp ? ChevronUp : ChevronDown
  return (
    <button
      type="button"
      tabIndex={-1}
      aria-label={isUp ? tq('Scroll up') : tq('Scroll down')}
      data-scroll-arrow={isUp ? 'up' : 'down'}
      onClick={onClick}
      className={`absolute right-2 ${
        isUp ? 'top-2' : 'bottom-2'
      } flex items-center justify-center w-6 h-6 rounded-full bg-white/90 dark:bg-slate-900/80 shadow-sm text-slate-500 dark:text-slate-300 hover:text-slate-800 dark:hover:text-white`}
    >
      <Icon size={16} />
    </button>
  )
}

function Hint({ keys, children }: { keys: string; children: ReactNode }) {
  return (
    <span className="flex items-center gap-1">
      <kbd className="px-1 rounded bg-slate-100 dark:bg-slate-800 text-slate-500 dark:text-slate-400 font-sans text-[10px]">
        {keys}
      </kbd>
      {children}
    </span>
  )
}

/** The ring of the selection: blue in the column that has the keys */
const selectionRing = (isSelected: boolean, isFocused: boolean) =>
  isSelected
    ? isFocused
      ? 'ring-2 ring-blue-400 dark:ring-blue-500'
      : 'ring-1 ring-slate-400/70 dark:ring-slate-500'
    : ''

/** A tab on its own color, as the boards */
const TabRow = memo(function TabRow({
  tab,
  isSelected,
  isFocused,
  onClick,
}: {
  tab: Tabs
  isSelected: boolean
  isFocused: boolean
  onClick: () => void
}) {
  return (
    <div
      role="option"
      aria-selected={isSelected}
      data-selected={isSelected}
      onClick={onClick}
      className={`shrink-0 flex items-center px-2 py-1 rounded-md cursor-pointer text-sm min-w-0 text-slate-800 dark:text-slate-200 ${bgColor(
        tab.tabColor,
        '200'
      )} ${
        isSelected
          ? 'font-medium'
          : 'bg-opacity-50 dark:bg-opacity-40 hover:bg-opacity-80 dark:hover:bg-opacity-70'
      } ${selectionRing(isSelected, isFocused)}`}
    >
      <span className="truncate first-letter:uppercase">{tab.tabName}</span>
    </div>
  )
})

const BoardCard = memo(function BoardCard({
  row,
  isSelected,
  isFocused,
  onClick,
}: {
  row: BoardRow
  isSelected: boolean
  isFocused: boolean
  onClick: () => void
}) {
  const tq = useTexts()
  const { board, depth, clipCount, isPinned } = row
  const color = isPinned ? PINNED_COLOR : board.color || 'slate'
  return (
    <div
      role="option"
      aria-selected={isSelected}
      data-selected={isSelected}
      onClick={onClick}
      style={{ marginLeft: depth * 12 }}
      className={`shrink-0 flex items-center gap-1.5 px-2 py-1 rounded-md cursor-pointer text-sm min-w-0 ${bgColor(
        color,
        '200'
      )} hover:bg-opacity-80 dark:hover:bg-opacity-80 ${selectionRing(
        isSelected,
        isFocused
      )}`}
    >
      {isPinned && (
        <Pin size={12} className="shrink-0 text-orange-600 dark:text-orange-300" />
      )}
      <span className="truncate font-medium text-slate-800 dark:text-slate-200 first-letter:uppercase">
        {isPinned ? tq('Pinned') : board.name || tq('Board')}
      </span>
      <span className="ml-auto shrink-0 min-w-[20px] text-center text-[11px] rounded-full bg-white/60 dark:bg-black/20 text-slate-500 dark:text-slate-300">
        {clipCount}
      </span>
    </div>
  )
})

/**
 * A clip as its board shows it: the title, the title and a line of the content, or the content only. The clip that
 * has the keys shows the other line too; a chosen clip in a column without the keys looks as the others.
 */
const ClipCard = memo(function ClipCard({
  clip,
  color,
  path,
  isChip = false,
  clipsShow = 'title',
  searchTerm = '',
  searchText,
  isSelected,
  isFocused,
  copied = null,
  onClick,
  onDoubleClick,
}: {
  clip: Item
  color: string
  path?: string
  isChip?: boolean
  clipsShow?: ClipsShow
  searchTerm?: string
  searchText?: string
  isSelected: boolean
  isFocused: boolean
  copied?: { done: Done } | null
  onClick: (event: MouseEvent) => void
  onDoubleClick: () => void
}) {
  const tq = useTexts()
  const { t } = useTranslation()
  const title = clip.name ?? ''
  // In the search, its whole text when the words were found in it
  const lines = (searchText ?? getClipContentText(clip) ?? '').split('\n')
  // In the search, the line that has the words found
  const term = searchTerm.toLowerCase()
  const foundLine = term
    ? lines.find(line => line.toLowerCase().includes(term))
    : undefined
  const content =
    (foundLine ? aroundFound(foundLine, term) : shortLine(lines[0])) ||
    (clipKind(clip) && tq(clipKind(clip)))
  const isActive = isSelected && isFocused
  const first =
    (clipsShow === 'content' ? content || title : title || content) || tq('Clip')
  const other = first === title ? content : title
  const second =
    isActive || (first === title && (clipsShow === 'titleAndContent' || foundLine))
      ? other
      : ''
  const show = (text: string) => (term ? highlightMatchedText(text, searchTerm) : text)
  // As on the board: a clip with a border has a thin edge in its color, and a left edge of the width chosen for it
  const borderWidth = Math.min(Math.max(Math.round(clip.borderWidth ?? 0), 0), 5)
  const hasBorderLeft = borderWidth > 0
  return (
    <div
      role="option"
      aria-selected={isSelected}
      data-selected={isSelected}
      onClick={onClick}
      onDoubleClick={onDoubleClick}
      title={
        isChip && !isActive ? [title, content].filter(Boolean).join('\n') : undefined
      }
      className={`shrink-0 flex flex-col min-w-0 px-2 py-1 rounded-md cursor-pointer bg-${color}-50 dark:bg-${color}-950 dark:bg-opacity-80 hover:bg-white dark:hover:bg-opacity-60 ${
        isChip ? 'w-fit max-w-full' : 'w-full'
      } ${
        hasBorderLeft
          ? `border border-${color}-200 dark:border-${color}-900 border-l-[${borderWidth}px] border-l-${color}-400 dark:border-l-${color}-600`
          : ''
      } ${isActive ? selectionRing(true, true) : ''} ${
        // As a copied clip on a board
        !copied
          ? ''
          : copied.done === 'form'
            ? 'ring-1 ring-amber-500 dark:ring-amber-600'
            : 'ring-1 ring-green-600 !bg-green-50 dark:ring-green-700 dark:!bg-green-900'
      }`}
    >
      <div className="flex items-center gap-2 min-w-0">
        <span
          className={`truncate text-sm text-slate-800 dark:text-slate-200 ${
            first === title ? 'font-medium' : ''
          }`}
        >
          {show(first)}
        </span>
        {clip.isMasked && (
          <span className="shrink-0 text-[10px] px-1 rounded-sm bg-slate-200 text-slate-600 dark:bg-slate-700 dark:text-slate-300">
            {tq('Secret')}
          </span>
        )}
        {path && (
          <span className="ml-auto truncate text-[11px] text-slate-400 shrink">
            {path}
          </span>
        )}
        {copied &&
          (copied.done === 'form' ? (
            <span className="shrink-0 rounded-full bg-amber-600 dark:bg-amber-700 text-white px-1.5 py-px text-[10px] font-semibold fade-in-animation">
              {tq('a form is not copied')}
            </span>
          ) : (
            <span className="shrink-0 flex items-center rounded-full bg-green-700 dark:bg-green-800 text-white px-1.5 py-px text-[10px] uppercase font-semibold fade-in-animation">
              <Check size={12} className="mr-0.5" />
              {copied.done === 'pasted'
                ? t('Pasted', { ns: 'common' })
                : t('Copied', { ns: 'common' })}
            </span>
          ))}
      </div>
      {second && second !== first && (
        <span className="truncate text-xs text-slate-500 dark:text-slate-400">
          {show(second)}
        </span>
      )}
    </div>
  )
})

type Done = 'copied' | 'pasted' | 'form'

/** How long a clip shows that it was copied, or not (a form); with auto close on, how long before it closes */
const COPIED_SHOWN = 1500
const COPIED_CLOSE_DELAY = 400

/** The most of a line that a row shows: one row, cut at its end */
const SHOWN_LINE_LENGTH = 300

/** A line no longer than a row shows, so that a long one is not all highlighted */
function shortLine(line: string | undefined) {
  return line && line.length > SHOWN_LINE_LENGTH
    ? line.slice(0, SHOWN_LINE_LENGTH) + '…'
    : line
}

/** A long line from a little before the words found, so that they are in view */
function aroundFound(line: string, term: string) {
  const at = line.toLowerCase().indexOf(term)
  return at > 40 ? '…' + shortLine(line.slice(at - 20)) : shortLine(line)
}

function Empty({ children }: { children: ReactNode }) {
  return (
    <div className="px-2 py-3 text-xs text-slate-500 dark:text-slate-400">{children}</div>
  )
}

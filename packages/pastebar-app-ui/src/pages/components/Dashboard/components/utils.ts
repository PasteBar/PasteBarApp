import {
  Active,
  closestCorners,
  DataRef,
  DroppableContainer,
  getFirstCollision,
  KeyboardCode,
  KeyboardCoordinateGetter,
  Over,
  UniqueIdentifier,
} from '@dnd-kit/core'
import { bbCode } from '~/libs/bbcode'
import { BOARD, CLIP, TAB } from '~/libs/board-constants'
import {
  BookOpenText,
  Contact,
  FileText,
  MessageSquareText,
  NotebookPen,
} from 'lucide-react'

import { maskValue } from '~/lib/utils'

import type { Board, BoardDragData } from './Board'
import type { TabDragData } from './BoardTabs'
import type { Clip, ClipDragData } from './ClipCard'

// Note icon constants and types
export const NOTE_ICON_TYPES = {
  MESSAGE: 'MessageSquareText',
  FILE: 'FileText',
  BOOK: 'BookOpenText',
  CONTACT: 'Contact',
  NOTEBOOK: 'NotebookPen',
} as const

export type NoteIconType = (typeof NOTE_ICON_TYPES)[keyof typeof NOTE_ICON_TYPES]

// Icon component map for memoized note icon retrieval
const iconMap = {
  [NOTE_ICON_TYPES.MESSAGE]: MessageSquareText,
  [NOTE_ICON_TYPES.FILE]: FileText,
  [NOTE_ICON_TYPES.BOOK]: BookOpenText,
  [NOTE_ICON_TYPES.CONTACT]: Contact,
  [NOTE_ICON_TYPES.NOTEBOOK]: NotebookPen,
} as const

export function getNoteIconComponent(iconType: NoteIconType | undefined) {
  return iconMap[iconType || NOTE_ICON_TYPES.MESSAGE] || MessageSquareText
}

const directions: string[] = [
  KeyboardCode.Down,
  KeyboardCode.Right,
  KeyboardCode.Up,
  KeyboardCode.Left,
]

type DraggableData = BoardDragData | ClipDragData | TabDragData

export function hasDraggableData<T extends Active | Over>(
  entry: T | null | undefined
): entry is T & {
  data: DataRef<DraggableData>
} {
  if (!entry) {
    return false
  }

  const data = entry.data.current

  return data?.type === BOARD || data?.type === TAB || data?.type === CLIP ? true : false
}

type ChildItem = {
  id: UniqueIdentifier
  children?: ChildItem[]
}

export const getActiveIdFromPinned = (activeId: UniqueIdentifier) =>
  activeId.toString().split('::pinned')[0]

export function collectChildrenIds(item: {
  id: UniqueIdentifier
  children?: ChildItem[]
}) {
  let ids = [] as UniqueIdentifier[]

  if (item.children && item.children.length > 0) {
    item.children.forEach(child => {
      ids.push(child.id)
      ids = ids.concat(collectChildrenIds(child))
    })
  }

  return ids
}

export const coordinateGetter: KeyboardCoordinateGetter = (
  event,
  { context: { active, droppableRects, droppableContainers, collisionRect } }
) => {
  if (directions.includes(event.code)) {
    event.preventDefault()

    if (!active || !collisionRect) {
      return
    }

    const filteredContainers: DroppableContainer[] = []

    droppableContainers.getEnabled().forEach(entry => {
      if (!entry || entry?.disabled) {
        return
      }

      const rect = droppableRects.get(entry.id)

      if (!rect) {
        return
      }

      const data = entry.data.current

      if (data) {
        const { type, children } = data

        if (
          type === 'Column' &&
          children?.length > 0 &&
          active.data.current?.type !== 'Column'
        ) {
          return
        }
      }

      switch (event.code) {
        case KeyboardCode.Down:
          if (active.data.current?.type === 'Column') {
            return
          }
          if (collisionRect.top < rect.top) {
            // find all droppable areas below
            filteredContainers.push(entry)
          }
          break
        case KeyboardCode.Up:
          if (active.data.current?.type === 'Column') {
            return
          }
          if (collisionRect.top > rect.top) {
            // find all droppable areas above
            filteredContainers.push(entry)
          }
          break
        case KeyboardCode.Left:
          if (collisionRect.left >= rect.left + rect.width) {
            // find all droppable areas to left
            filteredContainers.push(entry)
          }
          break
        case KeyboardCode.Right:
          // find all droppable areas to right
          if (collisionRect.left + collisionRect.width <= rect.left) {
            filteredContainers.push(entry)
          }
          break
      }
    })
    const collisions = closestCorners({
      active,
      collisionRect: collisionRect,
      droppableRects,
      droppableContainers: filteredContainers,
      pointerCoordinates: null,
    })
    const closestId = getFirstCollision(collisions, 'id')

    if (closestId != null) {
      const newDroppable = droppableContainers.get(closestId)
      const newNode = newDroppable?.node.current
      const newRect = newDroppable?.rect.current

      if (newNode && newRect) {
        return {
          x: newRect.left,
          y: newRect.top,
        }
      }
    }
  }

  return undefined
}

export function getValueMorePreviewLines(value: string) {
  if (!value) {
    return value
  }
  // Normalize line breaks to Unix style for consistent processing
  const normalizedValue = value.replace(/\r\n/g, '\n')

  if (normalizedValue.length > 160) {
    const lines = normalizedValue.split('\n').length
    const preview = normalizedValue.substring(0, 160)
    const previewLines = preview.split('\n').length
    const moreLine = lines - previewLines
    return moreLine > 0 ? moreLine : null
  } else {
    return null
  }
}

export function getValuePreview(
  value: string,
  isImageData: boolean = false,
  isLargeView: boolean = false,
  historyPreviewLineLimit?: number | null,
  isHistoryItem?: boolean | undefined
): {
  valuePreview: string
  morePreviewLines: number | null
  morePreviewChars: number | null // This will always be null for non-image data
} {
  if (!value || isLargeView) {
    // For large view or no value, return full value or specific preview for image data
    return {
      valuePreview:
        isImageData && value && value.length > 200
          ? value.substring(0, 200) + '...'
          : value || 'No content',
      morePreviewLines: null,
      morePreviewChars: null,
    }
  }

  // Handle image data separately with simple character truncation
  if (isImageData) {
    if (value.length > 60) {
      return {
        valuePreview: value.substring(0, 60) + '...',
        morePreviewLines: null, // Line count isn't primary for image data preview
        morePreviewChars: value.length - 60,
      }
    } else {
      return {
        valuePreview: value,
        morePreviewLines: null,
        morePreviewChars: null,
      }
    }
  }

  // For non-image data, proceed with line-based truncation
  const MAX_PREVIEW_LINES =
    historyPreviewLineLimit && isHistoryItem && historyPreviewLineLimit > 0
      ? historyPreviewLineLimit
      : 5
  const normalizedValue = value.replace(/\r\n/g, '\n')
  const allLines = normalizedValue.split('\n')

  let previewLinesArray: string[] = []
  let linesTakenCount = 0
  let openCopyTagCount = 0 // Tracks balance of [copy] and [/copy] tags

  if (allLines.length <= MAX_PREVIEW_LINES) {
    // If content is within line limits, no truncation needed by lines
    previewLinesArray = [...allLines]
    // Still, check for unclosed tags in the whole short content
    for (const line of previewLinesArray) {
      openCopyTagCount += (line.match(/\[copy\]/g) || []).length
      openCopyTagCount -= (line.match(/\[\/copy\]/g) || []).length
    }
    openCopyTagCount = Math.max(0, openCopyTagCount)
  } else {
    // Content exceeds max lines, apply careful truncation
    for (let i = 0; i < allLines.length; i++) {
      const currentLine = allLines[i]

      if (linesTakenCount >= MAX_PREVIEW_LINES) {
        if (openCopyTagCount > 0) {
          // If a [copy] tag is open, include the current line hoping it's the closer
          previewLinesArray.push(currentLine)
          linesTakenCount++ // Account for this extra line
          // Update openCopyTagCount based on this newly added line
          openCopyTagCount += (currentLine.match(/\[copy\]/g) || []).length
          openCopyTagCount -= (currentLine.match(/\[\/copy\]/g) || []).length
          openCopyTagCount = Math.max(0, openCopyTagCount)
          // Break after attempting to close the tag to prevent very long previews
          break
        } else {
          // Not inside an open [copy] tag and over limit, safe to break.
          break
        }
      }

      previewLinesArray.push(currentLine)
      linesTakenCount++

      // Update openCopyTagCount based on the line just added
      openCopyTagCount += (currentLine.match(/\[copy\]/g) || []).length
      openCopyTagCount -= (currentLine.match(/\[\/copy\]/g) || []).length
      openCopyTagCount = Math.max(0, openCopyTagCount)
    }
  }

  let finalPreviewText = previewLinesArray.join('\n')
  const calculatedMorePreviewLines = allLines.length - previewLinesArray.length

  // Apply bbCode.closeTags if truncation happened or if tags might be open
  if (calculatedMorePreviewLines > 0 || openCopyTagCount > 0) {
    finalPreviewText = bbCode.closeTags(finalPreviewText)
  }

  return {
    valuePreview: finalPreviewText,
    morePreviewLines: calculatedMorePreviewLines > 0 ? calculatedMorePreviewLines : null,
    morePreviewChars: null, // Character-based truncation is removed for non-image data
  }
}

// Type guard to check if a node is a Board
const isBoard = (node: Board | Clip): node is Board => {
  return (node as Board).isBoard !== undefined && node.type === BOARD
}

// Function to find a board by ID
export const findBoardsById = (
  tree: (Board | Clip)[],
  id: UniqueIdentifier | null
): Board | undefined => {
  const searchTree = (nodes: (Board | Clip)[]): Board | undefined => {
    if (!nodes || !id) {
      return undefined
    }
    for (const node of nodes) {
      if (node.id === id && isBoard(node)) {
        return node
      }
      if (isBoard(node) && node.children) {
        const found = searchTree(node.children)
        if (found) {
          return found
        }
      }
    }
    return undefined
  }

  return searchTree(tree)
}

// Note options parsing and utilities
export interface NoteOptions {
  showIcon?: boolean
  iconType?: NoteIconType
  iconVisibility?: 'always' | 'hover' | 'none'
  iconColor?: string
}

/** On a board: what its closed clips show. `title` is what they always showed */
export type ClipsShow = 'title' | 'titleAndContent' | 'content'

export interface ItemOptions {
  noteOptions?: NoteOptions
  clipsShow?: ClipsShow
}

/** The text a closed clip shows with "Clips Show" of its board: its first lines, masked when it is a secret.
 * None for a clip whose content is not a text to read (forms, templates, commands, requests, images) */
export function getClipContentText(clip: {
  value?: string | null
  isMasked?: boolean
  isForm?: boolean
  isTemplate?: boolean
  isCommand?: boolean
  isWebRequest?: boolean
  isWebScraping?: boolean
  isImage?: boolean
  isImageData?: boolean
  isLink?: boolean
  isCode?: boolean
  hasMaskedWords?: boolean
}): string | null {
  // The card shows three lines: only the start of a long value is read, so that it does not slow the board
  const value = clip.value?.slice(0, 1000).trim()
  if (
    !value ||
    clip.isForm ||
    clip.isTemplate ||
    clip.isCommand ||
    clip.isWebRequest ||
    clip.isWebScraping ||
    clip.isImageData ||
    (clip.isImage && !clip.isLink) ||
    // Saved from history with words of Auto Masking Words: history masks them when it shows the item, but
    // the clip has the words as they are. Its closed card shows only the title, as before.
    clip.hasMaskedWords
  ) {
    return null
  }
  const start = value.split('\n', 3).join('\n').slice(0, 400)
  // Hidden as the open clip hides it. Other tags are left out, but not in code, where [b] can be code
  const shown = clip.isMasked
    ? maskValue(bbCode.remove(start))
    : clip.isCode
      ? start // Code is shown as it is, as in the open clip: [mask] can be a part of it
      : hideMaskedParts(start, true)
  return shown.slice(0, 300)
}

/**
 * The text of a clip that a search looks in, as an open clip shows it: its [mask] and [blank] parts hidden. None for
 * a Secret clip, one with masked words, a form or an image, which are found by their names only.
 */
export function getClipSearchText(clip: {
  value?: string | null
  isMasked?: boolean | null
  hasMaskedWords?: boolean | null
  isForm?: boolean | null
  isImage?: boolean | null
  isImageData?: boolean | null
  isLink?: boolean | null
  isCode?: boolean | null
}): string | null {
  // All of it: a word near the end is found too. Only the line found is shown.
  const value = clip.value
  if (
    !value ||
    clip.isMasked ||
    clip.hasMaskedWords ||
    clip.isForm ||
    clip.isImageData ||
    (clip.isImage && !clip.isLink)
  ) {
    return null
  }
  // Code is searched as it is shown, with its [mask] and [blank] as written
  return clip.isCode ? value : hideMaskedParts(value, true)
}

/** [mask] and [blank] parts of the start of a value, hidden as in the open clip. A part that the start cuts
 * off, before its closing tag, is hidden to the end */
function hideMaskedParts(start: string, isRemovingTags: boolean): string {
  const mask = (part: string) => maskValue(part)
  const blank = (part: string) => part.replace(/\S/g, '█')
  let hidden = start
    .replace(/\[mask\]([\s\S]+?)\[\/mask\]/gi, (_, part: string) => mask(part))
    .replace(/\[blank\]([\s\S]+?)\[\/blank\]/gi, (_, part: string) => blank(part))
  const open = /\[(mask|blank)\]/i.exec(hidden)
  if (open) {
    const rest = hidden.slice(open.index + open[0].length)
    hidden =
      hidden.slice(0, open.index) +
      (open[1].toLowerCase() === 'mask' ? mask(rest) : blank(rest))
  }
  return isRemovingTags ? bbCode.remove(hidden) : hidden
}

/** What the closed clips of a board show, from the options of the board */
export function getClipsShow(itemOptions: string | null | undefined): ClipsShow {
  const { clipsShow } = parseItemOptions(itemOptions)
  return clipsShow === 'titleAndContent' || clipsShow === 'content' ? clipsShow : 'title'
}

/** The choices of Clips Show, with their labels in the contextMenus namespace */
export const CLIPS_SHOW_CHOICES: [ClipsShow, string][] = [
  ['title', 'Title'],
  ['titleAndContent', 'Title and Content'],
  ['content', 'Content Only'],
]

/** The options of a board with this Clips Show. The other options stay; Title, the default, is not saved */
export function withClipsShow(
  itemOptions: string | null | undefined,
  clipsShow: ClipsShow
): string {
  const { clipsShow: _, ...otherOptions } = parseItemOptions(itemOptions)
  return JSON.stringify(
    clipsShow === 'title' ? otherOptions : { ...otherOptions, clipsShow }
  )
}

export function parseItemOptions(itemOptions: string | null | undefined): ItemOptions {
  if (!itemOptions?.trim()) {
    return {}
  }

  try {
    const parsed = JSON.parse(itemOptions)
    // Validate that parsed result is an object and not null
    if (typeof parsed === 'object' && parsed !== null && !Array.isArray(parsed)) {
      return parsed as ItemOptions
    }
    return {}
  } catch (error) {
    // Log error in development for debugging
    if (process.env.NODE_ENV === 'development') {
      console.warn('Failed to parse itemOptions JSON:', error)
    }
    return {}
  }
}

export function getNoteOptions(
  itemOptions: string | null | undefined,
  globalSettings?: { isNoteIconsEnabled?: boolean; defaultNoteIconType?: NoteIconType }
): NoteOptions {
  const parsed = parseItemOptions(itemOptions)
  return {
    showIcon: globalSettings?.isNoteIconsEnabled ?? true,
    iconType: globalSettings?.defaultNoteIconType ?? NOTE_ICON_TYPES.MESSAGE,
    iconVisibility: 'always',
    iconColor: 'text-yellow-600 dark:text-yellow-500',
    ...parsed.noteOptions,
  }
}

export function shouldShowNoteIcon(
  description: string | null | undefined,
  itemOptions: string | null | undefined,
  globalSettings?: { isNoteIconsEnabled?: boolean; defaultNoteIconType?: NoteIconType }
): boolean {
  if (!description?.trim()) {
    return false
  }

  const noteOptions = getNoteOptions(itemOptions, globalSettings)
  return noteOptions.showIcon === true
}

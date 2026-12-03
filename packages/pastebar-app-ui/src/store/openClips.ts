import { UniqueIdentifier } from '@dnd-kit/core'
import { Signal } from '@preact/signals-react'

import { collectionsStore } from './collectionStore'
import { settingsStore } from './settingsStore'
import { openClipIds, openPinnedClipIds } from './signalStore'

function setClipOpen(
  openIds: Signal<UniqueIdentifier[]>,
  clipId: UniqueIdentifier | null | undefined,
  isOpen: boolean
) {
  const otherIds = settingsStore.getState().isMultipleClipsOpenEnabled
    ? openIds.value.filter(id => id !== clipId)
    : []

  openIds.value = isOpen && clipId ? [...otherIds, clipId] : otherIds
}

/**
 * Opens or closes a clip on a board. Opening one closes the others, unless the user allows
 * several open clips.
 */
export const setBoardClipOpen = (
  clipId: UniqueIdentifier | null | undefined,
  isOpen: boolean
) => setClipOpen(openClipIds, clipId, isOpen)

/** The same for the pinned clips panel, which has its own open clips. */
export const setPinnedClipOpen = (
  clipId: UniqueIdentifier | null | undefined,
  isOpen: boolean
) => setClipOpen(openPinnedClipIds, clipId, isOpen)

/** When only one clip can be open: keeps the one that was opened last and still exists. */
export function closeAllButLastClip() {
  const { clipItems } = collectionsStore.getState()

  openClipIds.value = openClipIds.value
    .filter(id => clipItems.some(item => item.itemId === id))
    .slice(-1)
  openPinnedClipIds.value = openPinnedClipIds.value
    .filter(id => clipItems.some(item => item.itemId === id && item.isPinned))
    .slice(-1)
}

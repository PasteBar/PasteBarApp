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

  const keepLast = (
    openIds: Signal<UniqueIdentifier[]>,
    isThere: (item: (typeof clipItems)[number]) => boolean
  ) => {
    const ids = openIds.value
    const idsThere = ids.filter(id =>
      clipItems.some(item => item.itemId === id && isThere(item))
    )
    // Without one in this collection, they can be in another one
    openIds.value = (idsThere.length > 0 ? idsThere : ids).slice(-1)
  }

  keepLast(openClipIds, () => true)
  keepLast(openPinnedClipIds, item => Boolean(item.isPinned))
}

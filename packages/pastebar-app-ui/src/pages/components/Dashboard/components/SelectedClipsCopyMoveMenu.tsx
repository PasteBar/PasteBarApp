import { ReactNode } from 'react'
import { UniqueIdentifier } from '@dnd-kit/core'
import { BOARD } from '~/libs/board-constants'
import createBoardTree from '~/libs/create-board-tree'
import { message } from '@tauri-apps/plugin-dialog'
import { collectionsStoreAtom } from '~/store'
import { useAtomValue } from 'jotai'
import { Copy, Move } from 'lucide-react'
import { useTranslation } from 'react-i18next'

import {
  DropdownMenuItem,
  DropdownMenuSub,
  DropdownMenuSubContent,
  DropdownMenuSubTrigger,
} from '~/components/ui/dropdown-menu'
import { Text } from '~/components/ui'

import { useUpdateMovedClipsInCollection } from '~/hooks/queries/use-collections'
import { useCreateItem, useDuplicateItem } from '~/hooks/queries/use-items'

import { Board } from './Board'
import { Clip } from './ClipCard'

/** Calls render only when it is shown: the content of a submenu is shown only when the submenu opens */
function WhenShown({ render }: { render: () => ReactNode }) {
  return <>{render()}</>
}

type Props = {
  selectedItemIds: UniqueIdentifier[]
  setSelectedItemIds: (ids: UniqueIdentifier[]) => void
}

/**
 * "Copy To ..." and "Move To ..." for the selected clips, as in the menu of one clip (#290): to a tab (its board
 * for moved clips) or to a board. The clips keep the order in which they were selected, at the top of the board.
 */
export function SelectedClipsCopyMoveMenu({ selectedItemIds, setSelectedItemIds }: Props) {
  const { t } = useTranslation()
  const { updateMovedClips } = useUpdateMovedClipsInCollection()
  const { duplicateItem } = useDuplicateItem()
  const { createNewItem } = useCreateItem()
  const { clipItems, tabs, currentTab, setCurrentTab, currentCollectionId } =
    useAtomValue(collectionsStoreAtom)

  const tabLabel = (tabName: string | null | undefined, tabOrderNumber: number) =>
    tabName ? tabName : `${t('Tab', { ns: 'dashboard' })} ${tabOrderNumber + 1}`

  /** The board for moved or copied clips in a tab, made when the tab has none */
  const movedClipsBoardId = async (tabId: string) => {
    if (!currentCollectionId) return null
    const tabBoards = createBoardTree(clipItems, tabId)
    const found = tabBoards.find(
      board => board.name === t('Moved Clips Panel', { ns: 'dashboard' })
    )?.id
    if (found) return found.toString()

    const board = {
      name: t('Moved Clips Panel', { ns: 'dashboard' }),
      isBoard: true,
      tabId,
      color: tabs.find(tab => tab.tabId === tabId)?.tabColor,
      description: t('Panel for moved or copied items from other tabs', { ns: 'dashboard' }),
      parentId: null,
      collectionId: currentCollectionId,
      orderNumber: 0,
    }
    const newBoardId = await createNewItem({ item: board })
    if (!newBoardId) return null
    // It comes first, the other boards after it
    const ordered = [
      newBoardId,
      ...tabBoards.sort((a, b) => a.orderNumber - b.orderNumber).map(b => b.id),
    ]
    updateMovedClips({
      updatedMoveClips: ordered.map((itemId, i) => ({
        itemId,
        parentId: null,
        tabId,
        collectionId: currentCollectionId,
        orderNumber: i,
      })),
    })
    return newBoardId.toString()
  }

  const copyOrMove = async ({
    targetTabId,
    targetBoardId,
    isMove,
  }: {
    targetTabId: UniqueIdentifier
    targetBoardId?: UniqueIdentifier
    isMove: boolean
  }) => {
    // In the order of the selection, and only clips of this collection: the selection stays when another
    // collection is opened, and copying would take clips from the other one
    const ids = selectedItemIds.filter(id =>
      clipItems.some(item => item.itemId === id && item.isClip)
    )
    if (!currentCollectionId || ids.length === 0) {
      setSelectedItemIds([])
      return
    }
    const showError = (err: string) =>
      message(
        t('Errors:::Something went wrong! {{err}} Please try again.', { ns: 'common', err }),
        'Error'
      )
    const tabId = targetTabId.toString()
    let boardId: string | null = null
    try {
      boardId = targetBoardId ? targetBoardId.toString() : await movedClipsBoardId(tabId)
    } catch (e) {
      showError(String(e))
      return
    }
    if (!boardId) return

    const newIds: UniqueIdentifier[] = []
    let notCopied: UniqueIdentifier[] = []
    let error: string | null = null
    if (isMove) {
      newIds.push(...ids)
    } else {
      for (const [i, itemId] of ids.entries()) {
        try {
          const newId = await duplicateItem({
            itemId,
            boardId,
            tabId,
            collectionId: currentCollectionId,
          })
          if (newId) newIds.push(newId)
        } catch (e) {
          // The copies made so far get their order below; the others stay selected
          notCopied = ids.slice(i)
          error = String(e)
          break
        }
      }
    }

    if (newIds.length > 0) {
      saveOrder(tabId, boardId, newIds)
      setCurrentTab(tabId)
    }
    setSelectedItemIds(notCopied)
    if (error) showError(error)
  }

  /** The new or moved clips at the top of the board, the clips that were there after them */
  const saveOrder = (tabId: string, boardId: string, newIds: UniqueIdentifier[]) => {
    if (!currentCollectionId) return
    const others = createBoardTree(clipItems, tabId, boardId)
      .filter(item => !newIds.includes(item.id))
      .sort((a, b) => a.orderNumber - b.orderNumber)
    const updatedMoveClips = [
      ...newIds.map(itemId => ({ itemId, parentId: boardId, tabId })),
      ...others.map(item => ({
        itemId: item.id,
        parentId: item.parentId,
        tabId: item.tabId,
      })),
    ].map((item, i) => ({ ...item, collectionId: currentCollectionId, orderNumber: i }))
    updateMovedClips({ updatedMoveClips })
  }

  const boardName = (board: Board | Clip) => (
    <span className="capitalize !block max-w-md overflow-hidden text-ellipsis whitespace-nowrap">
      {board.name}
    </span>
  )

  /** A board, with its sub-boards one level deep, as in the menu of one clip */
  const renderBoard = (
    board: Board | Clip,
    level: number,
    onSelect: (boardId: UniqueIdentifier) => void
  ): ReactNode => {
    if (
      'isBoard' in board &&
      level < 1 &&
      board.children?.some(b => 'isBoard' in b && b.isBoard)
    ) {
      return (
        <DropdownMenuSub key={board.id}>
          <DropdownMenuSubTrigger onClick={() => onSelect(board.id)}>
            {boardName(board)}
          </DropdownMenuSubTrigger>
          <DropdownMenuSubContent>
            {board.children
              .filter(b => b.type === BOARD)
              .map(subBoard => renderBoard(subBoard, level + 1, onSelect))}
          </DropdownMenuSubContent>
        </DropdownMenuSub>
      )
    }
    return (
      <DropdownMenuItem key={board.id} onSelect={() => onSelect(board.id)}>
        {boardName(board)}
      </DropdownMenuItem>
    )
  }

  const renderBoards = (tabId: string, isMove: boolean) =>
    createBoardTree(clipItems, tabId)
      .sort((a, b) => a.orderNumber - b.orderNumber)
      .map(board =>
        renderBoard(board, 0, boardId =>
          copyOrMove({ targetTabId: tabId, targetBoardId: boardId, isMove })
        )
      )

  const renderTabs = (isMove: boolean) =>
    tabs.map(({ tabId, tabName, tabOrderNumber }) => {
      const label =
        currentTab === tabId ? (
          <Text className="font-semibold capitalize">{tabLabel(tabName, tabOrderNumber)}</Text>
        ) : (
          <span className="capitalize">{tabLabel(tabName, tabOrderNumber)}</span>
        )
      // As for one clip: Copy To > Tab puts the copies on the board for moved clips, and Move To > Tab
      // offers the boards of the tab, or that board when the tab has none
      const hasBoards = clipItems.some(item => item.isBoard && item.tabId === tabId)
      if (!isMove || !hasBoards) {
        return (
          <DropdownMenuItem
            key={tabId}
            onSelect={() => copyOrMove({ targetTabId: tabId, isMove })}
          >
            {label}
          </DropdownMenuItem>
        )
      }
      return (
        <DropdownMenuSub key={tabId}>
          <DropdownMenuSubTrigger>{label}</DropdownMenuSubTrigger>
          <DropdownMenuSubContent>
            <WhenShown render={() => renderBoards(tabId, isMove)} />
          </DropdownMenuSubContent>
        </DropdownMenuSub>
      )
    })

  const hasBoardsInCurrentTab = clipItems.some(
    item => item.isBoard && item.tabId === currentTab
  )

  const renderMenu = (isMove: boolean) => (
    <DropdownMenuSub>
      <DropdownMenuSubTrigger disabled={selectedItemIds.length === 0}>
        {isMove ? <Move className="mr-2 h-4 w-4" /> : <Copy className="mr-2 h-4 w-4" />}
        <Text>
          {isMove ? t('Move To', { ns: 'contextMenus' }) : t('Copy To', { ns: 'contextMenus' })}{' '}
          ...
        </Text>
      </DropdownMenuSubTrigger>
      <DropdownMenuSubContent>
        <DropdownMenuSub>
          <DropdownMenuSubTrigger>
            {t('CopyTo:::Tab', { ns: 'contextMenus' })}...
          </DropdownMenuSubTrigger>
          <DropdownMenuSubContent>
            <WhenShown render={() => renderTabs(isMove)} />
          </DropdownMenuSubContent>
        </DropdownMenuSub>
        {hasBoardsInCurrentTab && (
          <DropdownMenuSub>
            <DropdownMenuSubTrigger>
              {t('CopyTo:::Board', { ns: 'contextMenus' })}...
            </DropdownMenuSubTrigger>
            <DropdownMenuSubContent>
              <WhenShown render={() => renderBoards(currentTab.toString(), isMove)} />
            </DropdownMenuSubContent>
          </DropdownMenuSub>
        )}
      </DropdownMenuSubContent>
    </DropdownMenuSub>
  )

  return (
    <>
      {renderMenu(false)}
      {renderMenu(true)}
    </>
  )
}

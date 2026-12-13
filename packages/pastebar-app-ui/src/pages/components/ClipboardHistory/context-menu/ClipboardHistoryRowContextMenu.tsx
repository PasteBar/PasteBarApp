import { Dispatch, SetStateAction, useEffect, useRef, useState } from 'react'
import { UniqueIdentifier } from '@dnd-kit/core'
import { useQueryClient } from '@tanstack/react-query'
import { invoke } from '@tauri-apps/api/core'
import { emit } from '@tauri-apps/api/event'
import { message } from '@tauri-apps/plugin-dialog'
import { nextDeleteStep } from '~/libs/delete-question'
import {
  clipboardHistoryStoreAtom,
  createClipHistoryItemIds,
  createMenuItemFromHistoryId,
  DEFAULT_SPECIAL_PASTE_CATEGORIES,
  hasDashboardItemCreate,
  isCreatingMenuItem,
  isKeyAltPressed,
  settingsStore,
  settingsStoreAtom,
} from '~/store'
import { useAtomValue } from 'jotai'
import {
  ArrowDownToLine,
  CheckSquare,
  ClipboardPaste,
  ClipboardX,
  EqualNot,
  Expand,
  GalleryVertical,
  ListFilter,
  MenuSquare,
  MinusSquare,
  PanelTop,
  Pin,
  PinOff,
  Settings,
  Shrink,
  SquareAsterisk,
  Star,
  StarOff,
} from 'lucide-react'
import { useTranslation } from 'react-i18next'
import { useNavigate } from 'react-router-dom'

import { TRANSFORM_CATEGORIES, type TransformCategory } from '~/lib/text-transforms'
import { ensureUrlPrefix } from '~/lib/utils'

import {
  Badge,
  Box,
  ContextMenuCheckboxItem,
  ContextMenuContent,
  ContextMenuItem,
  ContextMenuPortal,
  ContextMenuSeparator,
  ContextMenuSub,
  ContextMenuSubContent,
  ContextMenuSubTrigger,
  Flex,
  Text,
} from '~/components/ui'

import {
  useDeleteClipboardHistoryByIds,
  usePinnedClipboardHistoryByIds,
  useUpdateClipboardHistoryById,
} from '~/hooks/queries/use-history-items'
import { useSignal } from '~/hooks/use-signal'
import { useSpecialCopyPasteHistoryItem } from '~/hooks/use-special-copypaste-history-item'

import { LinkMetadata } from '~/types/history'
import { CreateDashboardItemType } from '~/types/menu'

interface ClipboardHistoryRowContextMenuProps {
  historyId: UniqueIdentifier
  value: string | null
  arrLinks: string[]
  isImage: boolean
  isText: boolean
  copiedFromApp?: string | null
  isMasked: boolean
  isImageData: boolean
  isMp3: boolean | undefined
  hasLinkCard: boolean | undefined | string | null
  isSelected: boolean
  isLargeView: boolean
  isPinned: boolean
  isFavorite: boolean
  detectedLanguage: string | null
  setLargeViewItemId: (historyId: UniqueIdentifier | null) => void
  setSavingItem: (historyId: UniqueIdentifier | null) => void
  invalidateClipboardHistoryQuery?: () => void
  generateLinkMetaData?: (
    historyId: UniqueIdentifier,
    url: string
  ) => Promise<LinkMetadata | void>
  removeLinkMetaData?: (historyId: UniqueIdentifier) => Promise<void>
  setSelectHistoryItem: (id: UniqueIdentifier) => void
  setSelectedHistoryItems?: (ids: UniqueIdentifier[]) => void
  selectedHistoryItems?: UniqueIdentifier[]
  onCopyPaste: (id: UniqueIdentifier, delay?: number) => void
  setHistoryFilters?: Dispatch<SetStateAction<string[]>>
  setAppFilters?: Dispatch<SetStateAction<string[]>>
  onDeleteConfirmationChange?: (
    historyId: UniqueIdentifier | null,
    isMultiSelect?: boolean
  ) => void
}

export default function ClipboardHistoryRowContextMenu({
  historyId,
  value,
  copiedFromApp,
  arrLinks,
  isImage,
  isText,
  isMp3,
  isImageData,
  isLargeView,
  isMasked,
  isPinned,
  isFavorite,
  detectedLanguage,
  invalidateClipboardHistoryQuery = () => {},
  generateLinkMetaData = () => Promise.resolve(),
  removeLinkMetaData = () => Promise.resolve(),
  setHistoryFilters = () => {},
  setAppFilters = () => {},
  setSelectedHistoryItems = () => {},
  isSelected,
  hasLinkCard,
  setSavingItem,
  setLargeViewItemId,
  setSelectHistoryItem,
  selectedHistoryItems,
  onCopyPaste,
  onDeleteConfirmationChange = () => {},
}: ClipboardHistoryRowContextMenuProps) {
  const { t } = useTranslation()
  const navigate = useNavigate()
  const queryClient = useQueryClient()
  const { maskShownClipboardHistory } = useAtomValue(clipboardHistoryStoreAtom)
  const {
    copyPasteDelay,
    isPasteHidesPasteBar,
    setCopyPasteDelay,
    historyDetectLanguagesEnabledList,
    setIsExclusionAppListEnabled,
    addToHistoryExclusionAppList,
    enabledSpecialPasteOperations,
    specialPasteCategoriesOrder,
    isSpecialCopyPasteHistoryEnabled,
    isSecretAppListEnabled,
    historySecretAppList,
  } = useAtomValue(settingsStoreAtom)
  // The app is in the Secret Apps List, which is on: its copies are saved as Secret. Matched as the clipboard
  // monitor does: the lines without their spaces, in any case, and the name of the app as it is.
  const isSecretApp =
    !!copiedFromApp &&
    isSecretAppListEnabled &&
    historySecretAppList
      .split('\n')
      .some(line => line.trim().toLowerCase() === copiedFromApp.toLowerCase())

  const [specialActionInProgress, setSpecialActionInProgress] = useState<string | null>(
    null
  )
  const deleteTimerRef = useRef<NodeJS.Timeout | null>(null)

  // Moved hook declarations before useHotkeys to resolve TS errors
  const { updateClipboardHistoryById } = useUpdateClipboardHistoryById()

  // PasteBar masks a Secret item before showing it: the history, the search results and the tray menu are made
  // again. Not in a callback of the mutation, which is left out when the menu is gone before it is saved.
  const updateMasked = async (isMaskedNow: boolean) => {
    try {
      // The backend tells every window and the tray menu once it is saved, also when this window is closed
      // meanwhile
      const result = await invoke('set_clipboard_history_masked', {
        historyId,
        isMasked: isMaskedNow,
      })
      if (result !== 'ok') {
        console.error('Failed to mask the history item', result)
        return
      }
      // Here at once, also in older rows and the found ones. The saved change, told to every window, fetches
      // the lists again.
      if (isMaskedNow) {
        maskShownClipboardHistory(historyId)
      }
    } catch (error) {
      console.error('Failed to mask the history item', error)
    }
  }
  // Text, links and code can be masked. An image shows itself, also when it is Secret.
  const canMask =
    isMasked ||
    ((!isImage || arrLinks?.length > 0) &&
      (isText || arrLinks?.length > 0 || !!detectedLanguage))
  const { deleteClipboardHistoryByIds } = useDeleteClipboardHistoryByIds()
  const { pinnedClipboardHistoryByIds } = usePinnedClipboardHistoryByIds()

  // Track pending delete ID for two-step deletion
  const [pendingDeleteId, setPendingDeleteId] = useState<UniqueIdentifier | null>(null)

  // Cleanup timer on unmount
  useEffect(() => {
    return () => {
      if (deleteTimerRef.current) {
        clearTimeout(deleteTimerRef.current)
        deleteTimerRef.current = null
      }
    }
  }, [])

  const { specialCopy, specialPaste } = useSpecialCopyPasteHistoryItem()
  // As the paste hook decides: it pastes at once, without the delay
  const isPasteHidingPasteBar =
    isPasteHidesPasteBar && (window.isMainWindow || window.isHistoryWindow)

  // Ensure we always have an array of categories
  const categoriesOrder = specialPasteCategoriesOrder || [
    ...DEFAULT_SPECIAL_PASTE_CATEGORIES,
  ]

  // Filter categories to only include those with enabled transforms
  const categoriesWithTransforms = categoriesOrder
    .map(categoryId => TRANSFORM_CATEGORIES.find(c => c.id === categoryId))
    .filter((category): category is TransformCategory => {
      if (!category || !categoriesOrder.includes(category.id)) return false

      // Check if category has any enabled transforms
      if (category.subcategories) {
        // For categories with subcategories, check if any subcategory has enabled transforms
        const hasEnabledSubcategories = category.subcategories.some(subcategory =>
          subcategory.transforms.some(transform =>
            enabledSpecialPasteOperations.includes(transform.id)
          )
        )
        return hasEnabledSubcategories
      } else {
        // For categories with transforms, check if any transform is enabled
        const enabledTransforms =
          category.transforms?.filter(transform =>
            enabledSpecialPasteOperations.includes(transform.id)
          ) || []
        return enabledTransforms.length > 0
      }
    })

  const hasEnabledCategories = categoriesWithTransforms.length > 0

  const errorMessage = (err: string) => {
    message(
      t('Errors:::Something went wrong! {{err}} Please try again.', {
        ns: 'common',
        err,
      }),
      'Error'
    )
  }

  if (historyId == null) {
    return null
  }

  return (
    <ContextMenuPortal>
      <ContextMenuContent
        className="max-w-[210px]"
        onInteractOutside={e => {
          // Prevent closing on interaction outside during deletion confirmation
          if (pendingDeleteId) {
            e.preventDefault()
          }
        }}
        onEscapeKeyDown={e => {
          // Allow escape to close even during confirmation
          setPendingDeleteId(null)
        }}
        onKeyDown={e => {
          // Handle Delete/Backspace keys
          if (e.key === 'Delete' || e.key === 'Backspace') {
            e.preventDefault()
            e.stopPropagation()

            const isMulti = isSelected && (selectedHistoryItems?.length ?? 0) > 1
            const step = nextDeleteStep({
              isAsked: pendingDeleteId === (isMulti ? 'multi' : historyId),
              isHistory: true,
            })
            if (step === 'ignore') {
              return
            }

            if (isSelected && selectedHistoryItems && selectedHistoryItems.length > 1) {
              // Multi-select delete
              if (step === 'delete') {
                // Confirm multi-delete
                deleteClipboardHistoryByIds({ historyIds: selectedHistoryItems })
                setTimeout(() => {
                  setSelectedHistoryItems([])
                }, 400)
                setPendingDeleteId(null)
                if (deleteTimerRef.current) {
                  clearTimeout(deleteTimerRef.current)
                }
              } else {
                // Start multi-delete confirmation
                setPendingDeleteId('multi')
                onDeleteConfirmationChange?.(null, true)
                deleteTimerRef.current = setTimeout(() => {
                  setPendingDeleteId(null)
                  onDeleteConfirmationChange?.(null, false)
                }, 3000)
              }
            } else {
              // Single delete
              if (step === 'delete') {
                // Confirm single delete
                deleteClipboardHistoryByIds({ historyIds: [historyId] })
                setPendingDeleteId(null)
                if (deleteTimerRef.current) {
                  clearTimeout(deleteTimerRef.current)
                }
              } else {
                // Start single delete confirmation
                setPendingDeleteId(historyId)
                onDeleteConfirmationChange?.(historyId, false)
                deleteTimerRef.current = setTimeout(() => {
                  setPendingDeleteId(null)
                  onDeleteConfirmationChange?.(null, false)
                }, 3000)
              }
            }
          }
        }}
      >
        <ContextMenuItem
          onClick={() => {
            setSelectHistoryItem(historyId)
          }}
        >
          {isSelected ? (
            <>
              {t('Deselect', { ns: 'contextMenus' })}
              <div className="ml-auto">
                <MinusSquare size={15} />
              </div>
            </>
          ) : (
            <>
              {t('Select', { ns: 'contextMenus' })}
              <div className="ml-auto">
                <CheckSquare size={15} />
              </div>
            </>
          )}
        </ContextMenuItem>

        <ContextMenuItem
          onClick={() => {
            onCopyPaste(historyId)
          }}
        >
          {t('Copy & Paste', { ns: 'contextMenus' })}
          <Flex className="ml-auto">
            <Flex className="text-gray-800 relative">
              <Box className="py-0 px-2 font-normal pr-2">
                <Text className="text-xs text-gray-400/80">
                  {copyPasteDelay > 0 && !isPasteHidingPasteBar
                    ? `delay ${copyPasteDelay}s`
                    : 'no delay'}
                </Text>
              </Box>
            </Flex>
            <ClipboardPaste size={15} />
          </Flex>
        </ContextMenuItem>
        <ContextMenuSub>
          <ContextMenuSubTrigger>
            {t('Paste Delay', { ns: 'contextMenus' })} ...
          </ContextMenuSubTrigger>
          <ContextMenuSubContent>
            <ContextMenuCheckboxItem
              checked={copyPasteDelay === 1}
              onSelect={() => {
                setCopyPasteDelay(1)
                onCopyPaste(historyId, 1)
              }}
            >
              <Text>1 {t('second', { ns: 'common' })}</Text>
            </ContextMenuCheckboxItem>
            <ContextMenuCheckboxItem
              checked={copyPasteDelay === 2}
              onSelect={() => {
                setCopyPasteDelay(2)
                onCopyPaste(historyId, 2)
              }}
            >
              <Text>2 {t('seconds', { ns: 'common' })}</Text>
            </ContextMenuCheckboxItem>
            <ContextMenuCheckboxItem
              checked={copyPasteDelay === 3}
              onSelect={() => {
                setCopyPasteDelay(3)
                onCopyPaste(historyId, 3)
              }}
            >
              <Text>3 {t('seconds', { ns: 'common' })}</Text>
            </ContextMenuCheckboxItem>
            <ContextMenuCheckboxItem
              checked={copyPasteDelay === 4}
              onSelect={() => {
                setCopyPasteDelay(4)
                onCopyPaste(historyId, 4)
              }}
            >
              <Text>4 {t('seconds', { ns: 'common' })}</Text>
            </ContextMenuCheckboxItem>
            <ContextMenuCheckboxItem
              checked={copyPasteDelay === 5}
              onSelect={() => {
                setCopyPasteDelay(5)
                onCopyPaste(historyId, 5)
              }}
            >
              <Text>5 {t('seconds', { ns: 'common' })}</Text>
            </ContextMenuCheckboxItem>
          </ContextMenuSubContent>
        </ContextMenuSub>

        {/* Special Copy/Paste submenu - only show for text items when enabled */}
        {/* Not for a secret: its value here is masked */}
        {isSpecialCopyPasteHistoryEnabled && !isImage && value && !isMasked && (
          <>
            <ContextMenuSub>
              <ContextMenuSubTrigger>
                {isKeyAltPressed.value
                  ? t('Special Paste', { ns: 'specialCopyPaste' })
                  : t('Special Copy', { ns: 'specialCopyPaste' })}
              </ContextMenuSubTrigger>
              <ContextMenuSubContent className="w-48">
                {categoriesWithTransforms.map(category => {
                  // Handle categories with subcategories (like Format Converter)
                  if (category.subcategories) {
                    const enabledSubcategories = category.subcategories.filter(
                      subcategory =>
                        subcategory.transforms.some(transform =>
                          enabledSpecialPasteOperations.includes(transform.id)
                        )
                    )

                    return (
                      <ContextMenuSub key={category.id}>
                        <ContextMenuSubTrigger>
                          {t(category.label, {
                            ns: 'specialCopyPaste',
                          })}
                        </ContextMenuSubTrigger>
                        <ContextMenuSubContent className="w-48">
                          {enabledSubcategories.map(subcategory => {
                            const enabledTransforms = subcategory.transforms.filter(
                              transform =>
                                enabledSpecialPasteOperations.includes(transform.id)
                            )

                            return (
                              <ContextMenuSub key={subcategory.id}>
                                <ContextMenuSubTrigger>
                                  {t(subcategory.label, {
                                    ns: 'specialCopyPaste',
                                  })}
                                </ContextMenuSubTrigger>
                                <ContextMenuSubContent className="w-44">
                                  {enabledTransforms.map(transform => (
                                    <ContextMenuItem
                                      key={transform.id}
                                      disabled={specialActionInProgress === transform.id}
                                      onClick={async () => {
                                        setSpecialActionInProgress(transform.id)
                                        try {
                                          if (isKeyAltPressed.value) {
                                            await specialPaste(
                                              historyId,
                                              value,
                                              transform.id
                                            )
                                          } else {
                                            await specialCopy(
                                              historyId,
                                              value,
                                              transform.id
                                            )
                                          }
                                          setSpecialActionInProgress(null)
                                        } catch (error) {
                                          console.error(
                                            'Special copy/paste failed:',
                                            error
                                          )
                                          setSpecialActionInProgress(null)
                                        }
                                      }}
                                    >
                                      {t(transform.label, {
                                        ns: 'specialCopyPaste',
                                      })}
                                      {specialActionInProgress === transform.id && (
                                        <div className="ml-auto">
                                          <Text className="text-xs text-muted-foreground">
                                            ...
                                          </Text>
                                        </div>
                                      )}
                                    </ContextMenuItem>
                                  ))}
                                </ContextMenuSubContent>
                              </ContextMenuSub>
                            )
                          })}
                        </ContextMenuSubContent>
                      </ContextMenuSub>
                    )
                  } else {
                    // Handle categories with direct transforms
                    const enabledTransforms =
                      category.transforms?.filter(transform =>
                        enabledSpecialPasteOperations.includes(transform.id)
                      ) || []

                    return (
                      <ContextMenuSub key={category.id}>
                        <ContextMenuSubTrigger>
                          {t(category.label, {
                            ns: 'specialCopyPaste',
                          })}
                        </ContextMenuSubTrigger>
                        <ContextMenuSubContent className="w-44">
                          {enabledTransforms.map(transform => (
                            <ContextMenuItem
                              key={transform.id}
                              disabled={specialActionInProgress === transform.id}
                              onClick={async () => {
                                setSpecialActionInProgress(transform.id)
                                try {
                                  if (isKeyAltPressed.value) {
                                    await specialPaste(historyId, value, transform.id)
                                  } else {
                                    await specialCopy(historyId, value, transform.id)
                                  }
                                  setSpecialActionInProgress(null)
                                } catch (error) {
                                  console.error('Special copy/paste failed:', error)
                                  setSpecialActionInProgress(null)
                                }
                              }}
                            >
                              {t(transform.label, {
                                ns: 'specialCopyPaste',
                              })}
                              {specialActionInProgress === transform.id && (
                                <div className="ml-auto">
                                  <Text className="text-xs text-muted-foreground">
                                    ...
                                  </Text>
                                </div>
                              )}
                            </ContextMenuItem>
                          ))}
                        </ContextMenuSubContent>
                      </ContextMenuSub>
                    )
                  }
                })}
                {hasEnabledCategories && <ContextMenuSeparator />}
                <ContextMenuItem
                  onClick={() => {
                    navigate('/app-settings/history#specialCopyPasteHistory', {
                      replace: true,
                    })
                  }}
                >
                  {t('Special Settings', { ns: 'specialCopyPaste' })}
                  <div className="ml-auto">
                    <Settings size={15} />
                  </div>
                </ContextMenuItem>
              </ContextMenuSubContent>
            </ContextMenuSub>
          </>
        )}

        <ContextMenuSeparator />
        <ContextMenuItem
          onClick={() => {
            setLargeViewItemId(isLargeView ? null : historyId)
          }}
        >
          {isLargeView
            ? t('Close', { ns: 'contextMenus' })
            : t('View', { ns: 'contextMenus' })}
          <div className="ml-auto">
            {isLargeView ? <Shrink size={15} /> : <Expand size={15} />}
          </div>
        </ContextMenuItem>
        <ContextMenuSeparator />

        {arrLinks?.length > 0 && (
          <>
            {arrLinks[0] === value && !isImage && !hasLinkCard && !isMasked && (
              <ContextMenuItem
                onClick={async () => {
                  await generateLinkMetaData(historyId, ensureUrlPrefix(arrLinks[0]))
                  invalidateClipboardHistoryQuery()
                }}
              >
                {t('Add Link Card', { ns: 'contextMenus' })}
                <div className="ml-auto">
                  <PanelTop size={15} />
                </div>
              </ContextMenuItem>
            )}
            {hasLinkCard && (
              <ContextMenuItem
                onClick={async () => {
                  await removeLinkMetaData(historyId)
                  invalidateClipboardHistoryQuery()
                }}
              >
                {t('Remove Link Card', { ns: 'contextMenus' })}
                <div className="ml-auto">
                  <PanelTop size={15} />
                </div>
              </ContextMenuItem>
            )}
          </>
        )}

        <ContextMenuItem
          onClick={async () => {
            await pinnedClipboardHistoryByIds({
              historyIds: [historyId],
              isPinned: !Boolean(isPinned),
            })
            await queryClient.invalidateQueries({
              queryKey: ['find_clipboard_histories_by_value_or_filters'],
            })
          }}
        >
          {isPinned
            ? t('UnPin', { ns: 'contextMenus' })
            : t('Pin', { ns: 'contextMenus' })}
          <div className="ml-auto">
            {isPinned ? <PinOff size={15} /> : <Pin size={15} />}
          </div>
        </ContextMenuItem>
        <ContextMenuItem
          onClick={async () => {
            const nextFavorite = !Boolean(isFavorite)
            await updateClipboardHistoryById({
              historyId,
              updatedData: { isFavorite: nextFavorite, historyId },
            })
            await queryClient.invalidateQueries({
              queryKey: ['find_clipboard_histories_by_value_or_filters'],
            })
          }}
        >
          {isFavorite
            ? t('Remove Star', { ns: 'contextMenus' })
            : t('Star', { ns: 'contextMenus' })}
          <div className="ml-auto">
            {isFavorite ? <StarOff size={15} /> : <Star size={15} />}
          </div>
        </ContextMenuItem>

        <ContextMenuSeparator />

        <ContextMenuSub>
          <ContextMenuSubTrigger>
            {t('Add to', { ns: 'contextMenus' })} ...
          </ContextMenuSubTrigger>
          <ContextMenuSubContent className="w-28">
            <ContextMenuItem
              onClick={() => {
                hasDashboardItemCreate.value = CreateDashboardItemType.CLIP
                createClipHistoryItemIds.value = [historyId]
              }}
            >
              {t('AddTo:::Clip on Board', { ns: 'contextMenus' })}
              <div className="ml-auto">
                <GalleryVertical size={15} />
              </div>
            </ContextMenuItem>
            <ContextMenuItem
              onClick={() => {
                if (window.isMainWindow) {
                  navigate('/menu', { replace: true })
                } else {
                  emit('navigate-main', {
                    location: '/menu',
                    isSetFocus: true,
                  })
                }
                setTimeout(() => {
                  createMenuItemFromHistoryId.value = historyId.toString()
                  isCreatingMenuItem.value = true
                }, 300)
              }}
            >
              {t('AddTo:::Paste Menu', { ns: 'contextMenus' })}
              <div className="ml-auto">
                <MenuSquare size={15} />
              </div>
            </ContextMenuItem>
          </ContextMenuSubContent>
        </ContextMenuSub>

        {copiedFromApp && (
          <ContextMenuSub>
            <ContextMenuSubTrigger>{copiedFromApp} ...</ContextMenuSubTrigger>
            <ContextMenuSubContent>
              {/* The large view has no filters */}
              {!isLargeView && (
                <ContextMenuItem
                  onClick={() => {
                    setAppFilters([copiedFromApp])
                    setHistoryFilters(['source'])
                  }}
                >
                  {t('AddTo:::Add to Filter by Source', { ns: 'contextMenus' })}
                  <div className="ml-auto pl-2">
                    <ListFilter size={15} />
                  </div>
                </ContextMenuItem>
              )}
              <ContextMenuItem
                onClick={() => {
                  addToHistoryExclusionAppList(copiedFromApp)
                  setIsExclusionAppListEnabled(true)
                  deleteClipboardHistoryByIds({ historyIds: [historyId] })
                }}
              >
                {t('AddTo:::Add to Exclude and Delete', { ns: 'contextMenus' })}
                <div className="ml-auto pl-2">
                  <ClipboardX size={15} />
                </div>
              </ContextMenuItem>
              {isSecretApp && (
                <ContextMenuItem
                  onClick={async () => {
                    // Its next copies are no longer Secret. Items that are masked stay masked. Removed from the
                    // list as it is saved, in one step. The backend tells every window, this one too, in the order
                    // of the saves: an app that another window adds meanwhile stays shown.
                    try {
                      await invoke<string>('remove_from_secret_app_list', {
                        appName: copiedFromApp,
                      })
                    } catch (error) {
                      console.error(
                        'Failed to remove the app from the Secret Apps List',
                        error
                      )
                    }
                  }}
                >
                  {t('AddTo:::Remove from Secret Apps', { ns: 'contextMenus' })}
                  <div className="ml-auto pl-2">
                    <MinusSquare size={15} />
                  </div>
                </ContextMenuItem>
              )}
              {!isSecretApp && canMask && (
                <ContextMenuItem
                  onClick={async () => {
                    // Its next copies are saved as Secret, and this item is masked now: both in the backend,
                    // also when this window is closed meanwhile. Added to the list as it is saved, in one step:
                    // an app that another window adds at the same time stays in it. The list is saved first:
                    // masked only when its next copies will be Secret too. Not saved, it stays as it is, which
                    // shows that it did not work. Every window is told that it is masked, this one too.
                    let list: string
                    try {
                      const added = await invoke<{ list: string; isMasked: boolean }>(
                        'add_to_secret_app_list',
                        {
                          appName: copiedFromApp,
                          historyId: isMasked ? null : historyId,
                        }
                      )
                      list = added.list
                      // The list is saved and shown also when the item could not be masked, deleted meanwhile
                      if (!added.isMasked) {
                        console.error('Failed to mask the history item', historyId)
                      }
                    } catch (error) {
                      console.error(
                        'Failed to add the app to the Secret Apps List',
                        error
                      )
                      return
                    }
                    // Shown so here at once. The backend tells the other windows, also when this one is
                    // closed meanwhile.
                    settingsStore.setState({
                      historySecretAppList: list,
                      isSecretAppListEnabled: true,
                    })
                  }}
                >
                  {t('AddTo:::Add to Secret Apps and Mask', { ns: 'contextMenus' })}
                  <div className="ml-auto pl-2">
                    <SquareAsterisk size={15} />
                  </div>
                </ContextMenuItem>
              )}
            </ContextMenuSubContent>
          </ContextMenuSub>
        )}

        <ContextMenuSeparator />
        {/* Text, links and code can be masked and unmasked: they can be saved as a secret when copied */}
        {canMask && (
          <>
            <ContextMenuItem
              onClick={() => {
                updateMasked(!Boolean(isMasked))
              }}
            >
              {isMasked
                ? t('Unmask Secret', { ns: 'contextMenus' })
                : t('Mask Secret', { ns: 'contextMenus' })}
              <div className="ml-auto">
                <SquareAsterisk size={15} />
              </div>
            </ContextMenuItem>
            <ContextMenuSeparator />
          </>
        )}
        {detectedLanguage && (
          <>
            <ContextMenuSub>
              <ContextMenuSubTrigger>
                {t('Detected Language', { ns: 'contextMenus' })} ...
              </ContextMenuSubTrigger>
              <ContextMenuSubContent>
                {historyDetectLanguagesEnabledList.map(lang => (
                  <ContextMenuCheckboxItem
                    key={lang}
                    checked={detectedLanguage === lang}
                    onSelect={() => {
                      updateClipboardHistoryById({
                        historyId,
                        updatedData: { detectedLanguage: lang, isCode: true, historyId },
                      })
                    }}
                  >
                    <Text>{lang}</Text>
                  </ContextMenuCheckboxItem>
                ))}
                <ContextMenuSeparator />
                <ContextMenuItem
                  onSelect={() => {
                    updateClipboardHistoryById({
                      historyId,
                      updatedData: { isCode: false, isText: true, historyId },
                    })
                  }}
                >
                  <EqualNot size={16} className="mr-2" />
                  <Text>{t('not a code', { ns: 'contextMenus' })}</Text>
                </ContextMenuItem>
              </ContextMenuSubContent>
            </ContextMenuSub>
            <ContextMenuSeparator />
          </>
        )}

        {(isImage || isImageData) && (
          <ContextMenuItem
            onClick={() => {
              invoke('save_to_file_history_item', { historyId, asImage: true })
                .then(res => {
                  if (res === 'saved') {
                    setSavingItem(historyId)
                    setTimeout(() => {
                      setSavingItem(null)
                    }, 1600)
                  } else if (res !== 'cancel') {
                    errorMessage(t('Errors:::Cant save image file', { ns: 'common' }))
                    console.error(
                      t('Errors:::Failed to save image file', { ns: 'common' }),
                      res
                    )
                  }
                })
                .catch(() => {
                  errorMessage(t('Errors:::Cant save image file', { ns: 'common' }))
                })
            }}
          >
            {t('Save as Image File', { ns: 'contextMenus' })}
            <div className="ml-auto pl-2">
              <ArrowDownToLine size={15} />
            </div>
          </ContextMenuItem>
        )}
        {isMp3 ? (
          <ContextMenuItem
            onClick={() => {
              invoke('save_to_file_history_item', { historyId, asMp3: true })
                .then(res => {
                  if (res === 'saved') {
                    setSavingItem(historyId)
                    setTimeout(() => {
                      setSavingItem(null)
                    }, 1600)
                  } else if (res !== 'cancel') {
                    errorMessage(t('Errors:::Cant save file', { ns: 'common' }))
                    console.error(
                      t('Errors:::Failed to save file', { ns: 'common' }),
                      res
                    )
                  }
                })
                .catch(() => {
                  errorMessage(t('Errors:::Cant save file', { ns: 'common' }))
                })
            }}
          >
            {t('Save as Mp3 File', { ns: 'contextMenus' })}
            <div className="ml-auto pl-2">
              <ArrowDownToLine size={15} />
            </div>
          </ContextMenuItem>
        ) : (
          !(isImage && !arrLinks?.length) && (
            <ContextMenuItem
              onClick={() => {
                invoke('save_to_file_history_item', { historyId })
                  .then(res => {
                    if (res === 'saved') {
                      setSavingItem(historyId)
                      setTimeout(() => {
                        setSavingItem(null)
                      }, 1600)
                    } else if (res !== 'cancel') {
                      errorMessage(t('Errors:::Cant save to file', { ns: 'common' }))
                    }
                  })
                  .catch(() => {
                    errorMessage(t('Errors:::Cant save to file', { ns: 'common' }))
                  })
              }}
            >
              {t('Save as Text File', { ns: 'contextMenus' })}
              <div className="ml-auto pl-2">
                <ArrowDownToLine size={15} />
              </div>
            </ContextMenuItem>
          )
        )}

        <ContextMenuSeparator />
        {isSelected && selectedHistoryItems && selectedHistoryItems.length > 1 ? (
          <ContextMenuItem
            className={
              pendingDeleteId === 'multi' ? 'bg-red-500/20 dark:bg-red-600/20' : ''
            }
            onSelect={async e => {
              e.preventDefault()

              const step = nextDeleteStep({
                isAsked: pendingDeleteId === 'multi',
                isHistory: true,
              })
              if (step === 'ignore') {
                return
              }

              if (step === 'delete') {
                await deleteClipboardHistoryByIds({ historyIds: selectedHistoryItems })
                setTimeout(() => {
                  setSelectedHistoryItems([])
                }, 400)
                setPendingDeleteId(null)
                if (deleteTimerRef.current) {
                  clearTimeout(deleteTimerRef.current)
                }
              } else {
                setPendingDeleteId('multi')
                onDeleteConfirmationChange?.(null, true)
                deleteTimerRef.current = setTimeout(() => {
                  setPendingDeleteId(null)
                  onDeleteConfirmationChange?.(null, false)
                }, 3000)
              }
            }}
          >
            <Flex>
              <Text className="!text-red-500 dark:!text-red-600">
                {pendingDeleteId !== 'multi'
                  ? t('Delete', { ns: 'common' })
                  : t('Click to Confirm', { ns: 'common' })}
                <Badge
                  variant="destructive"
                  className="bg-red-500 ml-1 py-0 font-semibold"
                >
                  {selectedHistoryItems.length}
                </Badge>
              </Text>
            </Flex>
            {pendingDeleteId !== 'multi' && (
              <div className="ml-auto">
                <Badge variant="default" className="ml-1 py-0 font-semibold">
                  DEL
                </Badge>
              </div>
            )}
          </ContextMenuItem>
        ) : (
          <ContextMenuItem
            className={
              pendingDeleteId === historyId ? 'bg-red-500/20 dark:bg-red-600/20' : ''
            }
            onSelect={async e => {
              e.preventDefault()

              const step = nextDeleteStep({
                isAsked: pendingDeleteId === historyId,
                isHistory: true,
              })
              if (step === 'ignore') {
                return
              }

              if (step === 'delete') {
                await deleteClipboardHistoryByIds({ historyIds: [historyId] })
                setPendingDeleteId(null)
                if (deleteTimerRef.current) {
                  clearTimeout(deleteTimerRef.current)
                }
              } else {
                setPendingDeleteId(historyId)
                onDeleteConfirmationChange?.(historyId, false)
                deleteTimerRef.current = setTimeout(() => {
                  setPendingDeleteId(null)
                  onDeleteConfirmationChange?.(null, false)
                }, 3000)
              }
            }}
          >
            <Flex>
              <Text className="!text-red-500 dark:!text-red-600">
                {pendingDeleteId !== historyId
                  ? t('Delete', { ns: 'common' })
                  : t('Click to Confirm', { ns: 'common' })}
              </Text>
            </Flex>
            {pendingDeleteId !== historyId && (
              <div className="ml-auto">
                <Badge variant="default" className="ml-1 py-0 font-semibold">
                  DEL
                </Badge>
              </div>
            )}
          </ContextMenuItem>
        )}
      </ContextMenuContent>
    </ContextMenuPortal>
  )
}

import { useEffect, useRef, useState } from 'react'
import { useQueryClient } from '@tanstack/react-query'
import { invoke } from '@tauri-apps/api/core'
import { listen } from '@tauri-apps/api/event'
import { type } from '@tauri-apps/plugin-os'
import i18n, { switchLanguage } from '~/locales'
import { useAtomValue } from 'jotai'

import { ThemeProvider } from '~/components/theme-provider'

import {
  DeletedHistoryPayload,
  keepFirstClipboardHistoryPage,
  removeFromFoundClipboardHistory,
} from './hooks/queries/use-history-items'
import { copiedItem, pastedItem } from './hooks/use-copypaste-history-item'
import {
  QUICK_PASTE_PATH,
  trackPageview,
  trackWindowOpened,
  watchActivity,
} from './lib/analytics'
import { appSettings } from './lib/commands'
import ClipboardHistoryQuickPastePage from './pages/main/ClipboardHistoryQuickPastePage'
import QuickClipPastePage from './pages/main/QuickClipPastePage'
import {
  clipboardHistoryStoreAtom,
  forgetLaterMask,
  ShownText,
  withMaskedItem,
} from './store/clipboardHistoryStore'
import { HISTORY_MASKED_EVENT } from './store/constants'
import { readOptions } from './store/options'
import { settingsStoreAtom } from './store/settingsStore'
import { isAppLocked, isQuickPasteSelectionMoved } from './store/signalStore'
import { uiStoreAtom } from './store/uiStore'
import { ClipboardHistoryItem } from './types/history'

function QuickPasteApp() {
  const settingsStore = useAtomValue(settingsStoreAtom)

  const clipboardHistoryStore = useAtomValue(clipboardHistoryStoreAtom)

  const queryClient = useQueryClient()
  const isOpenTrackedRef = useRef(false)
  const uiState = useAtomValue(uiStoreAtom)
  // The hotkey of Quick Paste opens the history, the one of Quick Clip Paste the clips of the boards
  // Given when it was opened, so that its page is there at once: a key pressed right away is not lost
  const givenMode = window.quickPasteMode
  const [mode, setMode] = useState<'history' | 'clips' | null>(
    givenMode === 'clips' || givenMode === 'history' ? givenMode : null
  )

  useEffect(() => {
    if (mode !== null) return
    invoke<string>('get_quickpaste_mode')
      .then(mode => setMode(mode === 'clips' ? 'clips' : 'history'))
      .catch(() => setMode('history'))
  }, [])

  useEffect(() => {
    // Otherwise another window is opened, see quick_paste.rs
    if (window.isQuickPastePrepared) {
      invoke('quickpaste_page_started')
    }
  }, [])

  useEffect(() => {
    // StrictMode runs effects twice in development
    if (!isOpenTrackedRef.current) {
      isOpenTrackedRef.current = true
      trackWindowOpened('quickpaste')
      trackPageview(QUICK_PASTE_PATH)
    }
    return watchActivity()
  }, [])

  useEffect(() => {
    appSettings().then(res => {
      if (res === null) return
      try {
        const { settings } = JSON.parse(res)

        if (
          settings.userSelectedLanguage?.valueText &&
          settings.userSelectedLanguage?.valueText !== '' &&
          i18n.language !== settings.userSelectedLanguage?.valueText
        ) {
          switchLanguage(settings.userSelectedLanguage.valueText)
        }

        if (
          settings.userSelectedLanguage?.valueText === '' &&
          i18n.resolvedLanguage !== 'en'
        ) {
          switchLanguage(i18n.resolvedLanguage)
        }

        // @ts-expect-error
        settingsStore.initSettings({
          ...readOptions(settings),
          appDataDir: '',
          isSingleClickToCopyPaste: settings.isSingleClickToCopyPaste?.valueBool,
          isSingleClickKeyboardFocus:
            settings.isSingleClickKeyboardFocus?.valueBool ?? false,
          historyPreviewLineLimit: settings.historyPreviewLineLimit?.valueInt ?? null,
          appLastUpdateVersion: settings.appLastUpdateVersion?.valueText,
          appLastUpdateDate: settings.appLastUpdateDate?.valueText,
          isHideMacOSDockIcon: settings.isHideMacOSDockIcon?.valueBool,
          isFirstRun: settings.isFirstRun?.valueBool,
          isFirstRunAfterUpdate: settings.isFirstRunAfterUpdate?.valueBool,
          isHistoryDetectLanguageEnabled:
            settings.isHistoryDetectLanguageEnabled?.valueBool,
          historyDetectLanguageMinLines: settings.historyDetectLanguageMinLines?.valueInt,
          historyExclusionList: settings.historyExclusionList?.valueText,
          historyExclusionAppList: settings.historyExclusionAppList?.valueText,
          isExclusionListEnabled: settings.isExclusionListEnabled?.valueBool,
          isKeepMainWindowClosedOnRestartEnabled:
            settings.isKeepMainWindowClosedOnRestartEnabled?.valueBool,
          isExclusionAppListEnabled: settings.isExclusionAppListEnabled?.valueBool,
          isAutoMaskWordsListEnabled: settings.isAutoMaskWordsListEnabled?.valueBool,
          autoMaskWordsList: settings.autoMaskWordsList?.valueText,
          historyDetectLanguagesPrioritizedList:
            settings.historyDetectLanguagesPrioritizedList?.valueText.split(','),
          historyDetectLanguagesEnabledList:
            settings.historyDetectLanguagesEnabledList?.valueText.split(','),
          appToursCompletedList: settings.appToursCompletedList?.valueText.split(','),
          appToursSkippedList: settings.appToursSkippedList?.valueText.split(','),
          isHistoryAutoTrimOnCaputureEnabled:
            settings.isHistoryAutoTrimOnCaputureEnabled?.valueBool,
          isHistoryAutoUpdateOnCaputureEnabled:
            settings.isHistoryAutoUpdateOnCaputureEnabled?.valueBool,
          isHistoryEnabled: settings.isHistoryEnabled?.valueBool,
          isAutoClearSettingsEnabled: settings.isAutoClearSettingsEnabled?.valueBool,
          autoClearSettingsDuration: settings.autoClearSettingsDuration?.valueInt,
          autoClearSettingsDurationType:
            settings.autoClearSettingsDurationType?.valueText,
          copyPasteDelay: settings.copyPasteDelay?.valueInt,
          copyPasteSequencePinnedDelay:
            settings.copyPasteSequencePinnedDelay?.valueInt ?? 3,
          copyPasteSequenceIsReversOrder:
            settings.copyPasteSequenceIsReversOrder?.valueBool,
          pasteSequenceEachSeparator: settings.pasteSequenceEachSeparator?.valueText,
          isAutoCloseOnCopyPaste: settings.isAutoCloseOnCopyPaste?.valueBool,
          isAutoPreviewLinkCardsEnabled:
            settings.isAutoPreviewLinkCardsEnabled?.valueBool,
          isAutoGenerateLinkCardsEnabled:
            settings.isAutoGenerateLinkCardsEnabled?.valueBool,
          isClipNotesHoverCardsEnabled: settings.isClipNotesHoverCardsEnabled?.valueBool,
          clipNotesHoverCardsDelayMS: settings.clipNotesHoverCardsDelayMS?.valueInt,
          clipNotesMaxWidth: settings.clipNotesMaxWidth?.valueInt,
          clipNotesMaxHeight: settings.clipNotesMaxHeight?.valueInt,
          isAutoFavoriteOnDoubleCopyEnabled:
            settings.isAutoFavoriteOnDoubleCopyEnabled?.valueBool,

          isIdleScreenAutoLockEnabled: settings.isIdleScreenAutoLockEnabled?.valueBool,
          idleScreenAutoLockTimeInMinutes:
            settings.idleScreenAutoLockTimeInMinutes?.valueInt,
          isShowHistoryCaptureOnLockedScreen:
            settings.isShowHistoryCaptureOnLockedScreen?.valueBool,
          screenLockPassCode: settings.screenLockPassCode?.valueText,
          screenLockPassCodeLength: settings.screenLockPassCodeLength?.valueInt,
          screenLockRecoveryPasswordMasked:
            settings.screenLockRecoveryPasswordMasked?.valueText,
          isAppLocked: settings.isAppLocked?.valueBool,
          isScreenLockPassCodeRequireOnStart:
            settings.isScreenLockPassCodeRequireOnStart?.valueBool,

          isSearchNameOrLabelOnly: settings.isSearchNameOrLabelOnly?.valueBool,
          isSkipAutoStartPrompt: settings.isSkipAutoStartPrompt?.valueBool,
          isShowCollectionNameOnNavBar: settings.isShowCollectionNameOnNavBar?.valueBool,
          isHideCollectionsOnNavBar: settings.isHideCollectionsOnNavBar?.valueBool,
          isShowNavBarItemsOnHoverOnly: settings.isShowNavBarItemsOnHoverOnly?.valueBool,
          isShowDisabledCollectionsOnNavBarMenu:
            settings.isShowDisabledCollectionsOnNavBarMenu?.valueBool,
          userSelectedLanguage: settings.userSelectedLanguage?.valueText,
          clipTextMinLength: settings.clipTextMinLength?.valueInt,
          clipTextMaxLength: settings.clipTextMaxLength?.valueInt,
          isQuickPasteCopyOnly: settings.isQuickPasteCopyOnly?.valueBool ?? false,
          isQuickPasteAutoClose: settings.isQuickPasteAutoClose?.valueBool ?? true,
          isSingleClickToCopyPasteQuickWindow:
            settings.isSingleClickToCopyPasteQuickWindow?.valueBool ?? false,
          isAppReady: true,
        })

        if (type() === 'windows' && settings.copyPasteDelay?.valueInt === 0) {
          settingsStore.updateSetting('copyPasteDelay', 2)
        }

        if (
          settings.isAppLocked?.valueBool ||
          settings.isScreenLockPassCodeRequireOnStart?.valueBool
        ) {
          isAppLocked.value = true
        }

        // Set OS type
        uiState.setOSType(type())
      } catch (error) {
        console.error('Error parsing app settings', error)
      }
    })

    // Made Secret or not, in any window: its rows change at once. The last change of an item counts,
    // also when the text of an earlier one comes later.
    const maskChanges = new Map<string, number>()
    const listenToMaskedUnlisten = listen<{ historyId: string; isMasked: boolean }>(
      HISTORY_MASKED_EVENT,
      ({ payload }) => {
        const change = (maskChanges.get(payload.historyId) ?? 0) + 1
        maskChanges.set(payload.historyId, change)
        if (payload.isMasked) {
          clipboardHistoryStore.maskShownClipboardHistory(payload.historyId)
          // The pinned panel shows its own list: masked at once too, before it is fetched again
          queryClient.setQueriesData<ClipboardHistoryItem[]>(
            { queryKey: ['get_clipboard_history_pinned'] },
            list => withMaskedItem(list, payload.historyId)
          )
        } else {
          // Also when its text below cannot be read: the refetched lists show it as it is now
          forgetLaterMask(payload.historyId)
          // Its text, also where the refetched pages do not reach: older rows and search results
          // As the lists show it: its Auto Masking Words stay masked
          invoke<ShownText | null>('get_shown_clipboard_history_by_id', {
            historyId: payload.historyId,
          }).then(item => {
            if (item && maskChanges.get(payload.historyId) === change)
              clipboardHistoryStore.unmaskShownClipboardHistory(payload.historyId, item)
          })
        }
        queryClient.invalidateQueries({ queryKey: ['get_clipboard_history'] })
        queryClient.invalidateQueries({ queryKey: ['get_clipboard_history_pinned'] })
      }
    )

    const listenToClipboardUnlisten = listen(
      'clipboard://clipboard-monitor/update',
      async e => {
        if (e.payload === 'clipboard update') {
          if (copiedItem.value) {
            await new Promise(resolve => setTimeout(resolve, 600))
            copiedItem.value = ''
          }
          if (pastedItem.value) {
            await new Promise(resolve => setTimeout(resolve, 600))
            pastedItem.value = ''
          }

          await queryClient.invalidateQueries({
            queryKey: ['get_clipboard_history'],
          })
          await queryClient.invalidateQueries({
            queryKey: ['get_clipboard_history_pinned'],
          })

          // Show the new item and start again with the first page, unless the user is
          // already moving through the list
          if (!isQuickPasteSelectionMoved.value) {
            setTimeout(() => {
              if (isQuickPasteSelectionMoved.value) return

              clipboardHistoryStore.scrollToTopHistoryList()
            }, 100)

            setTimeout(() => {
              if (isQuickPasteSelectionMoved.value) return

              keepFirstClipboardHistoryPage(queryClient)
            }, 1000)
          }

          invoke('build_system_menu')
        }
      }
    )

    const listenToHistoryItemsUnlisten = listen(
      'update-history-items-quickpaste',
      async event => {
        const deleted = event.payload as DeletedHistoryPayload
        removeFromFoundClipboardHistory(queryClient, deleted)
        clipboardHistoryStore.removeFromShownClipboardHistory(deleted.historyIds)
        await queryClient.invalidateQueries({
          queryKey: ['get_clipboard_history'],
        })
      }
    )

    window.addEventListener('unhandledrejection', event => {
      console.error('Unhandled promise rejection:', event)
    })

    window.addEventListener('contextmenu', e => {
      if (!import.meta.env.TAURI_ENV_DEBUG) {
        e.preventDefault()
      }
    })

    return () => {
      listenToHistoryItemsUnlisten.then(unlisten => {
        unlisten()
      })

      listenToClipboardUnlisten.then(unlisten => {
        unlisten()
      })
      listenToMaskedUnlisten.then(unlisten => {
        unlisten()
      })
    }
  }, [])

  useEffect(() => {
    document.documentElement.style.fontSize = uiState.fontSize
  }, [uiState.fontSize])

  return (
    <>
      <ThemeProvider attribute="class" defaultTheme="system" enableSystem>
        {mode === 'clips' ? (
          <QuickClipPastePage />
        ) : mode === 'history' ? (
          <ClipboardHistoryQuickPastePage />
        ) : null}
      </ThemeProvider>
    </>
  )
}

export default QuickPasteApp

import { useCallback, useEffect, useRef, useState } from 'react'
import { useQueryClient } from '@tanstack/react-query'
import { invoke } from '@tauri-apps/api/core'
import { LogicalSize } from '@tauri-apps/api/dpi'
import { listen } from '@tauri-apps/api/event'
import { type } from '@tauri-apps/plugin-os'
import { NavBar } from '~/layout/NavBar'
import { switchLanguage } from '~/locales'
import { useAtomValue } from 'jotai'
import { useTranslation } from 'react-i18next'
import { Outlet, useLocation, useNavigate } from 'react-router-dom'

import {
  isAnalyticsAllowed,
  trackMenuPasteUsed,
  trackOnboardingCompleted,
} from '~/lib/analytics'

import { AnnouncementOverlay } from '~/components/organisms/announcement-overlay'
import LanguageSelectionModal from '~/components/organisms/modals/language-selection-modal'
import { ThemeProvider } from '~/components/theme-provider'

import { useAnalyticsTracking } from '~/hooks/use-analytics'
import { useAnnouncement } from '~/hooks/use-announcement'
import { useHotkeyAlert } from '~/hooks/use-hotkey-alert'
import useKeyPressAlt from '~/hooks/use-keypress-alt'
import { useSignal } from '~/hooks/use-signal'
import { useWhatsNewTour } from '~/hooks/use-whats-new-tour'

import debounce from './components/libs/react-resizable-panels/src/utils/debounce'
import { Button, Flex } from './components/ui'
import { useIsTourToastOpen, useToast } from './components/ui/use-toast'
import { keepFirstClipboardHistoryPage } from './hooks/queries/use-history-items'
import { copiedItem, pastedItem } from './hooks/use-copypaste-history-item'
import { NavBarHistoryWindow } from './layout/NavBarHistoryWindow'
import { TitleBar } from './layout/TitleBar'
import GetStarted from './layout/whats-new/GetStarted'
import WhatsNewTour from './layout/WhatsNewTour'
import { appReady, splitWindows } from './lib/commands'
import { appWindow } from './lib/window'
import { emitToWindows, listenToWindows } from './lib/window-events'
import {
  APP_TOURS,
  clipboardHistoryStoreAtom,
  DEFAULT_SPECIAL_PASTE_CATEGORIES,
  DEFAULT_SPECIAL_PASTE_OPERATIONS,
  forgetLaterMask,
  GET_STARTED,
  HISTORY_MASKED_EVENT,
  isAppLocked,
  isGetStartedOpen,
  listenToAudioPlayerEvents,
  listenToSettingsStoreEvents,
  listenToSignalStoreEvents,
  openOnBoardingTourName,
  openOSXSystemPermissionsModal,
  readOptions,
  settingsStoreAtom,
  ShownText,
  themeStoreAtom,
  uiStoreAtom,
  WHATS_NEW_NOT_OFFERED,
  WHATS_NEW_TOUR,
  withMaskedItem,
} from './store'
import { ClipboardHistoryItem } from './types/history'

const appIdleEvents = ['mousemove', 'keydown', 'scroll', 'keypress', 'mousedown']

function App() {
  useKeyPressAlt()
  useAnalyticsTracking()

  const queryClient = useQueryClient()
  const navigate = useNavigate()
  const appLocation = useLocation()
  const uiStore = useAtomValue(uiStoreAtom)
  const appIdleTimeAutoLock = useSignal<null | number>(null)
  const settingsStore = useAtomValue(settingsStoreAtom)
  const themeStore = useAtomValue(themeStoreAtom)
  const clipboardHistoryStore = useAtomValue(clipboardHistoryStoreAtom)
  const idleTimerRef = useRef<ReturnType<typeof setTimeout> | undefined>(undefined)
  const { i18n, t } = useTranslation()
  const { toast } = useToast()
  const showLanguageSelectionModal = useSignal(false)
  const permissionsTrustedSignal = useSignal<boolean | null>(null)

  useHotkeyAlert(settingsStore.isAppReady)

  // A new installation, after the language: Quick Clip Paste and Quick Paste with their hotkeys, before the
  // welcome tour and the announcement. Saved, so that they still come after a restart, as macOS can ask for one
  // when the permission is given. In every window: the welcome tour waits for them there too.
  const isGetStartedDue = Boolean(
    settingsStore.isAppReady &&
      !settingsStore.isFirstRun &&
      settingsStore.appToursSkippedList?.includes(WHATS_NEW_NOT_OFFERED) &&
      !settingsStore.appToursCompletedList?.includes(GET_STARTED) &&
      !settingsStore.appToursSkippedList?.includes(GET_STARTED) &&
      !settingsStore.appToursCompletedList?.includes(APP_TOURS.historyPanelTour) &&
      !settingsStore.appToursSkippedList?.includes(APP_TOURS.historyPanelTour)
  )
  // Only in the main window. A signal: the keys of the pages behind them are off, as for other dialogs.
  const canShowGetStarted =
    window.isMainWindow &&
    isGetStartedDue &&
    permissionsTrustedSignal.value === true &&
    !openOSXSystemPermissionsModal.value &&
    !isAppLocked.value
  useEffect(() => {
    isGetStartedOpen.value = canShowGetStarted
  }, [canShowGetStarted])

  // After an update, before the announcement
  const { isOffered: isWhatsNewOffered, isPending: isWhatsNewPending } = useWhatsNewTour(
    permissionsTrustedSignal.value === true &&
      !openOSXSystemPermissionsModal.value &&
      openOnBoardingTourName.value === null &&
      !isAppLocked.value &&
      !isGetStartedDue
  )

  // The welcome tour was put off with Later in this session: not asked again, and the announcement comes
  const [isWelcomeAnswered, setIsWelcomeAnswered] = useState(false)
  const isWelcomePending =
    permissionsTrustedSignal.value === true &&
    !settingsStore.appToursCompletedList?.includes(APP_TOURS.historyPanelTour) &&
    !settingsStore.appToursSkippedList?.includes(APP_TOURS.historyPanelTour) &&
    !isWhatsNewOffered &&
    !isWelcomeAnswered
  // A question about a tour, or the end of one with the offer of the next, is still on the screen
  const isTourToastOpen = useIsTourToastOpen()

  // Last: after the welcome tour in a new installation, after What's New after an update
  const { announcement, close: closeAnnouncement } = useAnnouncement(
    !settingsStore.isFirstRun &&
      permissionsTrustedSignal.value === true &&
      !openOSXSystemPermissionsModal.value &&
      openOnBoardingTourName.value === null &&
      !isAppLocked.value &&
      !isWelcomePending &&
      !isWhatsNewPending &&
      !isTourToastOpen &&
      !isGetStartedDue
  )

  // The tour of the new features is only for people who update. A new installation gets its screens with a demo.
  const endFirstRun = async () => {
    await settingsStore.setAppToursSkippedList([
      ...settingsStore.appToursSkippedList,
      WHATS_NEW_NOT_OFFERED,
    ])
    settingsStore.updateSetting('isFirstRun', false)
  }

  const handleLanguageSelected = useCallback(
    (languageCode: string) => {
      settingsStore.updateSetting('userSelectedLanguage', languageCode)
      endFirstRun()
      showLanguageSelectionModal.value = false
      trackOnboardingCompleted(languageCode)
    },
    [settingsStore]
  )

  const restartIdleTimer = useCallback(() => {
    if (appIdleTimeAutoLock.value === null || isAppLocked.value) {
      return
    }
    if (idleTimerRef.current) {
      clearTimeout(idleTimerRef.current)
    }
    idleTimerRef.current = setTimeout(() => {
      isAppLocked.value = true
    }, appIdleTimeAutoLock.value)
  }, [appIdleTimeAutoLock])

  const handleActivity = useCallback(
    debounce(() => {
      restartIdleTimer()
      // Each window has its own timer, and one of them can be hidden
      emitToWindows('user-activity')
    }, 1000),
    [restartIdleTimer]
  )

  useEffect(() => {
    const unlisten = listenToWindows('user-activity', event => {
      if (event.windowLabel !== appWindow.label) {
        restartIdleTimer()
      }
    })
    return () => {
      unlisten.then(stop => stop())
    }
  }, [restartIdleTimer])

  useEffect(() => {
    // Before the settings are loaded, this would save that the app is not locked
    if (settingsStore.isAppReady) {
      settingsStore.setIsAppLocked(isAppLocked.value)
    }
  }, [isAppLocked.value, settingsStore.isAppReady])

  useEffect(() => {
    appReady().then(async res => {
      if (res === null) return

      try {
        const {
          constants,
          settings,
          permissionstrusted: initialPermissionsTrusted,
        } = JSON.parse(res)
        permissionsTrustedSignal.value = initialPermissionsTrusted

        const {
          app_dev_data_dir: appDevDataDir,
          app_data_dir: appDataDir,
          app_detect_languages_supported: appDetectLanguageSupport,
          is_portable: isPortable,
        } = constants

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

        settingsStore.initSettings({
          ...readOptions(settings),
          appDataDir: import.meta.env.TAURI_ENV_DEBUG ? appDevDataDir : appDataDir,
          // Initialize new DB path settings for type conformity; actual value loaded by loadInitialCustomDbPath
          isPortable: Boolean(isPortable),
          customDbPath: null,
          isCustomDbPathValid: null,
          customDbPathError: null,
          dbRelocationInProgress: false,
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
          clipTextMinLength: settings.clipTextMinLength?.valueInt,
          clipTextMaxLength: settings.clipTextMaxLength?.valueInt,
          isImageCaptureDisabled: settings.isImageCaptureDisabled?.valueBool,
          isMenuItemCopyOnlyEnabled: settings.isMenuItemCopyOnlyEnabled?.valueBool,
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
          isAnonymousAnalyticsEnabled: isAnalyticsAllowed(
            settings.isAnonymousAnalyticsEnabled?.valueBool
          ),
          isShowCollectionNameOnNavBar: settings.isShowCollectionNameOnNavBar?.valueBool,
          isHideCollectionsOnNavBar: settings.isHideCollectionsOnNavBar?.valueBool,
          isShowNavBarItemsOnHoverOnly: settings.isShowNavBarItemsOnHoverOnly?.valueBool,
          isShowDisabledCollectionsOnNavBarMenu:
            settings.isShowDisabledCollectionsOnNavBarMenu?.valueBool,
          userSelectedLanguage: settings.userSelectedLanguage?.valueText,
          isNoteIconsEnabled: settings.isNoteIconsEnabled?.valueBool ?? true,
          defaultNoteIconType:
            settings.defaultNoteIconType?.valueText ?? 'MessageSquareText',
          isHistoryPanelVisibleOnly: settings.isHistoryPanelVisibleOnly?.valueBool,
          isSavedClipsPanelVisibleOnly: settings.isSavedClipsPanelVisibleOnly?.valueBool,
          isSimplifiedLayout: settings.isSimplifiedLayout?.valueBool ?? true,
          isMainWindowOnTop: settings.isMainWindowOnTop?.valueBool ?? false,
          isQuickPasteCopyOnly: settings.isQuickPasteCopyOnly?.valueBool ?? false,
          isQuickPasteAutoClose: settings.isQuickPasteAutoClose?.valueBool ?? true,
          isSingleClickToCopyPaste: settings.isSingleClickToCopyPaste?.valueBool ?? false,
          isMultipleClipsOpenEnabled:
            settings.isMultipleClipsOpenEnabled?.valueBool ?? false,
          isSingleClickKeyboardFocus:
            settings.isSingleClickKeyboardFocus?.valueBool ?? false,
          hasPinProtectedCollections:
            settings.hasPinProtectedCollections?.valueBool ?? false,
          protectedCollections: settings.protectedCollections?.valueText
            ? settings.protectedCollections.valueText.split(',').filter(Boolean)
            : [],
          isSingleClickToCopyPasteQuickWindow:
            settings.isSingleClickToCopyPasteQuickWindow?.valueBool ?? false,
          isKeepPinnedOnClearEnabled:
            settings.isKeepPinnedOnClearEnabled?.valueBool ?? false,
          isKeepStarredOnClearEnabled:
            settings.isKeepStarredOnClearEnabled?.valueBool ?? false,
          isDoubleClickTrayToOpenEnabledOnWindows:
            settings.isDoubleClickTrayToOpenEnabledOnWindows?.valueBool ?? false,
          isLeftClickTrayDisabledOnWindows:
            settings.isLeftClickTrayDisabledOnWindows?.valueBool ?? false,
          isLeftClickTrayToOpenEnabledOnWindows:
            settings.isLeftClickTrayToOpenEnabledOnWindows?.valueBool ?? false,
          globalTemplatesEnabled: settings.globalTemplatesEnabled?.valueBool ?? true, // Default to true
          globalTemplates: settings.globalTemplates?.valueText
            ? settings.globalTemplates.valueText // Will be parsed by initSettings in store
            : [], // Default to empty array
          isSpecialCopyPasteHistoryEnabled:
            settings.isSpecialCopyPasteHistoryEnabled?.valueBool ?? true,
          enabledSpecialPasteOperations: settings.enabledSpecialPasteOperations?.valueText
            ? settings.enabledSpecialPasteOperations.valueText.split(',').filter(Boolean)
            : [...DEFAULT_SPECIAL_PASTE_OPERATIONS],
          specialPasteCategoriesOrder: settings.specialPasteCategoriesOrder?.valueText
            ? settings.specialPasteCategoriesOrder.valueText.split(',').filter(Boolean)
            : [...DEFAULT_SPECIAL_PASTE_CATEGORIES],
          isAppReady: true,
        })
        const isSplitView = settings.isSplitView?.valueBool
        if (typeof isSplitView === 'boolean') {
          uiStore.setIsSplitPanelView(isSplitView)
        } else if (window.isMainWindow && uiStore.isSplitPanelView) {
          // Versions before 0.8.0 only saved it in this window
          if (
            settings.isHistoryPanelVisibleOnly?.valueBool ||
            settings.isSavedClipsPanelVisibleOnly?.valueBool
          ) {
            uiStore.setIsSplitPanelView(false)
          } else {
            splitWindows()
          }
        }
        settingsStore.initConstants({
          APP_DETECT_LANGUAGES_SUPPORTED: appDetectLanguageSupport,
        })
        // Load the actual custom DB path after basic settings are initialized
        settingsStore.loadInitialCustomDbPath()
        if (type() === 'windows' && settings.copyPasteDelay?.valueInt === 0) {
          settingsStore.updateSetting('copyPasteDelay', 2)
        }

        if (settings.isFirstRun?.valueBool) {
          appWindow.setSize(new LogicalSize(1105, 710))
          showLanguageSelectionModal.value = true
        }

        if (
          settings.isIdleScreenAutoLockEnabled?.valueBool &&
          settings.idleScreenAutoLockTimeInMinutes?.valueInt > 0
        ) {
          appIdleEvents.forEach(event => window.addEventListener(event, handleActivity))
          appIdleTimeAutoLock.value =
            settings.idleScreenAutoLockTimeInMinutes?.valueInt * 1000 * 60
        }

        if (
          settings.isAppLocked?.valueBool ||
          settings.isScreenLockPassCodeRequireOnStart?.valueBool
        ) {
          isAppLocked.value = true
        }

        // Welcome tour logic moved to a separate useEffect

        // A portable PasteBar changes nothing on the computer until the user asks for it
        if (!isPortable && !settings.isSkipAutoStartPrompt?.valueBool) {
          invoke('is_autostart_enabled').then(async isAutoStartEnabled => {
            if (!isAutoStartEnabled) {
              try {
                await invoke('autostart', { enabled: true })
              } catch (e) {
                console.error(e)
              }
            }
          })
        }

        // OSX Permissions modal logic moved to a separate useEffect
      } catch (e) {
        console.error(e)
      }
    })

    // Set OS type
    uiStore.setOSType(type())

    // Set Hardware Id
    if (themeStore.deviceId === '') {
      invoke('get_device_id').then(id => {
        const hwid = id as string
        themeStore.setDeviceId(hwid)
      })
    }

    if (
      !import.meta.env.TAURI_ENV_DEBUG ||
      import.meta.env.VITE_ENABLE_DEV_AUTO_UPDATER
    ) {
      // check for app update on app start
      settingsStore.checkForUpdate()
    }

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

          setTimeout(() => {
            clipboardHistoryStore.scrollToTopHistoryList()
          }, 100)

          setTimeout(() => {
            keepFirstClipboardHistoryPage(queryClient)
          }, 1000)

          invoke('build_system_menu')
        }
      }
    )

    // Tray / system menu paste or copy (main window may be hidden)
    const listenToMenuItemUnlisten = listen('execMenuItemById', () => {
      // The separate history window gets this event too
      if (window.isMainWindow) {
        trackMenuPasteUsed()
      }
    })

    const listenToClipsUnlisten = listen('clips://clips-monitor/update', async e => {
      if (e.payload === 'update') {
        await queryClient.invalidateQueries({
          queryKey: ['get_active_collection_with_clips'],
        })
      }
    })

    const listenToWindowCloseUnlisten = listen('window-events', e => {
      if (e.payload === 'main-window-hide') {
        uiStore.setIsHideMainWindow(true)
      } else if (e.payload === 'main-window-show') {
        uiStore.setIsHideMainWindow(false)
      }
    })

    const listenToSplitViewUnlisten = listen('split-view-changed', e => {
      uiStore.setIsSplitPanelView(Boolean(e.payload))
    })

    const listenToOSXPermissionUnlisten = listen('macosx-permissions-modal', e => {
      // Sent to the main window. The history window runs this page too, and would show a second dialog
      if (e.payload === 'show' && appWindow.label === 'main') {
        openOSXSystemPermissionsModal.value = true
      }
    })

    const listenToSettingUnlisten = listen('setting:update', e => {
      const { name, value_bool } = e.payload as {
        name: string
        value: boolean | string | number
        value_bool?: boolean
        value_number?: number
        value_string?: string
      }

      if (name === 'isHistoryEnabled') {
        settingsStore.updateSetting('isHistoryEnabled', Boolean(value_bool))
      }
      if (name === 'isImageCaptureDisabled') {
        settingsStore.updateSetting('isImageCaptureDisabled', Boolean(value_bool))
      }
    })

    const listenToMenuUnlisten = listen('menu:add_first_menu_item', () => {
      navigate('/menu', { replace: true })
    })

    const listenToNavigateUnlisten = listen('navigate-main', e => {
      const { location, isSetFocus } = e.payload as {
        location: string
        isSetFocus: boolean
      }
      if (window.isMainWindow && location !== appLocation.pathname) {
        appWindow.show()
        if (isSetFocus) {
          appWindow.setFocus()
        }
        navigate(location, { replace: true })
      }
    })

    i18n.on('languageChanged', async function () {
      await queryClient.invalidateQueries({
        queryKey: ['get_clipboard_history'],
      })
    })

    window.addEventListener('unhandledrejection', event => {
      console.error('Unhandled promise rejection:', event)
    })

    window.addEventListener('contextmenu', e => {
      if (!import.meta.env.TAURI_ENV_DEBUG) {
        e.preventDefault()
      }
    })

    return () => {
      listenToNavigateUnlisten.then(unlisten => {
        unlisten()
      })

      listenToSignalStoreEvents.then(unlisten => {
        if (!import.meta.env.TAURI_ENV_DEBUG) {
          unlisten()
        }
      })

      listenToSettingsStoreEvents.then(unlisten => {
        if (!import.meta.env.TAURI_ENV_DEBUG) {
          unlisten()
        }
      })

      listenToAudioPlayerEvents.then(unlisten => {
        if (!import.meta.env.TAURI_ENV_DEBUG) {
          unlisten()
        }
      })

      listenToWindowCloseUnlisten.then(unlisten => {
        unlisten()
      })

      listenToClipboardUnlisten.then(unlisten => {
        unlisten()
      })
      listenToMaskedUnlisten.then(unlisten => {
        unlisten()
      })

      listenToMenuItemUnlisten.then(unlisten => {
        unlisten()
      })

      listenToMenuUnlisten.then(unlisten => {
        unlisten()
      })

      listenToClipsUnlisten.then(unlisten => {
        unlisten()
      })

      listenToSettingUnlisten.then(unlisten => {
        unlisten()
      })

      listenToSplitViewUnlisten.then(unlisten => {
        unlisten()
      })

      listenToOSXPermissionUnlisten.then(unlisten => {
        unlisten()
      })

      if (idleTimerRef.current) {
        clearTimeout(idleTimerRef.current)
      }
      appIdleEvents.forEach(event => window.removeEventListener(event, handleActivity))
    }
  }, [])

  // Effect to show OSX System Permissions Modal
  useEffect(() => {
    // Wait until permissions status is known and settings are initialized
    if (permissionsTrustedSignal.value === null || !settingsStore.isAppReady) {
      return
    }

    // If it's the first run and the language selection modal is active,
    // wait for it to be closed before checking/showing the permissions modal.
    if (settingsStore.isFirstRun && showLanguageSelectionModal.value) {
      return
    }

    // Proceed if:
    // - It's not the first run OR
    // - It was the first run AND the language modal is now closed.
    if (permissionsTrustedSignal.value === false) {
      if (!openOSXSystemPermissionsModal.value) {
        openOSXSystemPermissionsModal.value = true
      }
    } else if (permissionsTrustedSignal.value === true) {
      // If permissions are trusted, ensure the modal is not trying to be shown.
      // This can be useful if the modal was opened and then permissions were granted.
      if (openOSXSystemPermissionsModal.value) {
        openOSXSystemPermissionsModal.value = false
      }
    }
  }, [
    permissionsTrustedSignal.value,
    showLanguageSelectionModal.value,
    settingsStore.isFirstRun,
    settingsStore.isAppReady,
    // openOSXSystemPermissionsModal // signal itself, stable reference
  ])

  useEffect(() => {
    if (
      permissionsTrustedSignal.value === false &&
      openOSXSystemPermissionsModal.value === false
    ) {
      permissionsTrustedSignal.value = true
    }
  }, [openOSXSystemPermissionsModal.value])

  // Effect to show Welcome Tour toast
  useEffect(() => {
    let welcomeTourToast: { dismiss: () => void } | undefined
    // Gone because something changed here, not because the user answered it
    let isWithdrawn = false

    // Ensure all prerequisites are met: settings ready, permission status known,
    // and relevant modals (language, OSX permissions) are not active.
    if (
      !settingsStore.isAppReady ||
      permissionsTrustedSignal.value === null ||
      (settingsStore.isFirstRun && showLanguageSelectionModal.value) ||
      openOSXSystemPermissionsModal.value === true ||
      isWhatsNewOffered ||
      isWelcomeAnswered ||
      isGetStartedDue
    ) {
      return () => {
        welcomeTourToast?.dismiss()
      }
    }

    // If we've passed the early exit, language and permissions modals are closed.
    // Now, only show the tour if permissions are actually trusted.
    if (permissionsTrustedSignal.value) {
      const tourCompleted = settingsStore.appToursCompletedList?.includes(
        APP_TOURS.historyPanelTour
      )
      const tourSkipped = settingsStore.appToursSkippedList?.includes(
        APP_TOURS.historyPanelTour
      )

      if (!tourCompleted && !tourSkipped) {
        welcomeTourToast = toast({
          title: `${t('Welcome to PasteBar', { ns: 'help' })} 🎉`,
          id: 'welcome-tour',
          duration: 0, // Stays until dismissed
          // Start Tour, Later, Skip All Tours or the X
          onDismiss: () => {
            if (!isWithdrawn) setIsWelcomeAnswered(true)
          },
          // Gone because another message came (such as a hotkey that does not work): as Later
          onPushedOut: () => {
            if (!isWithdrawn) setIsWelcomeAnswered(true)
          },
          description: (
            <>
              {t(`WelcomeDescription`, { ns: 'help' })}
              <Flex className="mt-3">{t(`WelcomeTour`, { ns: 'help' })}</Flex>
              <Flex className="justify-between">
                <Button
                  className="bg-blue-500 dark:bg-blue-700 dark:hover:bg-blue-800 hover:bg-blue-600 px-4 mt-3 text-white"
                  onClick={() => {
                    openOnBoardingTourName.value = APP_TOURS.historyPanelTour
                    welcomeTourToast?.dismiss()
                  }}
                >
                  {t('Start Tour', { ns: 'help' })}
                </Button>
                <Flex className="gap-3">
                  <Button
                    variant="light"
                    className="text-gray-800 px-4 mt-3 dark:bg-slate-800 dark:text-gray-400 hover:dark:text-gray-300"
                    onClick={() => {
                      welcomeTourToast?.dismiss()
                    }}
                  >
                    {t('Later', { ns: 'help' })}
                  </Button>
                  <Button
                    variant="outline"
                    className="text-gray-800 px-4 mt-3"
                    onClick={() => {
                      welcomeTourToast?.dismiss()
                      const tours = [...Object.values(APP_TOURS), WHATS_NEW_TOUR]
                      settingsStore.setAppToursSkippedList([...tours])
                    }}
                  >
                    {t('Skip All Tours', { ns: 'help' })}
                  </Button>
                </Flex>
              </Flex>
            </>
          ),
        })
      }
    }

    return () => {
      isWithdrawn = true
      welcomeTourToast?.dismiss() // Dismiss if this effect instance created it
    }
  }, [
    settingsStore.isAppReady,
    showLanguageSelectionModal.value,
    settingsStore.isFirstRun,
    permissionsTrustedSignal.value,
    openOSXSystemPermissionsModal.value, // Added dependency
    isWhatsNewOffered,
    isWelcomeAnswered,
    isGetStartedDue,
    settingsStore.appToursCompletedList,
    settingsStore.appToursSkippedList,
    settingsStore, // For setAppToursSkippedList and accessing properties
    t,
    toast,
    openOnBoardingTourName,
  ])

  const uiState = useAtomValue(uiStoreAtom)

  useEffect(() => {
    document.documentElement.style.fontSize = uiState.fontSize
  }, [uiState.fontSize])

  return (
    <>
      <ThemeProvider attribute="class" defaultTheme="system" enableSystem>
        <div className={`bg-transparent ${uiStore.isMacOSX ? 'p-0' : 'p-1'} rounded-md`}>
          <div
            className={`border overflow-hidden ${
              uiStore.isMacOSX
                ? 'rounded-lg shadow-window _border-gray-100 _dark:border-gray-800'
                : 'rounded-md _shadow-window _border-gray-300 _dark:border-gray-800 '
            } relative`}
          >
            <TitleBar>
              {window.isHistoryWindow ? <NavBarHistoryWindow /> : <NavBar />}
            </TitleBar>
            <Outlet />
          </div>
        </div>
        {settingsStore.isFirstRun && (
          <LanguageSelectionModal
            open={showLanguageSelectionModal.value}
            onClose={() => {
              showLanguageSelectionModal.value = false
              endFirstRun()
            }}
            onLanguageSelected={handleLanguageSelected}
          />
        )}
        {canShowGetStarted && (
          <GetStarted
            onClose={() =>
              settingsStore.setAppToursCompletedList([
                ...(settingsStore.appToursCompletedList ?? []),
                GET_STARTED,
              ])
            }
          />
        )}
        {/* It starts again after the unlocking */}
        {openOnBoardingTourName.value === WHATS_NEW_TOUR && !isAppLocked.value && (
          <WhatsNewTour />
        )}
        {announcement && (
          <AnnouncementOverlay announcement={announcement} onClose={closeAnnouncement} />
        )}
      </ThemeProvider>
    </>
  )
}

export default App

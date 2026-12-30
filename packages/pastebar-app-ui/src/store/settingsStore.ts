import { invoke } from '@tauri-apps/api/core'
import { relaunch } from '@tauri-apps/plugin-process'
import { openUrl } from '@tauri-apps/plugin-opener'
import { check } from '@tauri-apps/plugin-updater'
import { rememberAnalyticsChoice, trackUpdateAvailable } from '~/lib/analytics'
import { semverCompare } from '~/libs/utils'
import i18n, { getWantedLanguage, switchLanguage } from '~/locales'
import {
  NOTE_ICON_TYPES,
  NoteIconType,
} from '~/pages/components/Dashboard/components/utils'
import dayjs from 'dayjs'
import { atomWithStore } from 'jotai-zustand'
import { createStore } from 'zustand/vanilla'

import { emitToWindows, listenToWindows } from '~/lib/window-events'

import DOMPurify from '../components/libs/dompurify'
import {
  DEFAULT_SPECIAL_PASTE_CATEGORIES,
  DEFAULT_SPECIAL_PASTE_OPERATIONS,
  LATEST_RELEASE_URL,
} from './constants'
import { closeAllButLastClip } from './openClips'
import {
  availableVersionBody,
  availableVersionDate,
  availableVersionDateISO,
  availableVersionNumber,
  showRestartAfterUpdate,
  showUpdateAppIsLatest,
  showUpdateAvailable,
  showUpdateChecking,
  showUpdateError,
  showUpdateErrorPermissionDenied,
  showUpdateInstalling,
} from './signalStore'
import { defaultOptions, isOptionName, OptionName, Options } from './options'

type Settings = Options & {
  appLastUpdateVersion: string
  appLastUpdateDate: string
  appDataDir: string // This might be the old customDbPath or a general app data dir. We'll add a specific one.
  isPortable: boolean // All data is in the folder next to PasteBar.exe
  customDbPath: string | null // Path to the custom database directory
  isCustomDbPathValid: boolean | null // Validation status of the entered customDbPath
  customDbPathError: string | null // Error message if validation fails or operation fails
  dbRelocationInProgress: boolean // True if a DB move/copy/revert operation is ongoing
  isAppReady: boolean
  isClipNotesHoverCardsEnabled: boolean
  clipNotesHoverCardsDelayMS: number
  clipNotesMaxWidth: number
  clipNotesMaxHeight: number
  isHistoryEnabled: boolean
  historyExclusionList: string
  historyExclusionAppList: string
  historyDetectLanguagesEnabledList: string[]
  appToursCompletedList: string[]
  appToursSkippedList: string[]
  historyDetectLanguagesPrioritizedList: string[]
  isHistoryDetectLanguageEnabled: boolean
  isExclusionListEnabled: boolean
  isExclusionAppListEnabled: boolean
  historyDetectLanguageMinLines: number
  isAutoMaskWordsListEnabled: boolean
  isAutoClearSettingsEnabled: boolean
  autoClearSettingsDuration: number
  autoClearSettingsDurationType: string
  autoMaskWordsList: string
  isHistoryAutoUpdateOnCaputureEnabled: boolean
  isHistoryAutoTrimOnCaputureEnabled: boolean
  copyPasteDelay: number
  copyPasteSequencePinnedDelay: number
  copyPasteSequenceIsReversOrder: boolean
  isHideMacOSDockIcon: boolean
  isAutoCloseOnCopyPaste: boolean
  isAutoPreviewLinkCardsEnabled: boolean
  isAutoGenerateLinkCardsEnabled: boolean
  isAutoFavoriteOnDoubleCopyEnabled: boolean
  isSearchNameOrLabelOnly: boolean
  isShowCollectionNameOnNavBar: boolean
  isShowDisabledCollectionsOnNavBarMenu: boolean
  isSkipAutoStartPrompt: boolean
  /** When false, no product analytics events are sent. */
  isAnonymousAnalyticsEnabled: boolean
  isHideCollectionsOnNavBar: boolean
  isShowNavBarItemsOnHoverOnly: boolean
  isKeepMainWindowClosedOnRestartEnabled: boolean
  pasteSequenceEachSeparator: string
  userSelectedLanguage: string
  isFirstRun: boolean
  isFirstRunAfterUpdate: boolean
  isIdleScreenAutoLockEnabled: boolean
  idleScreenAutoLockTimeInMinutes: number | null
  isShowHistoryCaptureOnLockedScreen: boolean
  screenLockPassCode: string | null
  screenLockPassCodeLength: number
  screenLockRecoveryPasswordMasked: string | null
  isAppLocked: boolean
  isScreenLockPassCodeRequireOnStart: boolean
  clipTextMinLength: number
  clipTextMaxLength: number
  historyPreviewLineLimit: number | null
  isImageCaptureDisabled: boolean
  isMenuItemCopyOnlyEnabled: boolean
  isNoteIconsEnabled: boolean
  defaultNoteIconType: NoteIconType
  isHistoryPanelVisibleOnly: boolean
  isSavedClipsPanelVisibleOnly: boolean
  isSimplifiedLayout: boolean
  isMainWindowOnTop: boolean
  isSingleClickToCopyPaste: boolean
  isMultipleClipsOpenEnabled: boolean
  isSingleClickKeyboardFocus: boolean
  isSingleClickToCopyPasteQuickWindow: boolean
  isQuickPasteCopyOnly: boolean
  isQuickPasteAutoClose: boolean
  isKeepPinnedOnClearEnabled: boolean
  isKeepStarredOnClearEnabled: boolean
  hasPinProtectedCollections: boolean
  protectedCollections: string[]
  globalTemplatesEnabled: boolean
  globalTemplates: Array<{ id: string; name: string; value: string; isEnabled: boolean }>
  isDoubleClickTrayToOpenEnabledOnWindows: boolean
  isLeftClickTrayToOpenEnabledOnWindows: boolean
  isLeftClickTrayDisabledOnWindows: boolean
  isSpecialCopyPasteHistoryEnabled: boolean
  enabledSpecialPasteOperations: string[]
  specialPasteCategoriesOrder: string[]
}

type Constants = {
  APP_DETECT_LANGUAGES_SUPPORTED: string[]
}

export interface SettingsStoreState {
  setOption: <Name extends OptionName>(name: Name, value: Options[Name]) => Promise<void>
  /**
   * True only after DB settings have been loaded into this webview.
   * Until then, analytics must not treat the default "enabled" as a real preference.
   */
  isAnalyticsPreferenceReady: boolean
  setCustomDbPath: (path: string | null) => void
  validateCustomDbPath: (path: string) => Promise<void>
  applyCustomDbPath: (newPath: string, operation: 'copy' | 'none') => Promise<string>
  revertToDefaultDbPath: () => Promise<string>
  loadInitialCustomDbPath: () => Promise<void>
  setIsHistoryEnabled: (isHistoryEnabled: boolean) => void
  setIsHistoryAutoUpdateOnCaputureEnabled: (
    isHistoryAutoUpdateOnCaputureEnabled: boolean
  ) => void
  setIsHistoryAutoTrimOnCaputureEnabled: (
    isHistoryAutoTrimOnCaputureEnabled: boolean
  ) => void
  setIsFirstRun: (isFirstRun: boolean) => void
  setIsFirstRunAfterUpdate: (isFirstRunAfterUpdate: boolean) => void
  setCopyPasteDelay: (delay: number) => void
  setCopyPasteSequencePinnedDelay: (delay: number) => void
  setCopyPasteSequenceIsReversOrder: (isReversOrder: boolean) => void
  setPasteSequenceEachSeparator: (separator: string) => void
  setHistoryDetectLanguageMinLines: (lines: number) => void
  setHistoryExclusionList: (text: string) => void
  setHistoryExclusionAppList: (text: string) => void
  addToHistoryExclusionAppList: (text: string) => void
  setIsHistoryDetectLanguageEnabled: (isEnabled: boolean) => void
  setIsExclusionListEnabled: (isEnabled: boolean) => void
  setIsExclusionAppListEnabled: (isEnabled: boolean) => void
  setIsAutoClearSettingsEnabled: (isEnabled: boolean) => void
  setAutoClearSettingsDuration: (duration: number) => void
  setAutoClearSettingsDurationType: (type: string) => void
  CONST: Constants
  setAppLastUpdateVersion: (appLastUpdateVersion: string) => void
  setAppLastUpdateDate: (appLastUpdateDate: string) => void
  setIsAutoMaskWordsListEnabled: (isEnabled: boolean) => void
  setAutoMaskWordsList: (text: string) => void
  setHistoryDetectLanguagesEnabledList: (words: string[]) => void
  setAppToursCompletedList: (words: string[]) => void
  setAppToursSkippedList: (words: string[]) => void
  setHistoryDetectLanguagesPrioritizedList: (words: string[]) => void
  setAppDataDir: (appDataDir: string) => void // Keep if used for other general app data
  setIsAutoCloseOnCopyPaste: (isEnabled: boolean) => void
  setClipNotesHoverCardsDelayMS: (delay: number) => void
  setClipNotesMaxWidth: (width: number) => void
  setClipNotesMaxHeight: (height: number) => void
  setIsClipNotesHoverCardsEnabled: (isEnabled: boolean) => void
  setIsAutoPreviewLinkCardsEnabled: (isEnabled: boolean) => void
  setIsAutoGenerateLinkCardsEnabled: (isEnabled: boolean) => void
  setIsAutoFavoriteOnDoubleCopyEnabled: (isEnabled: boolean) => void
  setIsLeftClickTrayToOpenEnabledOnWindows: (isEnabled: boolean) => void
  setIsLeftClickTrayDisabledOnWindows: (isEnabled: boolean) => void
  setIsSearchNameOrLabelOnly: (isEnabled: boolean) => void
  initConstants: (CONST: Constants) => void
  setIsShowCollectionNameOnNavBar: (isEnabled: boolean) => void
  setIsShowDisabledCollectionsOnNavBarMenu: (isEnabled: boolean) => void
  setIsSkipAutoStartPrompt: (isEnabled: boolean) => void
  setIsAnonymousAnalyticsEnabled: (isEnabled: boolean) => Promise<boolean>
  setUserSelectedLanguage: (language: string) => void
  setIsIdleScreenAutoLockEnabled: (isEnabled: boolean) => void
  setIdleScreenAutoLockTimeInMinutes: (time: number | null) => void
  setIsShowHistoryCaptureOnLockedScreen: (isEnabled: boolean) => void
  setScreenLockPassCode: (passCode: string | null) => void
  setScreenLockPassCodeLength: (length: number) => void
  setScreenLockResetTempPassCode: (tempPassCode: string | null) => void
  setScreenLockRecoveryPasswordMasked: (backupPasswordMasked: string | null) => void
  setIsAppLocked: (isLocked: boolean) => void
  setIsScreenLockPassCodeRequireOnStart: (isRequire: boolean) => void
  setIsHideMacOSDockIcon: (isHideMacOSDockIcon: boolean) => void
  setIsKeepMainWindowClosedOnRestartEnabled: (isEnabled: boolean) => void
  setIsHideCollectionsOnNavBar: (isEnabled: boolean) => void
  setIsShowNavBarItemsOnHoverOnly: (isEnabled: boolean) => void
  setIsImageCaptureDisabled: (isEnabled: boolean) => void
  setIsMenuItemCopyOnlyEnabled: (isEnabled: boolean) => void
  setIsNoteIconsEnabled: (isEnabled: boolean) => void
  setDefaultNoteIconType: (iconType: NoteIconType) => void
  setIsHistoryPanelVisibleOnly: (isVisible: boolean) => void
  setIsSavedClipsPanelVisibleOnly: (isVisible: boolean) => void
  setShowBothPanels: (isVisible: boolean) => void
  setIsSimplifiedLayout: (isEnabled: boolean) => void
  setIsMainWindowOnTop: (isEnabled: boolean) => void
  setIsQuickPasteCopyOnly: (isEnabled: boolean) => void
  setIsQuickPasteAutoClose: (isEnabled: boolean) => void
  setIsSingleClickToCopyPaste: (isEnabled: boolean) => void
  setIsMultipleClipsOpenEnabled: (isEnabled: boolean) => void
  setIsSingleClickKeyboardFocus: (isEnabled: boolean) => void
  setIsSingleClickToCopyPasteQuickWindow: (isEnabled: boolean) => void
  setIsKeepPinnedOnClearEnabled: (isEnabled: boolean) => void
  setIsKeepStarredOnClearEnabled: (isEnabled: boolean) => void
  hashPassword: (pass: string) => Promise<string>
  isNotTourCompletedOrSkipped: (tourName: string) => boolean
  verifyPassword: (pass: string, hash: string) => Promise<boolean>
  storePassword: (name: string, pass: string) => Promise<string>
  getStoredPassword: (name: string) => Promise<string | null>
  verifyStoredPassword: (name: string, pass: string) => Promise<string>
  deleteStoredPassword: (name: string) => Promise<boolean>
  updateSetting: (name: string, value: string | boolean | number | null) => void
  checkForUpdate: (isManualCheck?: boolean) => void
  resetCheckForUpdate: () => void
  shouldSkipVersionCheck: (newVersion: string, isManualCheck?: boolean) => boolean
  setUpdaterRemindLater: (isReset?: boolean) => void
  setUpdaterSkipVersion: (skipVersion: string | null) => void
  installUpdate: () => void
  syncStateUpdate: (name: string, value: any) => void
  relaunchApp: () => void
  initSettings: (settings: Settings) => void
  setClipTextMinLength: (width: number) => void
  setClipTextMaxLength: (height: number) => void
  setHistoryPreviewLineLimit: (limit: number | null) => void
  setProtectedCollections: (ids: string[]) => void
  setHasPinProtectedCollections: (hasPinProtectedCollections: boolean) => Promise<void>
  setGlobalTemplatesEnabled: (isEnabled: boolean) => void
  addGlobalTemplate: (template: { name: string; value: string }) => void
  updateGlobalTemplate: (template: {
    id: string
    name?: string
    value?: string
    isEnabled?: boolean
  }) => void
  deleteGlobalTemplate: (templateId: string) => void
  toggleGlobalTemplateEnabledState: (templateId: string) => void
  setIsDoubleClickTrayToOpenEnabledOnWindows: (isEnabled: boolean) => void
  setIsSpecialCopyPasteHistoryEnabled: (isEnabled: boolean) => void
  setEnabledSpecialPasteOperations: (operations: string[]) => void
  setSpecialPasteCategoriesOrder: (categories: string[]) => void
}

const initialState: SettingsStoreState & Settings = {
  ...defaultOptions,
  setOption: () => Promise.resolve(),
  appLastUpdateVersion: '0.0.1',
  appLastUpdateDate: '',
  isAppReady: false,
  appDataDir: '', // Default app data dir if needed for other things
  isPortable: false,
  customDbPath: null,
  isCustomDbPathValid: null,
  customDbPathError: null,
  dbRelocationInProgress: false,
  isHistoryEnabled: true,
  isFirstRun: true,
  historyDetectLanguagesEnabledList: [],
  appToursCompletedList: [],
  appToursSkippedList: [],
  historyDetectLanguagesPrioritizedList: [],
  historyExclusionList: '',
  historyExclusionAppList: '',
  isHideCollectionsOnNavBar: false,
  isShowNavBarItemsOnHoverOnly: false,
  isKeepMainWindowClosedOnRestartEnabled: false,
  isExclusionListEnabled: false,
  isExclusionAppListEnabled: false,
  isAutoClearSettingsEnabled: false,
  isAutoMaskWordsListEnabled: false,
  isHideMacOSDockIcon: false,
  isNotTourCompletedOrSkipped: () => false,
  autoMaskWordsList: '',
  isHistoryDetectLanguageEnabled: true,
  historyDetectLanguageMinLines: 3,
  autoClearSettingsDuration: 1,
  autoClearSettingsDurationType: 'months',
  copyPasteDelay: 0,
  copyPasteSequencePinnedDelay: 3,
  copyPasteSequenceIsReversOrder: false,
  pasteSequenceEachSeparator: '',
  isSearchNameOrLabelOnly: true,
  isAutoCloseOnCopyPaste: false,
  isAutoPreviewLinkCardsEnabled: true,
  isAutoGenerateLinkCardsEnabled: true,
  isAutoFavoriteOnDoubleCopyEnabled: true,
  isShowCollectionNameOnNavBar: true,
  isShowDisabledCollectionsOnNavBarMenu: true,
  isClipNotesHoverCardsEnabled: true,
  clipNotesHoverCardsDelayMS: 2000,
  clipNotesMaxWidth: 220,
  clipNotesMaxHeight: 120,
  isSkipAutoStartPrompt: false,
  isAnonymousAnalyticsEnabled: true,
  isAnalyticsPreferenceReady: false,
  userSelectedLanguage: '',
  isHistoryAutoUpdateOnCaputureEnabled: true,
  isHistoryAutoTrimOnCaputureEnabled: true,
  isIdleScreenAutoLockEnabled: false,
  idleScreenAutoLockTimeInMinutes: null,
  isShowHistoryCaptureOnLockedScreen: false,
  screenLockPassCode: null,
  screenLockPassCodeLength: 0,
  screenLockRecoveryPasswordMasked: null,
  isAppLocked: false,
  isScreenLockPassCodeRequireOnStart: false,
  isFirstRunAfterUpdate: false,
  clipTextMinLength: 0,
  clipTextMaxLength: 5000,
  historyPreviewLineLimit: null,
  isImageCaptureDisabled: false,
  isMenuItemCopyOnlyEnabled: false,
  isNoteIconsEnabled: true,
  defaultNoteIconType: NOTE_ICON_TYPES.MESSAGE,
  isHistoryPanelVisibleOnly: false,
  isSavedClipsPanelVisibleOnly: false,
  isSimplifiedLayout: true,
  isMainWindowOnTop: false,
  isSingleClickToCopyPaste: false,
  isMultipleClipsOpenEnabled: false,
  isSingleClickKeyboardFocus: false,
  isSingleClickToCopyPasteQuickWindow: false,
  isQuickPasteCopyOnly: false,
  isQuickPasteAutoClose: true,
  isKeepPinnedOnClearEnabled: false,
  isKeepStarredOnClearEnabled: false,
  protectedCollections: [],
  hasPinProtectedCollections: false,
  globalTemplatesEnabled: true,
  globalTemplates: [],
  isDoubleClickTrayToOpenEnabledOnWindows: false,
  isLeftClickTrayToOpenEnabledOnWindows: false,
  isLeftClickTrayDisabledOnWindows: false,
  isSpecialCopyPasteHistoryEnabled: true,
  enabledSpecialPasteOperations: [...DEFAULT_SPECIAL_PASTE_OPERATIONS],
  specialPasteCategoriesOrder: [...DEFAULT_SPECIAL_PASTE_CATEGORIES],
  setIsDoubleClickTrayToOpenEnabledOnWindows: () => {},
  setIsLeftClickTrayToOpenEnabledOnWindows: () => {},
  setIsLeftClickTrayDisabledOnWindows: () => {},
  setIsSpecialCopyPasteHistoryEnabled: () => {},
  setEnabledSpecialPasteOperations: () => {},
  setSpecialPasteCategoriesOrder: () => {},
  setHasPinProtectedCollections: async () => {},
  CONST: {
    APP_DETECT_LANGUAGES_SUPPORTED: [],
  },
  setClipNotesMaxWidth: () => {},
  setClipNotesMaxHeight: () => {},
  setIsHistoryEnabled: () => {},
  setCopyPasteDelay: () => {},
  setCopyPasteSequencePinnedDelay: () => {},
  setCopyPasteSequenceIsReversOrder: () => {},
  setPasteSequenceEachSeparator: () => {},
  setIsExclusionListEnabled: () => {},
  setHistoryExclusionAppList: () => {},
  setIsExclusionAppListEnabled: () => {},
  setHistoryDetectLanguageMinLines: () => {},
  setAutoClearSettingsDuration: () => {},
  setAutoClearSettingsDurationType: () => {},
  setIsHistoryDetectLanguageEnabled: () => {},
  setIsHideMacOSDockIcon: () => {},
  setHistoryExclusionList: () => {},
  setIsHistoryAutoUpdateOnCaputureEnabled: () => {},
  setIsHistoryAutoTrimOnCaputureEnabled: () => {},
  addToHistoryExclusionAppList: () => {},
  setHistoryDetectLanguagesEnabledList: () => {},
  setAppToursCompletedList: () => {},
  setAppToursSkippedList: () => {},
  setHistoryDetectLanguagesPrioritizedList: () => {},
  setIsAutoClearSettingsEnabled: () => {},
  setIsAutoMaskWordsListEnabled: () => {},
  setIsAutoCloseOnCopyPaste: () => {},
  setIsAutoPreviewLinkCardsEnabled: () => {},
  setIsAutoGenerateLinkCardsEnabled: () => {},
  setIsAutoFavoriteOnDoubleCopyEnabled: () => {},
  setIsSearchNameOrLabelOnly: () => {},
  setAutoMaskWordsList: () => {},
  setIsShowCollectionNameOnNavBar: () => {},
  setIsShowDisabledCollectionsOnNavBarMenu: () => {},
  setIsSkipAutoStartPrompt: () => {},
  setIsAnonymousAnalyticsEnabled: async () => false,
  setIdleScreenAutoLockTimeInMinutes: () => {},
  setIsIdleScreenAutoLockEnabled: () => {},
  setIsShowHistoryCaptureOnLockedScreen: () => {},
  setScreenLockPassCode: () => {},
  setScreenLockPassCodeLength: () => {},
  setScreenLockResetTempPassCode: () => {},
  setScreenLockRecoveryPasswordMasked: () => {},
  setIsAppLocked: () => {},
  setClipNotesHoverCardsDelayMS: () => {},
  setIsClipNotesHoverCardsEnabled: () => {},
  setIsScreenLockPassCodeRequireOnStart: () => {},
  setIsFirstRunAfterUpdate: () => {},
  setIsKeepMainWindowClosedOnRestartEnabled: () => {},
  setIsHideCollectionsOnNavBar: () => {},
  setIsShowNavBarItemsOnHoverOnly: () => {},
  setClipTextMinLength: () => {},
  setClipTextMaxLength: () => {},
  setHistoryPreviewLineLimit: () => {},
  setIsImageCaptureDisabled: () => {},
  setIsMenuItemCopyOnlyEnabled: () => {},
  setIsNoteIconsEnabled: () => {},
  setDefaultNoteIconType: () => {},
  setIsHistoryPanelVisibleOnly: () => {},
  setIsSavedClipsPanelVisibleOnly: () => {},
  setShowBothPanels: () => {},
  setIsSimplifiedLayout: () => {},
  setIsMainWindowOnTop: () => {},
  setIsSingleClickToCopyPaste: () => {},
  setIsMultipleClipsOpenEnabled: () => {},
  setIsSingleClickKeyboardFocus: () => {}, // New setter placeholder
  setIsSingleClickToCopyPasteQuickWindow: () => {},
  setIsQuickPasteCopyOnly: () => {},
  setIsQuickPasteAutoClose: () => {},
  setIsKeepPinnedOnClearEnabled: () => {},
  setIsKeepStarredOnClearEnabled: () => {},
  initConstants: () => {},
  setAppDataDir: () => {}, // Keep if used for other general app data
  setCustomDbPath: () => {},
  validateCustomDbPath: async () => {},
  applyCustomDbPath: async () => '',
  revertToDefaultDbPath: async () => '',
  loadInitialCustomDbPath: async () => {},
  updateSetting: () => {},
  setIsFirstRun: () => {},
  setAppLastUpdateVersion: () => {},
  setAppLastUpdateDate: () => {},
  setUserSelectedLanguage: () => {},
  initSettings: () => {},
  checkForUpdate: () => {},
  resetCheckForUpdate: () => {},
  shouldSkipVersionCheck: () => false,
  setUpdaterRemindLater: () => {},
  setUpdaterSkipVersion: () => {},
  relaunchApp: () => {
    relaunch()
  },
  installUpdate: () => {},
  hashPassword: (password: string): Promise<string> =>
    invoke('hash_password', { password }),
  storePassword: (name: string, password: string): Promise<string> =>
    invoke('store_os_password', { name, password }),
  getStoredPassword: (name: string): Promise<string | null> => {
    try {
      return invoke('get_stored_os_password', { name })
    } catch (e) {
      return Promise.resolve(null)
    }
  },
  syncStateUpdate: () => {},
  verifyStoredPassword: (name: string, password: string): Promise<string> =>
    invoke('verify_os_password', { name, password }),
  deleteStoredPassword: (name: string): Promise<boolean> =>
    invoke('delete_os_password', { name }),
  verifyPassword: (password: string, hash: string): Promise<boolean> =>
    invoke('verify_password', { password, hash }),
  setProtectedCollections: () => {},
  setGlobalTemplatesEnabled: () => {},
  addGlobalTemplate: () => {},
  updateGlobalTemplate: () => {},
  deleteGlobalTemplate: () => {},
  toggleGlobalTemplateEnabledState: () => {},
}

let lastAnalyticsChange = 0

/** Changes with every choice about usage statistics, in any window */
export const getLastAnalyticsChange = () => lastAnalyticsChange

export const settingsStore = createStore<SettingsStoreState & Settings>()((set, get) => ({
  ...initialState,
  setOption: async (name, value) => {
    get().syncStateUpdate(name, value)
    await get().updateSetting(name, value)
  },
  syncStateUpdate: (setting: string, value: string | boolean | number | null) => {
    emitToWindows('settings-store-sync', { setting, value })
  },

  updateSetting: async (name: string, value: string | boolean | number | null) => {
    let settingType
    if (typeof value === 'boolean') {
      settingType = { valueBool: value }
    } else if (typeof value === 'string') {
      settingType = { valueText: value }
    } else if (typeof value === 'number') {
      settingType = { valueInt: value }
    } else {
      settingType = { valueInt: null, valueText: null, valueBool: null }
    }

    try {
      await invoke('update_setting', {
        setting: {
          name,
          ...settingType,
        },
      })

      if (
        name === 'isHistoryEnabled' ||
        name === 'userSelectedLanguage' ||
        name === 'isAppLocked' ||
        name === 'isImageCaptureDisabled' ||
        name === 'isMenuItemCopyOnlyEnabled'
      ) {
        invoke('build_system_menu')
      }

      if (name === 'historyDetectLanguagesEnabledList' && typeof value === 'string') {
        return set(() => ({
          historyDetectLanguagesEnabledList: value.split(',').filter(Boolean),
        }))
      }

      if (name === 'appToursCompletedList' && typeof value === 'string') {
        return set(() => ({
          appToursCompletedList: value.split(',').filter(Boolean),
        }))
      }

      if (name === 'appToursSkippedList' && typeof value === 'string') {
        return set(() => ({
          appToursSkippedList: value.split(',').filter(Boolean),
        }))
      }

      if (name === 'historyDetectLanguagesPrioritizedList' && typeof value === 'string') {
        return set(() => ({
          historyDetectLanguagesPrioritizedList: value.split(',').filter(Boolean),
        }))
      }

      if (name === 'protectedCollections' && typeof value === 'string') {
        return set(() => ({
          protectedCollections: value.split(',').filter(Boolean),
        }))
      }

      if (name === 'globalTemplates' && typeof value === 'string') {
        try {
          const parsedTemplates = JSON.parse(value)
          return set(() => ({
            globalTemplates: Array.isArray(parsedTemplates) ? parsedTemplates : [],
          }))
        } catch (e) {
          console.error('Failed to parse globalTemplates from settings:', e)
          return set(() => ({ globalTemplates: [] })) // Fallback to empty array on parse error
        }
      }

      if (name === 'enabledSpecialPasteOperations' && typeof value === 'string') {
        return set(() => ({
          enabledSpecialPasteOperations: value.split(',').filter(Boolean),
        }))
      }

      if (name === 'specialPasteCategoriesOrder' && typeof value === 'string') {
        return set(() => ({
          specialPasteCategoriesOrder: value.split(',').filter(Boolean),
        }))
      }

      return set(() => ({ [name]: value }))
    } catch (e) {
      console.error(e)
    }
  },
  setIsHistoryAutoTrimOnCaputureEnabled: async (
    isHistoryAutoTrimOnCaputureEnabled: boolean
  ) => {
    return get().updateSetting(
      'isHistoryAutoTrimOnCaputureEnabled',
      isHistoryAutoTrimOnCaputureEnabled
    )
  },
  setIsHistoryAutoUpdateOnCaputureEnabled: async (
    isHistoryAutoUpdateOnCaputureEnabled: boolean
  ) => {
    get().syncStateUpdate(
      'isHistoryAutoUpdateOnCaputureEnabled',
      isHistoryAutoUpdateOnCaputureEnabled
    )
    return get().updateSetting(
      'isHistoryAutoUpdateOnCaputureEnabled',
      isHistoryAutoUpdateOnCaputureEnabled
    )
  },
  setIsHistoryEnabled: async (isHistoryEnabled: boolean) => {
    get().syncStateUpdate('isHistoryEnabled', isHistoryEnabled)
    return get().updateSetting('isHistoryEnabled', isHistoryEnabled)
  },
  setIsHistoryDetectLanguageEnabled: async (isEnabled: boolean) => {
    return get().updateSetting('isHistoryDetectLanguageEnabled', isEnabled)
  },
  setHistoryDetectLanguageMinLines: async (lines: number) => {
    return get().updateSetting('historyDetectLanguageMinLines', lines)
  },
  setHistoryExclusionList: async (text: string) => {
    return get().updateSetting('historyExclusionList', text)
  },
  setHistoryExclusionAppList: async (text: string) => {
    return get().updateSetting('historyExclusionAppList', text)
  },
  addToHistoryExclusionAppList: async (text: string) => {
    const { historyExclusionAppList } = get()
    const list = historyExclusionAppList.split('\n').filter(Boolean)
    list.push(text)
    const newList = Array.from(new Set(list)).join('\n')
    return get().updateSetting('historyExclusionAppList', newList)
  },
  setAutoMaskWordsList: async (text: string) => {
    return get().updateSetting('autoMaskWordsList', text)
  },
  setUserSelectedLanguage: async (text: string) => {
    get().syncStateUpdate('userSelectedLanguage', text)
    return get().updateSetting('userSelectedLanguage', text)
  },
  setAutoClearSettingsDuration: async (duration: number) => {
    return get().updateSetting('autoClearSettingsDuration', duration)
  },
  setAutoClearSettingsDurationType: async (type: string) => {
    return get().updateSetting('autoClearSettingsDurationType', type)
  },
  setIsAutoMaskWordsListEnabled: async (isEnabled: boolean) => {
    return get().updateSetting('isAutoMaskWordsListEnabled', isEnabled)
  },
  setIsAutoCloseOnCopyPaste: async (isEnabled: boolean) => {
    return get().updateSetting('isAutoCloseOnCopyPaste', isEnabled)
  },
  setIsSearchNameOrLabelOnly: async (isEnabled: boolean) => {
    return get().updateSetting('isSearchNameOrLabelOnly', isEnabled)
  },
  setIsAutoClearSettingsEnabled: async (isEnabled: boolean) => {
    return get().updateSetting('isAutoClearSettingsEnabled', isEnabled)
  },
  setIsAutoPreviewLinkCardsEnabled: async (isEnabled: boolean) => {
    return get().updateSetting('isAutoPreviewLinkCardsEnabled', isEnabled)
  },
  setIsAutoGenerateLinkCardsEnabled: async (isEnabled: boolean) => {
    return get().updateSetting('isAutoGenerateLinkCardsEnabled', isEnabled)
  },
  setIsAutoFavoriteOnDoubleCopyEnabled: async (isEnabled: boolean) => {
    return get().updateSetting('isAutoFavoriteOnDoubleCopyEnabled', isEnabled)
  },
  setIsExclusionListEnabled: async (isEnabled: boolean) => {
    return get().updateSetting('isExclusionListEnabled', isEnabled)
  },
  setIsExclusionAppListEnabled: async (isEnabled: boolean) => {
    return get().updateSetting('isExclusionAppListEnabled', isEnabled)
  },
  setIsShowCollectionNameOnNavBar: async (isEnabled: boolean) => {
    return get().updateSetting('isShowCollectionNameOnNavBar', isEnabled)
  },
  setIsSkipAutoStartPrompt: async (isEnabled: boolean) => {
    return get().updateSetting('isSkipAutoStartPrompt', isEnabled)
  },
  setIsAnonymousAnalyticsEnabled: async (isEnabled: boolean) => {
    const applyToAllWindows = (value: boolean) => {
      rememberAnalyticsChoice(value)
      // Ready: settings that are still loading must not replace this choice
      set(() => ({
        isAnonymousAnalyticsEnabled: value,
        isAnalyticsPreferenceReady: true,
      }))
      get().syncStateUpdate('isAnonymousAnalyticsEnabled', value)
    }

    const change = ++lastAnalyticsChange

    // Takes effect at once, before it is saved
    applyToAllWindows(isEnabled)

    // Not updateSetting(): it hides save errors. Choices are saved in the order they are
    // made, in all windows, because update_setting runs on the main thread.
    try {
      await invoke('update_setting', {
        setting: { name: 'isAnonymousAnalyticsEnabled', valueBool: isEnabled },
      })
      return true
    } catch (e) {
      console.error('save analytics preference error', e)

      // A newer choice has replaced this one
      if (change !== lastAnalyticsChange) return true

      // Never stay on without a saved choice
      if (isEnabled) {
        applyToAllWindows(false)
      }
      return false
    }
  },
  setIsShowDisabledCollectionsOnNavBarMenu: async (isEnabled: boolean) => {
    return get().updateSetting('isShowDisabledCollectionsOnNavBarMenu', isEnabled)
  },
  setHistoryDetectLanguagesEnabledList: async (list: string[]) => {
    return get().updateSetting(
      'historyDetectLanguagesEnabledList',
      list.filter(Boolean).join()
    )
  },
  setAppToursCompletedList: async (list: string[]) => {
    return get().updateSetting('appToursCompletedList', list.filter(Boolean).join())
  },
  setAppToursSkippedList: async (list: string[]) => {
    return get().updateSetting('appToursSkippedList', list.filter(Boolean).join())
  },
  setHistoryDetectLanguagesPrioritizedList: async (list: string[]) => {
    return get().updateSetting(
      'historyDetectLanguagesPrioritizedList',
      list.filter(Boolean).join()
    )
  },
  setIsClipNotesHoverCardsEnabled: async (isEnabled: boolean) => {
    return get().updateSetting('isClipNotesHoverCardsEnabled', isEnabled)
  },
  setClipNotesHoverCardsDelayMS: async (delay: number) => {
    return get().updateSetting('clipNotesHoverCardsDelayMS', delay)
  },
  setClipNotesMaxHeight: async (height: number) => {
    return get().updateSetting('clipNotesMaxHeight', height)
  },
  setClipNotesMaxWidth: async (width: number) => {
    return get().updateSetting('clipNotesMaxWidth', width)
  },
  setCopyPasteDelay: async (delay: number) => {
    get().syncStateUpdate('copyPasteDelay', delay)
    return get().updateSetting('copyPasteDelay', delay)
  },
  setCopyPasteSequencePinnedDelay: async (delay: number) => {
    get().syncStateUpdate('copyPasteSequencePinnedDelay', delay)
    return get().updateSetting('copyPasteSequencePinnedDelay', delay)
  },
  setCopyPasteSequenceIsReversOrder: async (isReversOrder: boolean) => {
    get().syncStateUpdate('copyPasteSequenceIsReversOrder', isReversOrder)
    return get().updateSetting('copyPasteSequenceIsReversOrder', isReversOrder)
  },
  setPasteSequenceEachSeparator: async (separator: string) => {
    get().syncStateUpdate('pasteSequenceEachSeparator', separator)
    return get().updateSetting('pasteSequenceEachSeparator', separator)
  },
  setIsIdleScreenAutoLockEnabled: async (isEnabled: boolean) => {
    return get().updateSetting('isIdleScreenAutoLockEnabled', isEnabled)
  },
  setIdleScreenAutoLockTimeInMinutes: async (time: number | null) => {
    return get().updateSetting('idleScreenAutoLockTimeInMinutes', time)
  },
  setIsShowHistoryCaptureOnLockedScreen: async (isEnabled: boolean) => {
    return get().updateSetting('isShowHistoryCaptureOnLockedScreen', isEnabled)
  },
  setScreenLockPassCode: async (passCode: string | null) => {
    get().syncStateUpdate('screenLockPassCode', passCode)
    return get().updateSetting('screenLockPassCode', passCode ? passCode : null)
  },
  setScreenLockPassCodeLength: async (length: number) => {
    return get().updateSetting('screenLockPassCodeLength', length)
  },
  setScreenLockRecoveryPasswordMasked: async (backupPasswordMasked: string | null) => {
    return get().updateSetting('screenLockRecoveryPasswordMasked', backupPasswordMasked)
  },
  setIsAppLocked: async (isLocked: boolean) => {
    return get().updateSetting('isAppLocked', isLocked)
  },
  setIsScreenLockPassCodeRequireOnStart: async (isRequire: boolean) => {
    return get().updateSetting('isScreenLockPassCodeRequireOnStart', isRequire)
  },
  setIsFirstRunAfterUpdate: async (isFirstRunAfterUpdate: boolean) => {
    return get().updateSetting('isFirstRunAfterUpdate', isFirstRunAfterUpdate)
  },
  setIsFirstRun: (isFirstRun: boolean) => {
    return get().updateSetting('isFirstRun', isFirstRun)
  },
  setIsHideMacOSDockIcon: async (isHideMacOSDockIcon: boolean) => {
    return get().updateSetting('isHideMacOSDockIcon', isHideMacOSDockIcon)
  },
  setIsKeepMainWindowClosedOnRestartEnabled: async (isEnabled: boolean) => {
    return get().updateSetting('isKeepMainWindowClosedOnRestartEnabled', isEnabled)
  },
  setIsHideCollectionsOnNavBar: async (isEnabled: boolean) => {
    return get().updateSetting('isHideCollectionsOnNavBar', isEnabled)
  },
  setIsShowNavBarItemsOnHoverOnly: async (isEnabled: boolean) => {
    return get().updateSetting('isShowNavBarItemsOnHoverOnly', isEnabled)
  },
  setClipTextMinLength: async (length: number) => {
    return get().updateSetting('clipTextMinLength', length)
  },
  setClipTextMaxLength: async (length: number) => {
    return get().updateSetting('clipTextMaxLength', length)
  },
  setHistoryPreviewLineLimit: async (limit: number | null) => {
    if (limit === 0) {
      limit = null
    }
    get().syncStateUpdate('historyPreviewLineLimit', limit)
    return get().updateSetting('historyPreviewLineLimit', limit)
  },
  setIsImageCaptureDisabled: async (isEnabled: boolean) => {
    return get().updateSetting('isImageCaptureDisabled', isEnabled)
  },
  setIsMenuItemCopyOnlyEnabled: async (isEnabled: boolean) => {
    return get().updateSetting('isMenuItemCopyOnlyEnabled', isEnabled)
  },
  setIsNoteIconsEnabled: async (isEnabled: boolean) => {
    try {
      return get().updateSetting('isNoteIconsEnabled', isEnabled)
    } catch (error) {
      console.error('Failed to update note icons enabled setting:', error)
      throw error
    }
  },
  setDefaultNoteIconType: async (iconType: NoteIconType) => {
    try {
      return get().updateSetting('defaultNoteIconType', iconType)
    } catch (error) {
      console.error('Failed to update default note icon type setting:', error)
      throw error
    }
  },
  setShowBothPanels: async () => {
    get().updateSetting('isHistoryPanelVisibleOnly', false)
    get().updateSetting('isSavedClipsPanelVisibleOnly', false)
  },
  setIsHistoryPanelVisibleOnly: async (isVisible: boolean) => {
    // When enabling history panel in "panel only" mode, disable the saved clips panel
    const { isSavedClipsPanelVisibleOnly } = get()

    // If we're enabling this panel and the other is also enabled, disable the other
    if (isVisible && isSavedClipsPanelVisibleOnly) {
      await get().updateSetting('isSavedClipsPanelVisibleOnly', false)
    }
    // If we're disabling this panel and the other is also disabled, enable the other
    else if (!isVisible && !isSavedClipsPanelVisibleOnly) {
      await get().updateSetting('isSavedClipsPanelVisibleOnly', true)
    }

    // There is only one panel now, so nothing to split
    invoke('join_windows')
    return get().updateSetting('isHistoryPanelVisibleOnly', isVisible)
  },
  setIsSavedClipsPanelVisibleOnly: async (isVisible: boolean) => {
    // When enabling saved clips panel in "panel only" mode, disable the history panel
    const { isHistoryPanelVisibleOnly } = get()

    // If we're enabling this panel and the other is also enabled, disable the other
    if (isVisible && isHistoryPanelVisibleOnly) {
      await get().updateSetting('isHistoryPanelVisibleOnly', false)
    }
    // If we're disabling this panel and the other is also disabled, enable the other
    else if (!isVisible && !isHistoryPanelVisibleOnly) {
      await get().updateSetting('isHistoryPanelVisibleOnly', true)
    }

    // There is only one panel now, so nothing to split
    invoke('join_windows')
    return get().updateSetting('isSavedClipsPanelVisibleOnly', isVisible)
  },
  setIsSimplifiedLayout: async (isEnabled: boolean) => {
    return get().updateSetting('isSimplifiedLayout', isEnabled)
  },
  setIsMainWindowOnTop: async (isEnabled: boolean) => {
    return get().updateSetting('isMainWindowOnTop', isEnabled)
  },
  setIsSingleClickToCopyPaste: async (isEnabled: boolean) => {
    get().syncStateUpdate('isSingleClickToCopyPaste', isEnabled)
    if (isEnabled && get().isSingleClickKeyboardFocus) {
      // Mutual exclusivity check
      await get().updateSetting('isSingleClickKeyboardFocus', false)
      get().syncStateUpdate('isSingleClickKeyboardFocus', false)
    }
    return get().updateSetting('isSingleClickToCopyPaste', isEnabled)
  },
  setIsMultipleClipsOpenEnabled: async (isEnabled: boolean) => {
    await get().updateSetting('isMultipleClipsOpenEnabled', isEnabled)
    // It could not be saved
    if (get().isMultipleClipsOpenEnabled !== isEnabled) return

    if (!isEnabled) {
      closeAllButLastClip()
    }
    get().syncStateUpdate('isMultipleClipsOpenEnabled', isEnabled)
  },
  setIsSingleClickKeyboardFocus: async (isEnabled: boolean) => {
    // New setter implementation
    get().syncStateUpdate('isSingleClickKeyboardFocus', isEnabled)
    if (isEnabled && get().isSingleClickToCopyPaste) {
      // Mutual exclusivity check
      await get().updateSetting('isSingleClickToCopyPaste', false)
      get().syncStateUpdate('isSingleClickToCopyPaste', false)
    }
    return get().updateSetting('isSingleClickKeyboardFocus', isEnabled)
  },
  setIsSingleClickToCopyPasteQuickWindow: async (isEnabled: boolean) => {
    get().syncStateUpdate('isSingleClickToCopyPasteQuickWindow', isEnabled)
    return get().updateSetting('isSingleClickToCopyPasteQuickWindow', isEnabled)
  },
  setIsQuickPasteCopyOnly: async (isEnabled: boolean) => {
    get().syncStateUpdate('isQuickPasteCopyOnly', isEnabled)
    return get().updateSetting('isQuickPasteCopyOnly', isEnabled)
  },
  setIsQuickPasteAutoClose: async (isEnabled: boolean) => {
    get().syncStateUpdate('isQuickPasteAutoClose', isEnabled)
    return get().updateSetting('isQuickPasteAutoClose', isEnabled)
  },
  setIsKeepPinnedOnClearEnabled: async (isEnabled: boolean) => {
    get().syncStateUpdate('isKeepPinnedOnClearEnabled', isEnabled)
    return get().updateSetting('isKeepPinnedOnClearEnabled', isEnabled)
  },
  setIsKeepStarredOnClearEnabled: async (isEnabled: boolean) => {
    get().syncStateUpdate('isKeepStarredOnClearEnabled', isEnabled)
    return get().updateSetting('isKeepStarredOnClearEnabled', isEnabled)
  },
  setGlobalTemplatesEnabled: async (isEnabled: boolean) => {
    get().syncStateUpdate('globalTemplatesEnabled', isEnabled)
    return get().updateSetting('globalTemplatesEnabled', isEnabled)
  },
  addGlobalTemplate: async (template: { name: string; value: string }) => {
    const newTemplate = {
      id: Date.now().toString(),
      name: template.name,
      value: template.value,
      isEnabled: true,
    }
    const currentTemplates = get().globalTemplates || []
    const updatedTemplates = [...currentTemplates, newTemplate]
    get().syncStateUpdate('globalTemplates', updatedTemplates)

    // Do not persist templates with empty name or value
    if (newTemplate.name.trim() === '' || newTemplate.value.trim() === '') {
      return
    }

    return get().updateSetting('globalTemplates', JSON.stringify(updatedTemplates))
  },
  updateGlobalTemplate: async (templateToUpdate: {
    id: string
    name?: string
    value?: string
    isEnabled?: boolean
  }) => {
    const currentTemplates = get().globalTemplates || []

    const updatedTemplates = currentTemplates.map(t =>
      t.id === templateToUpdate.id
        ? {
            ...t,
            ...templateToUpdate,
            ...(typeof templateToUpdate.name === 'string' && {
              name: templateToUpdate.name.trim(),
            }),
          }
        : t
    )

    return get().updateSetting('globalTemplates', JSON.stringify(updatedTemplates))
  },
  deleteGlobalTemplate: async (templateId: string) => {
    const currentTemplates = get().globalTemplates || []
    const updatedTemplates = currentTemplates.filter(t => t.id !== templateId)
    get().syncStateUpdate('globalTemplates', updatedTemplates)
    return get().updateSetting('globalTemplates', JSON.stringify(updatedTemplates))
  },
  toggleGlobalTemplateEnabledState: async (templateId: string) => {
    const currentTemplates = get().globalTemplates || []
    const updatedTemplates = currentTemplates.map(t =>
      t.id === templateId ? { ...t, isEnabled: !t.isEnabled } : t
    )
    get().syncStateUpdate('globalTemplates', updatedTemplates)
    return get().updateSetting('globalTemplates', JSON.stringify(updatedTemplates))
  },
  setIsDoubleClickTrayToOpenEnabledOnWindows: async (isEnabled: boolean) => {
    return get().updateSetting('isDoubleClickTrayToOpenEnabledOnWindows', isEnabled)
  },
  setIsSpecialCopyPasteHistoryEnabled: async (isEnabled: boolean) => {
    return get().updateSetting('isSpecialCopyPasteHistoryEnabled', isEnabled)
  },
  setEnabledSpecialPasteOperations: async (operations: string[]) => {
    return get().updateSetting('enabledSpecialPasteOperations', operations.join(','))
  },
  setSpecialPasteCategoriesOrder: async (categories: string[]) => {
    return get().updateSetting('specialPasteCategoriesOrder', categories.join(','))
  },
  setIsLeftClickTrayToOpenEnabledOnWindows: async (isEnabled: boolean) => {
    const result = await get().updateSetting(
      'isLeftClickTrayToOpenEnabledOnWindows',
      isEnabled
    )

    // Update the environment variable with current values to avoid race conditions
    const { isLeftClickTrayDisabledOnWindows } = get()
    try {
      await invoke('update_left_click_tray_env', {
        isToggleEnabled: isEnabled,
        isDisabled: isLeftClickTrayDisabledOnWindows,
      })
    } catch (error) {
      console.error('Failed to update left click tray environment variable:', error)
    }

    return result
  },
  setIsLeftClickTrayDisabledOnWindows: async (isDisabled: boolean) => {
    const result = await get().updateSetting(
      'isLeftClickTrayDisabledOnWindows',
      isDisabled
    )

    // Update the environment variable with current values to avoid race conditions
    const { isLeftClickTrayToOpenEnabledOnWindows } = get()
    try {
      await invoke('update_left_click_tray_env', {
        isToggleEnabled: isLeftClickTrayToOpenEnabledOnWindows,
        isDisabled: isDisabled,
      })
    } catch (error) {
      console.error('Failed to update left click tray environment variable:', error)
    }

    return result
  },
  setProtectedCollections: async (ids: string[]) => {
    return get().updateSetting('protectedCollections', ids.join(','))
  },
  setHasPinProtectedCollections: async (hasPinProtectedCollections: boolean) => {
    return get().updateSetting('hasPinProtectedCollections', hasPinProtectedCollections)
  },
  isNotTourCompletedOrSkipped: (tourName: string) => {
    const { appToursCompletedList, appToursSkippedList } = get()
    return (
      !appToursCompletedList.includes(tourName) && !appToursSkippedList.includes(tourName)
    )
  },
  installUpdate: async () => {
    if (get().isPortable) {
      // The installer would install another PasteBar, and leave this one as it is
      await openUrl(LATEST_RELEASE_URL).catch(e =>
        console.error('Open Download Page Error:', e)
      )
      return
    }

    showUpdateInstalling.value = true
    showUpdateError.value = false
    showUpdateErrorPermissionDenied.value = false

    try {
      const update = await check()
      if (!update) {
        throw new Error('No update found')
      }
      // On Windows, PasteBar is closed here and the installer starts it again
      await update.downloadAndInstall()
      showUpdateInstalling.value = false
      showRestartAfterUpdate.value = true
      get().setIsFirstRunAfterUpdate(true)
      if (availableVersionNumber.value) {
        get().setAppLastUpdateVersion(availableVersionNumber.value)
      }
      if (availableVersionDateISO.value) {
        get().setAppLastUpdateDate(availableVersionDateISO.value)
      }

      setTimeout(() => {
        relaunch()
      }, 600)
    } catch (e) {
      console.error('Install Update Error:', e)
      // The updater fails with a text
      const message = (e instanceof Error ? e.message : String(e)).toLowerCase()
      if (
        message.includes('permission') ||
        message.includes('denied')
      ) {
        showUpdateErrorPermissionDenied.value = true
      }
      showUpdateInstalling.value = false
      showUpdateError.value = true
    }
  },
  checkForUpdate: async (isManualCheck?: boolean) => {
    showUpdateChecking.value = true
    try {
      const update = await check()
      // Checked again before it is installed
      await update?.close().catch(() => {})
      await new Promise(resolve => setTimeout(resolve, 1000))

      if (
        update?.version &&
        !get().shouldSkipVersionCheck(update.version, isManualCheck)
      ) {
        availableVersionNumber.value = update.version
        if (update.body && window['markdown']) {
          // @ts-expect-error
          window['markdown'].ready.then(markdown => {
            try {
              const html = markdown.parse(update.body)
              availableVersionBody.value = DOMPurify.sanitize(html as string, {
                USE_PROFILES: { html: true },
              })
            } catch (e) {
              if (import.meta.env.TAURI_ENV_DEBUG) {
                console.error('Markdown Parse Error:', e)
              }
              availableVersionBody.value = null
            }
          })
        } else {
          availableVersionBody.value = null
        }

        if (update.date) {
          // Without the time, which would move it to the day before in some time zones
          const versionDate = update.date.slice(0, 10)
          availableVersionDate.value = dayjs(versionDate).format('DD MMMM, YYYY')
          availableVersionDateISO.value = dayjs(versionDate).format('YYYY-MM-DD')
        }
        showUpdateAvailable.value = true
        showUpdateChecking.value = false
        trackUpdateAvailable(update.version)
      } else {
        if (isManualCheck) {
          showUpdateAppIsLatest.value = true
          setTimeout(() => {
            showUpdateAppIsLatest.value = false
            showUpdateChecking.value = false
          }, 3000)
        } else {
          showUpdateChecking.value = false
        }
      }
    } catch (e) {
      console.error('Check Update Error:', e)
      if (isManualCheck) {
        showUpdateChecking.value = false
        showUpdateAppIsLatest.value = true
        setTimeout(() => {
          showUpdateAppIsLatest.value = false
          showUpdateChecking.value = false
        }, 3000)
      } else {
        showUpdateChecking.value = false
      }
    }
    if (isManualCheck) {
      get().setUpdaterRemindLater(true)
      get().setUpdaterSkipVersion(null)
    }
  },
  shouldSkipVersionCheck: (newVersion: string, isManualCheck?: boolean) => {
    if (isManualCheck) {
      return false
    }

    const remindLater = localStorage.getItem('updaterRemindLater')

    if (remindLater && dayjs().isBefore(remindLater)) {
      return true
    }

    const skipVersion = localStorage.getItem('updaterSkipVersion')

    return Boolean(
      skipVersion &&
        (skipVersion === newVersion || semverCompare(skipVersion, newVersion) >= 0)
    )
  },
  setUpdaterRemindLater: (isReset?: boolean) => {
    if (isReset) {
      localStorage.removeItem('updaterRemindLater')
      return
    }
    localStorage.setItem('updaterRemindLater', dayjs().add(3, 'day').format('YYYY-MM-DD'))
    get().resetCheckForUpdate()
  },
  setUpdaterSkipVersion: (skipVersion: string | null) => {
    if (skipVersion === null) {
      localStorage.removeItem('updaterSkipVersion')
      return
    }
    localStorage.setItem('updaterSkipVersion', skipVersion)
    get().resetCheckForUpdate()
  },
  resetCheckForUpdate: () => {
    showUpdateAvailable.value = false
    showUpdateAppIsLatest.value = false
    showRestartAfterUpdate.value = false
    showUpdateInstalling.value = false
    showUpdateError.value = false
    availableVersionNumber.value = null
    availableVersionBody.value = null
    availableVersionDate.value = null
    availableVersionDateISO.value = null
  },
  initConstants: (CONST: Constants) => set(() => ({ CONST })),
  setAppDataDir: (
    appDataDir: string // Keep if used for other general app data
  ) =>
    set(() => ({
      appDataDir,
    })),
  // Actions for custom DB path
  setCustomDbPath: (path: string | null) =>
    set({ customDbPath: path, isCustomDbPathValid: null, customDbPathError: null }),
  loadInitialCustomDbPath: async () => {
    try {
      const path = await invoke('cmd_get_custom_db_path')
      set({ customDbPath: path as string | null })
    } catch (error) {
      console.error('Failed to load initial custom DB path:', error)
      set({ customDbPathError: 'Failed to load custom DB path setting.' })
    }
  },
  validateCustomDbPath: async (path: string) => {
    set({
      dbRelocationInProgress: true,
      customDbPathError: null,
      isCustomDbPathValid: null,
    })
    try {
      await invoke('cmd_validate_custom_db_path', { pathStr: path })
      set({ isCustomDbPathValid: true, dbRelocationInProgress: false })
    } catch (error) {
      console.error('Custom DB path validation failed:', error)
      set({
        isCustomDbPathValid: false,
        customDbPathError: error as string,
        dbRelocationInProgress: false,
      })
    }
  },
  applyCustomDbPath: async (newPath: string, operation: 'copy' | 'none') => {
    set({ dbRelocationInProgress: true, customDbPathError: null })
    try {
      const message = await invoke('cmd_set_and_relocate_data', {
        newParentDirPath: newPath,
        operation,
      })
      set({
        customDbPath: newPath,
        isCustomDbPathValid: true,
        dbRelocationInProgress: false,
      })
      return message as string
    } catch (error) {
      console.error('Failed to apply custom DB path:', error)
      set({ customDbPathError: error as string, dbRelocationInProgress: false })
      throw error
    }
  },
  revertToDefaultDbPath: async () => {
    set({ dbRelocationInProgress: true, customDbPathError: null })
    try {
      const message = await invoke('cmd_revert_to_default_data_location')
      set({
        customDbPath: null,
        isCustomDbPathValid: null,
        dbRelocationInProgress: false,
      })
      return message as string
    } catch (error) {
      console.error('Failed to revert to default DB path:', error)
      set({ customDbPathError: error as string, dbRelocationInProgress: false })
      throw error
    }
  },
  setAppLastUpdateVersion: (appLastUpdateVersion: string) => {
    return get().updateSetting('appLastUpdateVersion', appLastUpdateVersion)
  },
  setAppLastUpdateDate: (appLastUpdateDate: string) => {
    return get().updateSetting('appLastUpdateDate', appLastUpdateDate)
  },
  initSettings: (settings: Settings) => {
    const newInitSettings = Object.keys(initialState).reduce(
      (acc: Settings, key: string) => {
        if (
          typeof settings[key as keyof Settings] !== 'undefined' &&
          settings[key as keyof Settings] !== null
        ) {
          // @ts-expect-error
          acc[key as keyof Settings] = settings[key as keyof Settings]
        }
        return acc
      },
      {} as Settings
    )

    // Parse globalTemplates if it's a string from loaded settings
    if (
      newInitSettings.globalTemplates &&
      typeof newInitSettings.globalTemplates === 'string'
    ) {
      try {
        const parsed = JSON.parse(newInitSettings.globalTemplates as string) // Explicit cast
        newInitSettings.globalTemplates = Array.isArray(parsed) ? parsed : []
      } catch (e) {
        console.error(
          'Error parsing globalTemplates from storage during initSettings:',
          e
        )
        newInitSettings.globalTemplates = [] // Fallback to empty array
      }
    } else if (!Array.isArray(newInitSettings.globalTemplates)) {
      // Ensure it's an array if it's not a string (e.g. null, undefined, or already an object but not array)
      newInitSettings.globalTemplates = []
    }

    set(prev => ({
      ...prev,
      ...newInitSettings,
      // A choice received from another window is newer than the settings being loaded.
      // If the key was never stored, keep the default.
      isAnonymousAnalyticsEnabled:
        !prev.isAnalyticsPreferenceReady &&
        typeof newInitSettings.isAnonymousAnalyticsEnabled === 'boolean'
          ? newInitSettings.isAnonymousAnalyticsEnabled
          : prev.isAnonymousAnalyticsEnabled !== false,
      // Only after DB hydrate may analytics treat the preference as authoritative
      isAnalyticsPreferenceReady: true,
    }))
  },
}))

export const listenToSettingsStoreEvents = listenToWindows('settings-store-sync', async event => {
  const { payload } = event
  const { setting, value } = payload as {
    setting: string
    value: string | boolean | number | null
  }
  if (
    (window.isHistoryWindow && event.windowLabel !== 'history') ||
    (window.isMainWindow && event.windowLabel !== 'main')
  ) {
    // The main window sends the statistics, so it has to know at once
    if (
      setting === 'isAnonymousAnalyticsEnabled' &&
      typeof value === 'boolean'
    ) {
      // Replaces a choice of this window that is still being saved
      lastAnalyticsChange++
      settingsStore.setState({
        isAnonymousAnalyticsEnabled: value,
        isAnalyticsPreferenceReady: true,
      })
      return
    }

    if (
      setting === 'userSelectedLanguage' &&
      getWantedLanguage() !== value &&
      typeof value === 'string'
    ) {
      switchLanguage(value, true)
      return
    }
    if (isOptionName(setting)) {
      settingsStore.setState({ [setting]: value } as Partial<Options>)
      return
    }
    // The boards can be in the other window
    if (setting === 'isMultipleClipsOpenEnabled' && typeof value === 'boolean') {
      settingsStore.setState({ isMultipleClipsOpenEnabled: value })
      if (!value) {
        closeAllButLastClip()
      }
      return
    }
    if (
      setting === 'copyPasteDelay' &&
      settingsStore.getState().copyPasteDelay !== value &&
      typeof value === 'number'
    ) {
      settingsStore.setState({ copyPasteDelay: value })
      return
    }
    if (
      setting === 'copyPasteSequencePinnedDelay' &&
      settingsStore.getState().copyPasteSequencePinnedDelay !== value &&
      typeof value === 'number'
    ) {
      settingsStore.setState({ copyPasteSequencePinnedDelay: value })
      return
    }
    if (
      setting === 'copyPasteSequenceIsReversOrder' &&
      settingsStore.getState().copyPasteSequenceIsReversOrder !== value &&
      typeof value === 'boolean'
    ) {
      settingsStore.setState({ copyPasteSequenceIsReversOrder: value })
      return
    }
    if (
      setting === 'pasteSequenceEachSeparator' &&
      settingsStore.getState().pasteSequenceEachSeparator !== value &&
      typeof value === 'string'
    ) {
      settingsStore.setState({ pasteSequenceEachSeparator: value })
      return
    }
    if (
      setting === 'isHistoryEnabled' &&
      settingsStore.getState().isHistoryEnabled !== value &&
      typeof value === 'boolean'
    ) {
      settingsStore.setState({ isHistoryEnabled: value })
      return
    }
    if (
      setting === 'isHistoryAutoUpdateOnCaputureEnabled' &&
      settingsStore.getState().isHistoryAutoUpdateOnCaputureEnabled !== value &&
      typeof value === 'boolean'
    ) {
      settingsStore.setState({ isHistoryAutoUpdateOnCaputureEnabled: value })
      return
    }
    if (
      setting === 'screenLockPassCode' &&
      settingsStore.getState().screenLockPassCode !== value &&
      typeof value === 'string'
    ) {
      settingsStore.setState({ screenLockPassCode: value })
      return
    }
  }
})

export const settingsStoreAtom = atomWithStore(settingsStore)

export { showUpdateAppIsLatest, showUpdateChecking }

if (import.meta.env.TAURI_ENV_DEBUG) {
  // @ts-expect-error
  window.settingsStore = settingsStore
}

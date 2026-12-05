import { useEffect } from 'react'
import {
  openOnBoardingTourName,
  settingsStoreAtom,
  uiStoreAtom,
  WHATS_NEW_TOUR,
  WHATS_NEW_VERSION,
} from '~/store'
import { useAtomValue } from 'jotai'
import { Settings, Sparkles } from 'lucide-react'
import { useTranslation } from 'react-i18next'
import { NavLink, Outlet, useLocation } from 'react-router-dom'

import { trackSettingsOpened } from '~/lib/analytics'

import Spacer from '~/components/atoms/spacer'
import {
  SplitPanePrimary,
  SplitPaneSecondary,
  SplitView,
} from '~/components/libs/split-view'
import { Box, Button, Flex, Separator, Text } from '~/components/ui'

import { MainContainer } from '../../layout/Layout'
import { FindSettings } from './FindSettings'

export default function AppSettingsPage() {
  const { returnRoute } = useAtomValue(uiStoreAtom)
  const { isSimplifiedLayout } = useAtomValue(settingsStoreAtom)
  const { t } = useTranslation()
  const location = useLocation()

  useEffect(() => {
    const section =
      location.pathname.replace('/app-settings', '').replace(/^\//, '') || 'root'
    trackSettingsOpened(section)
  }, [location.pathname])

  return (
    <MainContainer>
      <Box className="w-full">
        <SplitView
          minSize={290}
          maxSize={360}
          defaultSize={290}
          autoSaveId="app-main-panel-settings"
        >
          <SplitPanePrimary>
            <Box
              className={`${
                isSimplifiedLayout
                  ? 'h-[calc(100vh-var(--title-bar))]'
                  : 'h-[calc(100vh-var(--title-bar)-30px)] shadow-sm rounded-xl'
              } flex flex-col bg-slate-200 dark:bg-gray-800 dark:border-gray-700 dark:shadow-slate-700/[.8] py-6 px-3 pr-3`}
            >
              {/* Scrolls in a short window, so that the link below stays in it. Not the class
                  overflow-y-auto, which a style turns off while a dialog is open. */}
              <Box
                className="animate-in fade-in min-h-0 flex-1"
                style={{ overflowY: 'auto' }}
              >
                <Box className="flex flex-rowrounded-md p-0 items-center justify-end pr-5 h-[40px]">
                  <Text className="text-lg font-semibold text-center flex items-center">
                    <Settings className="mr-2" />
                    {t('PasteBar Settings', { ns: 'settings' })}
                  </Text>
                </Box>
                <Spacer h={3} />

                <FindSettings />

                <NavLink
                  to="/app-settings/history"
                  replace
                  id="app-settings-history_tour"
                >
                  {({ isActive }) => (
                    <Text
                      className={`pr-5 py-3 text-lg justify-end text-right items-center animate fade-in transition-fonts duration-100 dark:!text-slate-400 ${
                        isActive &&
                        '!font-bold text-[19px] dark:!text-slate-300 !_text-slate-600'
                      }`}
                    >
                      {t('Clipboard History Settings', { ns: 'settings' })}
                    </Text>
                  )}
                </NavLink>

                <NavLink
                  to="/app-settings/collections"
                  replace
                  id="app-settings-collections_tour"
                >
                  {({ isActive }) => (
                    <Text
                      className={`pr-5 text-right py-3 text-lg justify-end items-center animate fade-in transition-fonts duration-100 dark:!text-slate-400 ${
                        isActive &&
                        '!font-bold text-[19px] dark:!text-slate-300 !_text-slate-600'
                      }`}
                    >
                      {t('Manage Collections', { ns: 'settings' })}
                    </Text>
                  )}
                </NavLink>

                <NavLink
                  to="/app-settings/preferences"
                  replace
                  id="app-settings-preferences_tour"
                >
                  {({ isActive }) => (
                    <Text
                      className={`pr-5 text-right py-3 text-lg justify-end items-center animate fade-in transition-fonts duration-100 dark:!text-slate-400 ${
                        isActive &&
                        '!font-bold text-[19px] dark:!text-slate-300 !_text-slate-600'
                      }`}
                    >
                      {t('User Preferences', { ns: 'settings' })}
                    </Text>
                  )}
                </NavLink>

                <NavLink
                  to="/app-settings/backup-restore"
                  replace
                  id="app-settings-backup-restore_tour"
                >
                  {({ isActive }) => (
                    <Text
                      className={`pr-5 text-right py-3 text-lg justify-end items-center animate fade-in transition-fonts duration-100 dark:!text-slate-400 ${
                        isActive &&
                        '!font-bold text-[19px] dark:!text-slate-300 !_text-slate-600'
                      }`}
                    >
                      {t('Backup and Restore', { ns: 'backuprestore' })}
                    </Text>
                  )}
                </NavLink>

                <NavLink
                  to="/app-settings/security"
                  replace
                  id="app-settings-security_tour"
                >
                  {({ isActive }) => (
                    <Text
                      className={`pr-5 text-right py-3 text-lg justify-end items-center animate fade-in transition-fonts duration-100 dark:!text-slate-400 ${
                        isActive &&
                        '!font-bold text-[19px] dark:!text-slate-300 !_text-slate-600'
                      }`}
                    >
                      {t('Security', { ns: 'settings' })}
                    </Text>
                  )}
                </NavLink>

                <Spacer h={6} />
                <Flex className="mr-5 justify-end">
                  <Separator decorative className="bg-gray-300 dark:bg-gray-600" />
                </Flex>
                <Spacer h={6} />
                <Flex className="justify-end">
                  <NavLink to={returnRoute} replace id="app-settings-back_tour">
                    <Box className="pr-5 font-right text-right py-3 text-md animate fade-in transition-fonts duration-100">
                      <Button
                        variant="secondary"
                        className="text-sm bg-slate-200 dark:bg-slate-700 dark:text-slate-200"
                      >
                        {t('Back', { ns: 'common' })}
                      </Button>
                    </Box>
                  </NavLink>
                </Flex>
              </Box>
              {/* At the bottom of the sidebar */}
              <Box className="shrink-0 pt-3 flex justify-end pr-3">
                <Button
                  variant="link"
                  id="app-settings-whats-new"
                  className="px-2 text-sm font-normal text-slate-500 hover:text-slate-700 dark:text-slate-400 dark:hover:text-slate-200"
                  onClick={() => {
                    openOnBoardingTourName.value = WHATS_NEW_TOUR
                  }}
                >
                  <Sparkles className="mr-1.5 h-4 w-4 shrink-0" />
                  {t("What's New in {{version}}", {
                    ns: 'help',
                    version: WHATS_NEW_VERSION,
                  })}
                </Button>
              </Box>
            </Box>
          </SplitPanePrimary>
          <SplitPaneSecondary>
            <Box
              className={`${
                isSimplifiedLayout
                  ? 'h-[calc(100vh-var(--title-bar))]'
                  : 'h-[calc(100vh-var(--title-bar)-30px)] shadow-sm rounded-xl border-0'
              } flex flex-col ${
                !isSimplifiedLayout
                  ? 'bg-slate-50 dark:bg-gray-800 dark:border-gray-700 dark:shadow-slate-700/[.7]'
                  : ''
              }`}
            >
              <Outlet />
            </Box>
          </SplitPaneSecondary>
        </SplitView>
      </Box>
    </MainContainer>
  )
}

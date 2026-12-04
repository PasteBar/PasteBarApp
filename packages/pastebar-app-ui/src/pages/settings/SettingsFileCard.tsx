import { useState } from 'react'
import { invoke } from '@tauri-apps/api/core'
import { confirm, open } from '@tauri-apps/plugin-dialog'
import { settingsStoreAtom, themeStoreAtom, uiStore } from '~/store'
import { useAtomValue } from 'jotai'
import { Download, Settings, Upload } from 'lucide-react'
import { useTheme } from 'next-themes'
import { useTranslation } from 'react-i18next'

import { useToast } from '~/components/ui/use-toast'
import {
  Box,
  Button,
  Card,
  CardContent,
  CardHeader,
  CardTitle,
  Flex,
  Text,
} from '~/components/ui'

import { fontSizeIncrements } from '~/store/uiStore'

const THEMES = ['light', 'dark', 'system'] as const

/** What only the page saves. Every value can be missing or wrong in a file. */
type PageSettings = {
  theme?: unknown
  fontSize?: unknown
  isSwapPanels?: unknown
  isShowPinned?: unknown
  isShowHistoryPinned?: unknown
}

export function SettingsFileCard({ isDisabled }: { isDisabled: boolean }) {
  const { t } = useTranslation()
  const { toast } = useToast()
  const { theme, setTheme } = useTheme()
  const { setMode } = useAtomValue(themeStoreAtom)
  const { relaunchApp } = useAtomValue(settingsStoreAtom)
  const [isBusy, setIsBusy] = useState(false)

  const showError = (title: string, error: unknown) => {
    console.error(title, error)
    toast({
      id: 'settings-file-error',
      title,
      duration: 6000,
      description: <Box className="word-break">{String(error)}</Box>,
      variant: 'destructive',
    })
  }

  const exportSettings = async () => {
    setIsBusy(true)
    try {
      const { fontSize, isSwapPanels, isShowPinned, isShowHistoryPinned } =
        uiStore.getState()
      const page: PageSettings = {
        theme,
        fontSize,
        isSwapPanels,
        isShowPinned,
        isShowHistoryPinned,
      }
      if (await invoke<boolean>('export_settings', { page })) {
        toast({
          id: 'settings-file-saved',
          title: t('Settings exported', { ns: 'backuprestore' }),
          duration: 3000,
          variant: 'success',
        })
      }
    } catch (error) {
      showError(t('Failed to export the settings', { ns: 'backuprestore' }), error)
    } finally {
      setIsBusy(false)
    }
  }

  const applyPageSettings = (page: PageSettings | null) => {
    const ui = uiStore.getState()
    const newTheme = THEMES.find(name => name === page?.theme)
    if (newTheme) {
      setTheme(newTheme)
      setMode(newTheme)
    }
    const fontSize = fontSizeIncrements.find(size => size === page?.fontSize)
    if (fontSize) ui.setFontSize(fontSize)
    if (typeof page?.isSwapPanels === 'boolean') ui.setIsSwapPanels(page.isSwapPanels)
    if (typeof page?.isShowPinned === 'boolean') ui.setIsShowPinned(page.isShowPinned)
    if (typeof page?.isShowHistoryPinned === 'boolean') {
      ui.setIsShowHistoryPinned(page.isShowHistoryPinned)
    }
  }

  const importSettings = async () => {
    setIsBusy(true)
    try {
      const path = await open({
        multiple: false,
        filters: [
          { name: t('Settings file', { ns: 'backuprestore' }), extensions: ['json'] },
        ],
      })
      if (typeof path !== 'string') return

      const isHistoryDeleted = await invoke<boolean>('check_settings_file', { path })
      const question = [
        t(
          'This replaces your settings with the ones in the file and restarts PasteBar.',
          {
            ns: 'backuprestore',
          }
        ),
        isHistoryDeleted &&
          t(
            'With these settings, old clipboard history items are deleted automatically.',
            {
              ns: 'backuprestore',
            }
          ),
      ]
      const isConfirmed = await confirm(question.filter(Boolean).join('\n\n'), {
        title: t('Import Settings', { ns: 'backuprestore' }),
        kind: 'warning',
      })
      if (!isConfirmed) return

      applyPageSettings(await invoke<PageSettings | null>('import_settings', { path }))
      relaunchApp()
    } catch (error) {
      showError(t('Failed to import the settings', { ns: 'backuprestore' }), error)
    } finally {
      setIsBusy(false)
    }
  }

  return (
    <Box className="animate-in fade-in max-w-xl mt-4">
      <Card data-setting="Export and Import Settings">
        <CardHeader>
          <CardTitle>
            <Flex className="items-center gap-2 justify-start">
              <Settings className="w-5 h-5" />
              {t('Export and Import Settings', { ns: 'backuprestore' })}
            </Flex>
          </CardTitle>
        </CardHeader>
        <CardContent className="space-y-4">
          <Text className="text-sm text-muted-foreground">
            {t(
              'A file with your settings and hotkeys for another computer, without clips and history. The passcode and protected collections are not in it.',
              { ns: 'backuprestore' }
            )}
          </Text>
          <Text className="text-sm text-muted-foreground">
            {t(
              'Anyone who has the file can read your masked words, excluded words and apps, and global templates.',
              { ns: 'backuprestore' }
            )}
          </Text>
          <Flex className="gap-3">
            <Button
              variant="outline"
              className="flex-1"
              disabled={isBusy || isDisabled}
              onClick={exportSettings}
            >
              <Upload className="w-4 h-4 mr-2" />
              {t('Export Settings', { ns: 'backuprestore' })}
            </Button>
            <Button
              variant="outline"
              className="flex-1"
              disabled={isBusy || isDisabled}
              onClick={importSettings}
            >
              <Download className="w-4 h-4 mr-2" />
              {t('Import Settings', { ns: 'backuprestore' })}
            </Button>
          </Flex>
        </CardContent>
      </Card>
    </Box>
  )
}

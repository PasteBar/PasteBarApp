import { settingsStoreAtom } from '~/store'
import { useAtomValue } from 'jotai'
import { useTranslation } from 'react-i18next'

import {
  Box,
  Card,
  CardContent,
  CardHeader,
  CardTitle,
  Switch,
  Text,
} from '~/components/ui'

import { SwitchName } from './OptionSwitchCard'

export function CompactWindowSettings() {
  const { t } = useTranslation()
  const settings = useAtomValue(settingsStoreAtom)

  const options: { name: SwitchName; title: string; description?: string }[] = [
    {
      name: 'isHistoryTimeHidden',
      title: t('Hide the times between history items', { ns: 'settings2' }),
    },
    {
      name: 'isMoreLinesOnRight',
      title: t('Show the number of hidden lines on the right', { ns: 'settings2' }),
      description: t('So that it does not cover the start of the last line', {
        ns: 'settings2',
      }),
    },
    {
      name: 'isBottomBarHidden',
      title: t('Hide the bar below the clipboard history', { ns: 'settings2' }),
      description: t(
        'It comes back while you drag or select items. Paste Menu is also in the View menu.',
        { ns: 'settings2' }
      ),
    },
    {
      name: 'isTitleBarHidden',
      title: t('Hide the title bar', { ns: 'settings2' }),
      description: t(
        'Move the mouse to the top edge of the window to show it. Drag an empty place, such as between the panels, to move the window.',
        {
          ns: 'settings2',
        }
      ),
    },
    {
      name: 'isEscapeHidesWindow',
      title: t('Hide the window with Escape', { ns: 'settings2' }),
      description: t('Open menus, searches and selections are closed first', {
        ns: 'settings2',
      }),
    },
    {
      name: 'isSmallWindowAllowed',
      title: t('Allow a smaller window', { ns: 'settings2' }),
      description: t(
        'Down to 300 × 400, when only the clipboard history panel is shown',
        { ns: 'settings2' }
      ),
    },
  ]

  return (
    <Box className="animate-in fade-in max-w-xl mt-4">
      <Card
        data-setting="Compact Window"
        className={
          options.some(({ name }) => settings[name])
            ? ''
            : 'opacity-80 bg-gray-100 dark:bg-gray-900/80'
        }
      >
        <CardHeader className="pb-1">
          <CardTitle className="text-md font-medium">
            {t('Compact Window', { ns: 'settings2' })}
          </CardTitle>
        </CardHeader>
        <CardContent>
          <Text className="text-sm text-muted-foreground mb-4">
            {t('Saves space in the window', { ns: 'settings2' })}
          </Text>
          <Box className="flex flex-col gap-4">
            {options.map(({ name, title, description }) => (
              <Box
                key={name}
                data-setting={name}
                className="flex flex-row items-center justify-between gap-4"
              >
                <Box>
                  <Text className="text-sm font-medium">{title}</Text>
                  {description && (
                    <Text className="text-xs text-muted-foreground mt-0.5">
                      {description}
                    </Text>
                  )}
                </Box>
                <Switch
                  checked={settings[name]}
                  aria-label={title}
                  onCheckedChange={isChecked => {
                    settings.setOption(name, isChecked)
                  }}
                />
              </Box>
            ))}
          </Box>
        </CardContent>
      </Card>
    </Box>
  )
}

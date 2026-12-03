import { settingsStoreAtom } from '~/store'
import { useAtomValue } from 'jotai'
import { useTranslation } from 'react-i18next'

import {
  DATE_FORMATS,
  datePlaceholderValue,
  formatDate,
  TIME_FORMATS,
} from '~/lib/date-placeholders'

import {
  Box,
  Flex,
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
  Text,
} from '~/components/ui'

import { OptionSwitchCard } from './OptionSwitchCard'

const EXAMPLES = ['date', 'time', 'datetime', 'date:DD.MM.YYYY']

export default function DatePlaceholdersSettings() {
  const { t } = useTranslation()
  const settings = useAtomValue(settingsStoreAtom)
  const { isDatePlaceholdersEnabled, setOption } = settings

  const formats = [
    {
      name: 'datePlaceholderFormat',
      label: t('Date format', { ns: 'templates' }),
      choices: DATE_FORMATS,
    },
    {
      name: 'timePlaceholderFormat',
      label: t('Time format', { ns: 'templates' }),
      choices: TIME_FORMATS,
    },
  ] as const

  return (
    <OptionSwitchCard
      name="isDatePlaceholdersEnabled"
      title={t('Date and Time in Clips', { ns: 'templates' })}
      description={t(
        'Write one of these words in a text clip, a template or a menu item, and the current date or time is filled in when you copy it. You can add a format after a colon. Clips with code and history items are not changed.',
        { ns: 'templates' }
      )}
    >
      {isDatePlaceholdersEnabled && (
        <Box className="mt-4">
          <Box className="grid grid-cols-[auto_1fr] gap-x-6 gap-y-1 text-sm">
            {EXAMPLES.map(name => (
              <Box key={name} className="contents">
                <code className="select-text text-purple-700 dark:text-purple-300">
                  {`{{${name}}}`}
                </code>
                <Text className="text-sm text-muted-foreground">
                  {datePlaceholderValue(name, settings)}
                </Text>
              </Box>
            ))}
          </Box>
          <Flex className="mt-4 gap-4 justify-start items-end flex-wrap">
            {formats.map(({ name, label, choices }) => (
              <Box key={name}>
                <Text className="text-sm text-muted-foreground mb-1">{label}</Text>
                <Select
                  value={settings[name]}
                  onValueChange={value => {
                    setOption(name, value)
                  }}
                >
                  <SelectTrigger aria-label={label} className="w-56">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    {choices.map(format => (
                      <SelectItem key={format} value={format}>
                        {formatDate(new Date(), format)}
                        <span className="text-muted-foreground"> ({format})</span>
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </Box>
            ))}
          </Flex>
        </Box>
      )}
    </OptionSwitchCard>
  )
}

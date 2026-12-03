import { invoke } from '@tauri-apps/api/core'
import { confirm } from '@tauri-apps/plugin-dialog'
import { settingsStoreAtom } from '~/store'
import { useAtomValue } from 'jotai'
import { useTranslation } from 'react-i18next'

import {
  Flex,
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
  Text,
} from '~/components/ui'

import { OptionSwitchCard } from './OptionSwitchCard'

const LIMITS = [100, 250, 500, 1000, 2500, 5000, 10000]

export default function HistoryLimitSettings() {
  const { t, i18n } = useTranslation()
  const { isHistoryLimitEnabled, historyLimit, setOption } =
    useAtomValue(settingsStoreAtom)

  const number = (value: number) => value.toLocaleString(i18n.language.slice(0, 2))
  const title = t('Maximum Number of History Items', { ns: 'settings2' })

  // Asks first if items are deleted
  const changeLimit = async (limit: number) => {
    const count = await invoke<number>('count_history_items_over_limit', { limit })
    if (
      count > 0 &&
      !(await confirm(
        t(
          'This deletes the {{number}} oldest items from the clipboard history now. This cannot be undone.',
          { ns: 'settings2', number: number(count) }
        ),
        { title, kind: 'warning' }
      ))
    ) {
      return
    }

    await setOption('historyLimit', limit)
    await setOption('isHistoryLimitEnabled', true)
    try {
      await invoke('apply_history_limit', { limit })
    } catch (error) {
      // Nothing was deleted, and later copies must not do it either
      console.error('Failed to apply the history limit:', error)
      await setOption('isHistoryLimitEnabled', false)
    }
  }

  return (
    <OptionSwitchCard
      name="isHistoryLimitEnabled"
      title={title}
      description={t(
        'Delete the oldest items when the clipboard history has more than this number. Pinned and starred items are only kept if that is turned on below, and then they do not count.',
        { ns: 'settings2' }
      )}
      onChange={isChecked => {
        isChecked ? changeLimit(historyLimit) : setOption('isHistoryLimitEnabled', false)
      }}
    >
      <Flex className="mt-4 gap-2 justify-start">
        <Text className="text-sm text-muted-foreground">
          {t('Number of items', { ns: 'settings2' })}
        </Text>
        <Select
          value={String(historyLimit)}
          onValueChange={value => {
            isHistoryLimitEnabled
              ? changeLimit(Number(value))
              : setOption('historyLimit', Number(value))
          }}
        >
          <SelectTrigger
            aria-label={t('Number of items', { ns: 'settings2' })}
            className="w-28"
          >
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            {LIMITS.map(limit => (
              <SelectItem key={limit} value={String(limit)}>
                {number(limit)}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
      </Flex>
    </OptionSwitchCard>
  )
}

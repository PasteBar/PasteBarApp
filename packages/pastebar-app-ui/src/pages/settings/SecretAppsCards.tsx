import { useEffect, useRef, useState } from 'react'
import { settingsStoreAtom } from '~/store'
import { useAtomValue } from 'jotai'
import { useTranslation } from 'react-i18next'

import { trimAndRemoveExtraNewlines } from '~/lib/utils'

import TextArea from '../../components/molecules/textarea'
import { OptionSwitchCard } from './OptionSwitchCard'

/** Copies that are saved as Secret: from the apps in a list, or marked concealed by a password manager (#326) */
export default function SecretAppsCards() {
  const { t } = useTranslation()
  const { isSecretAppListEnabled, historySecretAppList, setOption } =
    useAtomValue(settingsStoreAtom)
  const [listValue, setListValue] = useState(historySecretAppList)
  // The saved list that the text here started from
  const savedRef = useRef(historySecretAppList)

  // Also when another window changed it, as an app added from the menu of a history item. A name being typed
  // here stays: the apps added there are added to the text, the ones taken out there are taken out of it.
  useEffect(() => {
    const before = savedRef.current
    savedRef.current = historySecretAppList
    setListValue(text => {
      if (text === before) return historySecretAppList
      const lines = (list: string) =>
        list
          .split('\n')
          .map(line => line.trim())
          .filter(Boolean)
      // In any case, as the list is matched
      const lower = (apps: string[]) => apps.map(app => app.toLowerCase())
      const old = lines(before)
      const now = lines(historySecretAppList)
      const removed = lower(old.filter(app => !lower(now).includes(app.toLowerCase())))
      const added = now.filter(app => !lower(old).includes(app.toLowerCase()))
      const kept = text
        .split('\n')
        .filter(line => !removed.includes(line.trim().toLowerCase()))
      const missing = added.filter(
        app => !kept.some(line => line.trim().toLowerCase() === app.toLowerCase())
      )
      return [...kept, ...missing].join('\n')
    })
  }, [historySecretAppList])

  return (
    <>
      <OptionSwitchCard
        name="isSecretAppListEnabled"
        title={t('Secret Apps List', { ns: 'settings2' })}
        description={t(
          'Text copied from the applications listed below is saved as Secret, so it is masked in the history and in the menus. Case insensitive.',
          { ns: 'settings2' }
        )}
      >
        <TextArea
          className="text-sm mt-2"
          isDisabled={!isSecretAppListEnabled}
          label={t('List each application name or window identifier on a new line.', {
            ns: 'settings',
          })}
          placeholder="KeePass"
          rows={4}
          maxRows={15}
          enableEmoji={false}
          onBlur={() => {
            // One name on each line, without the spaces around it
            const list = trimAndRemoveExtraNewlines(
              listValue
                .split('\n')
                .map(line => line.trim())
                .join('\n')
            )
            // Shown as it is saved: it is the saved list again, which another window can change
            setListValue(list)
            if (list !== historySecretAppList) {
              setOption('historySecretAppList', list)
            }
          }}
          onChange={e => {
            setListValue(e.target.value)
          }}
          value={listValue}
        />
      </OptionSwitchCard>

      <OptionSwitchCard
        name="isConcealedCopySecret"
        title={t('Concealed Copies Are Secret', { ns: 'settings2' })}
        description={t(
          'Password managers such as KeePass, KeePassXC, Bitwarden and 1Password mark the passwords they copy as concealed. When this is on, such a copy is saved as Secret, from any app.',
          { ns: 'settings2' }
        )}
      />
    </>
  )
}

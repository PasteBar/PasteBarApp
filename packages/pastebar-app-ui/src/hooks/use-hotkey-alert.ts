import { useEffect } from 'react'
import { listen } from '@tauri-apps/api/event'
import { isAppLocked } from '~/store'
import { useTranslation } from 'react-i18next'

import { getHotkeyName, getHotkeyProblemText, getHotkeys } from '~/lib/hotkeys'
import { appWindow } from '~/lib/window'

import { useToast } from '~/components/ui/use-toast'

// The browser keeps this until PasteBar is closed, also when the page is loaded again
const SHOWN_KEY = 'isHotkeyAlertShown'

/** Says once after each start which hotkeys do not work, when the main window is open. */
export function useHotkeyAlert(isReady: boolean) {
  const { t } = useTranslation()
  const { toast } = useToast()

  useEffect(() => {
    if (!isReady || !window.isMainWindow) return

    const showAlert = async () => {
      if (sessionStorage.getItem(SHOWN_KEY)) return

      const broken = (await getHotkeys()).filter(hotkey => hotkey.problem)
      if (!broken.length || !(await appWindow.isVisible())) return
      if (isAppLocked.value || sessionStorage.getItem(SHOWN_KEY)) return

      sessionStorage.setItem(SHOWN_KEY, 'true')
      toast({
        id: 'hotkey-alert',
        title: t('Hotkey does not work', { ns: 'settings2' }),
        description: broken
          .map(
            ({ action, label, problem }) =>
              `${getHotkeyName(t, action)} (${label}): ${getHotkeyProblemText(
                t,
                problem!
              )}`
          )
          .join(' '),
        variant: 'destructive',
        duration: 10000,
      })
    }
    const tryToShowAlert = () => showAlert().catch(e => console.error(e))

    const unlisten = listen<string>('window-events', event => {
      if (event.payload === 'main-window-show') {
        tryToShowAlert()
      }
    })
    unlisten.then(tryToShowAlert)

    return () => {
      unlisten.then(stop => stop())
    }
  }, [isReady, isAppLocked.value])
}

import { useEffect, useState } from 'react'
import { useTranslation } from 'react-i18next'

import { loadDemoData, type DemoData } from './demo-data'
import { getIntroScreens } from './intro-screens'
import { useIntroKeys } from './use-intro-keys'
import WhatsNewIntro, { type IntroScreen } from './WhatsNewIntro'

/**
 * For a new installation, after the choice of the language and before the welcome tour: the screens of the What's
 * New tour with a demo and the hotkey, Quick Clip Paste and Quick Paste. Not the tour itself, which is about what
 * changed.
 */
export default function GetStarted({ onClose }: { onClose: () => void }) {
  const { t, i18n } = useTranslation()
  const [screens, setScreens] = useState<IntroScreen[] | null>(null)
  const [index, setIndex] = useState(0)
  // Not loaded yet. null: it could not be loaded, and the screens come without it.
  const [demo, setDemo] = useState<DemoData | null | undefined>(undefined)

  useEffect(() => {
    let isClosed = false
    getIntroScreens().then(found => {
      if (!isClosed) setScreens(found)
    })
    return () => {
      isClosed = true
    }
  }, [])

  // The language was just chosen: its clips when it is there
  useEffect(() => {
    let isClosed = false
    loadDemoData(i18n.language).then(data => {
      if (!isClosed) setDemo(data)
    })
    return () => {
      isClosed = true
    }
  }, [i18n.language])

  const isShown = screens !== null && demo !== undefined
  const next = () => {
    if (!screens) return
    if (index + 1 < screens.length) setIndex(index + 1)
    else onClose()
  }
  const previous = () => setIndex(current => Math.max(current - 1, 0))

  useIntroKeys(isShown, index, { onNext: next, onPrevious: previous, onEscape: onClose })

  if (!isShown) return null
  const screen = screens[index]
  return (
    <WhatsNewIntro
      key={screen}
      screen={screen}
      step={screens.length > 1 ? `${index + 1}/${screens.length}` : ''}
      demo={demo ?? null}
      isNew={false}
      isLast={index + 1 === screens.length}
      onPrevious={index > 0 ? previous : undefined}
      onNext={next}
      onSkip={onClose}
      closeLabel={t('Close', { ns: 'common' })}
    />
  )
}

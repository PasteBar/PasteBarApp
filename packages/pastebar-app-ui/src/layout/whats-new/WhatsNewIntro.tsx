import { useRef } from 'react'
import * as Dialog from '@radix-ui/react-dialog'
import { X } from 'lucide-react'
import { Trans, useTranslation } from 'react-i18next'

import { Button } from '~/components/ui'

import HotkeySettings from '../../pages/settings/HotkeySettings'
import type { DemoData } from './demo-data'
import QuickClipPasteDemo from './QuickClipPasteDemo'
import QuickPasteDemo from './QuickPasteDemo'

/** A first screen of the What's New tour: Quick Clip Paste, and Quick Paste while it has no hotkey */
export type IntroScreen = 'quickClipPaste' | 'quickPaste'

const INTRO = 'WHATS_NEW_0_8_1_INTRO'

/**
 * A feature shown in a demo with made-up clips, and its hotkey, which can be set here. Its texts are in
 * `tours.yaml`, the clips of the demo in `locales/demo`.
 */
export default function WhatsNewIntro({
  screen,
  step,
  demo,
  isNew = true,
  isLast = false,
  onPrevious,
  onNext,
  onSkip,
  closeLabel,
}: {
  screen: IntroScreen
  /** As in the steps after it, for example 1/12 */
  step: string
  /** Not loaded: the screen has no demo */
  demo: DemoData | null
  /** With the badge New: in the What's New tour, not for a new installation */
  isNew?: boolean
  /** The last screen, before nothing else: Done instead of Next */
  isLast?: boolean
  onPrevious?: () => void
  onNext: () => void
  onSkip: () => void
  /** What the X does, for screen readers: Skip Tour in the tour */
  closeLabel?: string
}) {
  const { t } = useTranslation()
  const nextRef = useRef<HTMLButtonElement>(null)
  const text = (key: string) => t(`${INTRO}:::${screen}:::${key}`, { ns: 'tours' })

  return (
    <Dialog.Root open>
      <Dialog.Portal>
        <Dialog.Overlay className="fixed inset-0 z-[10001] flex items-center justify-center bg-black/[0.65] p-4 select-none animate-in fade-in">
          <Dialog.Content
            aria-describedby={undefined}
            data-whats-new-intro={screen}
            // The tour, or the screens for a new installation, listen to Escape
            onEscapeKeyDown={event => event.preventDefault()}
            onInteractOutside={event => event.preventDefault()}
            onOpenAutoFocus={event => {
              event.preventDefault()
              nextRef.current?.focus()
            }}
            className="relative flex max-h-full w-full max-w-[640px] flex-col rounded-md bg-white shadow-2xl outline-none dark:bg-slate-900 dark:border dark:border-slate-700"
          >
            <Dialog.Title className="flex items-center gap-2 pl-6 pr-12 pt-5 pb-3 text-lg font-semibold text-blue-700 dark:text-blue-400">
              {text('title')}
              {isNew && screen === 'quickClipPaste' && (
                <span className="rounded-full bg-green-600 px-2 py-px text-[11px] font-semibold uppercase text-white dark:bg-green-700">
                  {t(`${INTRO}:::new`, { ns: 'tours' })}
                </span>
              )}
            </Dialog.Title>
            <Button
              variant="link"
              aria-label={closeLabel ?? t('Skip Tour', { ns: 'help' })}
              onClick={onSkip}
              className="absolute right-2 top-3 px-2 text-slate-400 hover:text-slate-600 dark:text-slate-500 hover:dark:text-slate-300"
            >
              <X className="h-5 w-5" />
            </Button>
            <div
              // Not the class overflow-y-auto, which a style turns off while a dialog is open
              style={{ overflowY: 'auto' }}
              className="min-h-0 flex-1 px-6 py-1"
            >
              {demo &&
                (screen === 'quickClipPaste' ? (
                  <QuickClipPasteDemo demo={demo.quickClipPaste} />
                ) : (
                  <QuickPasteDemo demo={demo.quickPaste} />
                ))}
              <p className="mt-4 text-sm leading-relaxed text-slate-600 dark:text-slate-300 select-text">
                <Trans i18nKey={`${INTRO}:::${screen}:::text`} ns="tours" />
              </p>
              <div className="mt-4 rounded-md border border-blue-200 bg-blue-50/60 px-4 pt-3 pb-4 dark:border-blue-900 dark:bg-blue-950/40">
                <div className="mb-1 text-sm font-semibold text-slate-700 dark:text-slate-200">
                  {text('hotkey')}
                </div>
                <HotkeySettings actions={[screen]} />
              </div>
            </div>
            <div className="flex items-center justify-end gap-2 px-6 pt-4 pb-5">
              <span className="mr-auto text-sm text-slate-400 dark:text-slate-500">
                {step}
              </span>
              {onPrevious && (
                <Button
                  variant="link"
                  className="px-3 text-blue-600 dark:text-blue-400"
                  onClick={onPrevious}
                >
                  {t('Previous', { ns: 'help' })}
                </Button>
              )}
              <Button
                ref={nextRef}
                className="bg-blue-700 px-5 text-white hover:bg-blue-800 dark:bg-blue-700 dark:hover:bg-blue-800"
                onClick={onNext}
              >
                {isLast ? t('Done', { ns: 'help' }) : t('Next', { ns: 'help' })}
              </Button>
            </div>
          </Dialog.Content>
        </Dialog.Overlay>
      </Dialog.Portal>
    </Dialog.Root>
  )
}

import { useRef } from 'react'
import * as Dialog from '@radix-ui/react-dialog'
import { uiStoreAtom, WHATS_NEW_FIXES } from '~/store'
import { useAtomValue } from 'jotai'
import {
  AppWindow,
  ClipboardCheck,
  FolderInput,
  GripVertical,
  History,
  Keyboard,
  Lock,
  Save,
  ShieldCheck,
  SquareCheck,
  X,
  Zap,
} from 'lucide-react'
import { useTranslation } from 'react-i18next'

import { IS_APP_STORE } from '~/lib/distribution'

import { Button } from '~/components/ui'

/** The last screen of the tour. Its texts are in `tours.yaml`. */
export default function WhatsNewFixes({
  step,
  onPrevious,
  onDone,
}: {
  /** As in the steps before, for example 9/9 */
  step: string
  onPrevious: () => void
  onDone: () => void
}) {
  const { t } = useTranslation()
  const doneRef = useRef<HTMLButtonElement>(null)
  const { isWindows, isMacOSX } = useAtomValue(uiStoreAtom)
  const text = (key: string) => t(`${WHATS_NEW_FIXES}:::${key}`, { ns: 'tours' })

  const fixes = [
    { name: 'forms', Icon: SquareCheck, isShown: true },
    { name: 'historyMenu', Icon: History, isShown: true },
    { name: 'done', Icon: Save, isShown: true },
    { name: 'quickPaste', Icon: Zap, isShown: true },
    { name: 'hotkeys', Icon: Keyboard, isShown: true },
    { name: 'dragging', Icon: GripVertical, isShown: true },
    { name: 'windows', Icon: AppWindow, isShown: true },
    { name: 'lock', Icon: Lock, isShown: true },
    // The App Store build keeps its data in its container: no other folder
    { name: 'data', Icon: FolderInput, isShown: !IS_APP_STORE },
    { name: 'copyOnWindows', Icon: ClipboardCheck, isShown: isWindows },
    { name: 'tahoe', Icon: ShieldCheck, isShown: isMacOSX },
  ].filter(({ isShown }) => isShown)

  return (
    <Dialog.Root open>
      <Dialog.Portal>
        <Dialog.Overlay className="fixed inset-0 z-[10001] flex items-center justify-center bg-black/[0.65] p-4 select-none animate-in fade-in">
          <Dialog.Content
            aria-describedby={undefined}
            // The tour listens to Escape
            onEscapeKeyDown={event => event.preventDefault()}
            onInteractOutside={event => event.preventDefault()}
            onOpenAutoFocus={event => {
              event.preventDefault()
              doneRef.current?.focus()
            }}
            className="relative flex max-h-full w-full max-w-[520px] flex-col rounded-md bg-white shadow-2xl outline-none dark:bg-slate-900 dark:border dark:border-slate-700"
          >
            <Dialog.Title className="pl-6 pr-12 pt-5 pb-3 text-lg font-semibold text-blue-700 dark:text-blue-400">
              {text('heading')}
            </Dialog.Title>
            <Button
              variant="link"
              aria-label={t('Close', { ns: 'common' })}
              onClick={onDone}
              className="absolute right-2 top-3 px-2 text-slate-400 hover:text-slate-600 dark:text-slate-500 hover:dark:text-slate-300"
            >
              <X className="h-5 w-5" />
            </Button>
            <ul
              // Not the class overflow-y-auto, which a style turns off while a dialog is open
              style={{ overflowY: 'auto' }}
              className="min-h-0 flex-1 space-y-3.5 px-6 py-1"
            >
              {fixes.map(({ name, Icon }) => (
                <li key={name} className="flex gap-3">
                  <Icon className="mt-0.5 h-[18px] w-[18px] shrink-0 text-green-600 dark:text-green-500" />
                  <div>
                    <div className="text-sm font-semibold text-slate-700 dark:text-slate-200">
                      {text(`${name}:::title`)}
                    </div>
                    <div className="text-sm text-slate-600 dark:text-slate-400">
                      {text(`${name}:::text`)}
                    </div>
                  </div>
                </li>
              ))}
            </ul>
            <div className="flex items-center justify-end gap-2 px-6 pt-4 pb-5">
              <span className="mr-auto text-sm text-slate-400 dark:text-slate-500">
                {step}
              </span>
              <Button
                variant="link"
                className="px-3 text-blue-600 dark:text-blue-400"
                onClick={onPrevious}
              >
                {t('Previous', { ns: 'help' })}
              </Button>
              <Button
                ref={doneRef}
                className="bg-blue-700 px-5 text-white hover:bg-blue-800 dark:bg-blue-700 dark:hover:bg-blue-800"
                onClick={onDone}
              >
                {t('Done', { ns: 'help' })}
              </Button>
            </div>
          </Dialog.Content>
        </Dialog.Overlay>
      </Dialog.Portal>
    </Dialog.Root>
  )
}

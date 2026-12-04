import { useRef, useState } from 'react'
import * as Dialog from '@radix-ui/react-dialog'
import { openUrl } from '@tauri-apps/plugin-opener'
import { Announcement } from '~/announcement'
import { uiStoreAtom } from '~/store'
import { useAtomValue } from 'jotai'
import { X } from 'lucide-react'
import { useTranslation } from 'react-i18next'

import { Button } from '~/components/ui'

type Props = {
  announcement: Announcement
  onClose: () => void
}

const logError = (error: unknown) => console.error('Failed to open the link', error)

/** Covers the whole window, until the user opens what it is about or skips it */
export function AnnouncementOverlay({ announcement, onClose }: Props) {
  const { t } = useTranslation()
  const { isMacOSX } = useAtomValue(uiStoreAtom)
  const contentRef = useRef<HTMLDivElement>(null)
  const [isOpening, setIsOpening] = useState(false)
  const { title, button, url, html, image } = announcement

  return (
    <Dialog.Root open onOpenChange={onClose}>
      <Dialog.Portal>
        <Dialog.Content
          ref={contentRef}
          aria-describedby={undefined}
          // Not a button: Enter or Space, pressed for something else, would answer it
          onOpenAutoFocus={event => {
            event.preventDefault()
            contentRef.current?.focus()
          }}
          onInteractOutside={event => event.preventDefault()}
          className={`announcement fixed z-[70] flex flex-col overflow-hidden outline-none bg-slate-50 dark:bg-slate-900 animate-in fade-in duration-300 ${
            // The window has a transparent edge on Windows
            isMacOSX ? 'inset-0 rounded-lg' : 'inset-[5px] rounded-md'
          }`}
        >
          {/* It covers the title bar, which moves the window */}
          <div className="h-14 flex-none" data-tauri-drag-region />
          <button
            type="button"
            aria-label={t('Close', { ns: 'common' })}
            title={t('Close', { ns: 'common' })}
            className="absolute right-2 top-2 flex h-12 w-12 items-center justify-center rounded-full text-slate-500 hover:bg-slate-200 hover:text-slate-800 dark:text-slate-400 dark:hover:bg-slate-700 dark:hover:text-slate-100"
            onClick={onClose}
          >
            <X size={32} />
          </button>
          <div className="announcement-body flex-1 min-h-0 flex">
            <div className="m-auto w-full max-w-2xl px-6 py-2">
              {image && (
                <img
                  src={image}
                  alt=""
                  className="mx-auto mb-4 sm:mb-6 max-w-full max-h-[20vh] sm:max-h-[40vh]"
                />
              )}
              <Dialog.Title className="mb-4 text-center text-2xl sm:text-3xl font-bold text-slate-800 dark:text-slate-100">
                {title}
              </Dialog.Title>
              <div
                className="announcement-text text-slate-600 dark:text-slate-300"
                onClick={event => {
                  const link = (event.target as HTMLElement).closest('a')
                  if (link) {
                    // Not in the window of PasteBar
                    event.preventDefault()
                    openUrl(link.href).catch(logError)
                  }
                }}
                dangerouslySetInnerHTML={{ __html: html }}
              />
            </div>
          </div>
          <div className="flex-none flex flex-wrap-reverse justify-center gap-3 px-6 pt-4 pb-6">
            <Button
              variant="outline"
              className="px-8 text-slate-600 dark:text-slate-300"
              onClick={onClose}
            >
              {t('Skip', { ns: 'help' })}
            </Button>
            <Button
              className="px-8 bg-blue-500 hover:bg-blue-600 dark:bg-blue-600 dark:hover:bg-blue-700 text-white"
              disabled={isOpening}
              onClick={() => {
                setIsOpening(true)
                openUrl(url).then(onClose, error => {
                  // It stays, to try again or to skip it
                  logError(error)
                  setIsOpening(false)
                })
              }}
            >
              {button}
            </Button>
          </div>
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  )
}

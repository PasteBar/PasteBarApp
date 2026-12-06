import { useRef, useState } from 'react'
import * as Dialog from '@radix-ui/react-dialog'
import { openUrl } from '@tauri-apps/plugin-opener'
import { Announcement } from '~/announcement'
import { uiStoreAtom } from '~/store'
import { useAtomValue } from 'jotai'
import { CheckCircle2, X } from 'lucide-react'
import { useTranslation } from 'react-i18next'

import SimpleBar from '~/components/libs/simplebar-react'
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
  const { title, button, url, html, image, imageDark, tags } = announcement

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
            {/* All its height: only the text scrolls, when it does not fit */}
            <div className="mx-auto w-full max-w-3xl px-6 py-2 flex flex-col min-h-0">
              {/* In the middle, and from the top when it is taller than the window */}
              <div className="my-auto flex flex-col min-h-0">
                {image && (
                  <img
                    src={image}
                    alt=""
                    className={`flex-none mx-auto mb-4 sm:mb-5 max-w-full max-h-[20vh] sm:max-h-[40vh] ${
                      imageDark ? 'dark:hidden' : ''
                    }`}
                  />
                )}
                {imageDark && (
                  <img
                    src={imageDark}
                    alt=""
                    className="flex-none hidden dark:block mx-auto mb-4 sm:mb-5 max-w-full max-h-[20vh] sm:max-h-[40vh]"
                  />
                )}
                <Dialog.Title className="flex-none mb-4 text-center text-2xl sm:text-3xl font-bold text-slate-800 dark:text-slate-100">
                  {title}
                </Dialog.Title>
                {tags.length > 0 && (
                  <ul className="flex-none mb-4 flex flex-wrap justify-center gap-2">
                    {tags.map(tag => (
                      <li
                        key={tag}
                        className="flex items-center gap-1.5 rounded-full bg-white dark:bg-slate-800 px-3 py-1.5 text-sm font-medium text-slate-700 dark:text-slate-200 shadow-sm"
                      >
                        <CheckCircle2 className="h-4 w-4 shrink-0 text-blue-600 dark:text-blue-400" />
                        {tag}
                      </li>
                    ))}
                  </ul>
                )}
                <div className="announcement-scroll min-h-0 flex-initial">
                  <SimpleBar className="h-full" autoHide={false}>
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
                  </SimpleBar>
                </div>
              </div>
            </div>
          </div>
          <div className="flex-none flex flex-wrap-reverse justify-center gap-3 px-6 pt-4 pb-6">
            <Button
              variant="outline"
              className="px-8 text-slate-600 dark:text-slate-300"
              onClick={onClose}
            >
              {t('Maybe Later', { ns: 'help' })}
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

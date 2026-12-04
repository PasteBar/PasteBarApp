import { KeyboardEvent, useEffect, useId, useMemo, useRef, useState } from 'react'
import { openOnBoardingTourName, settingsStoreAtom, uiStoreAtom } from '~/store'
import { useAtomValue } from 'jotai'
import { Search } from 'lucide-react'
import { useTranslation } from 'react-i18next'
import { useNavigate } from 'react-router-dom'

import {
  createSettingsSearch,
  FoundSetting,
  markWords,
  showSetting,
} from '~/lib/find-settings'
import { cn } from '~/lib/utils'

import SimpleBar from '~/components/libs/simplebar-react'
import { Box, Input, Popover, PopoverAnchor, PopoverContent, Text } from '~/components/ui'

function Marked({ text, query }: { text: string; query: string }) {
  return (
    <>
      {markWords(text, query).map((part, index) =>
        part.isMarked ? (
          <mark
            key={index}
            className="rounded-sm bg-yellow-200 text-inherit dark:bg-yellow-700 dark:text-slate-100"
          >
            {part.text}
          </mark>
        ) : (
          part.text
        )
      )}
    </>
  )
}

/** Finds a setting in English or the language of the user, and goes to it */
export function FindSettings() {
  const { t, i18n } = useTranslation()
  const navigate = useNavigate()
  const { isWindows, isMacOSX } = useAtomValue(uiStoreAtom)
  const { isHistoryEnabled, isHistoryDetectLanguageEnabled } =
    useAtomValue(settingsStoreAtom)

  const [query, setQuery] = useState('')
  const [isOpen, setIsOpen] = useState(false)
  const [activeIndex, setActiveIndex] = useState(0)
  const fieldRef = useRef<HTMLDivElement>(null)
  const inputRef = useRef<HTMLInputElement>(null)
  const listRef = useRef<HTMLDivElement>(null)
  const listId = useId()
  // A tour only points at it. The found settings would be behind the tour.
  const isLocked = openOnBoardingTourName.value !== null

  const search = useMemo(
    () =>
      isOpen
        ? createSettingsSearch(isWindows ? 'windows' : isMacOSX ? 'macos' : undefined)
        : undefined,
    [isOpen, i18n.language, isWindows, isMacOSX]
  )
  const pages = useMemo(
    () => search?.(query, { isHistoryEnabled, isHistoryDetectLanguageEnabled }) ?? [],
    [search, query, isHistoryEnabled, isHistoryDetectLanguageEnabled]
  )
  const found = pages.flatMap(({ path, settings }) =>
    settings.map(setting => ({ path, setting }))
  )
  const getOptionId = (index: number) => `${listId}-${index}`

  useEffect(() => {
    listRef.current
      ?.querySelector('[aria-selected="true"]')
      ?.scrollIntoView({ block: 'nearest' })
  }, [activeIndex, pages])

  const open = () => {
    if (isOpen || isLocked) return
    setActiveIndex(0)
    setIsOpen(true)
  }

  const goTo = (path: string, setting: FoundSetting) => {
    setIsOpen(false)
    inputRef.current?.blur()
    navigate(`/app-settings/${path}`, { replace: true })
    showSetting(setting.targets)
  }

  const handleKeyDown = (event: KeyboardEvent) => {
    // Enter and the arrows also choose Chinese characters. On a Mac, only the code 229 tells it for Enter.
    if (event.nativeEvent.isComposing || event.keyCode === 229) return

    if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
      event.preventDefault()
      if (!isOpen) return open()
      const step = event.key === 'ArrowDown' ? 1 : -1
      if (found.length) {
        setActiveIndex(index => (index + step + found.length) % found.length)
      }
    } else if (event.key === 'Enter') {
      event.preventDefault()
      const active = isOpen && found[activeIndex]
      active ? goTo(active.path, active.setting) : open()
    } else if (event.key === 'Escape') {
      event.preventDefault()
      if (isOpen) return setIsOpen(false)
      setQuery('')
      inputRef.current?.blur()
    } else if (event.key === 'Tab') {
      setIsOpen(false)
    }
  }

  let index = -1

  return (
    <Popover open={isOpen} onOpenChange={setIsOpen}>
      <PopoverAnchor asChild>
        <Box
          ref={fieldRef}
          id="app-settings-find_tour"
          // Without the focus, so that Escape ends the tour
          inert={isLocked}
          className="ml-auto mr-5 mb-3 w-[230px]"
        >
          <Input
            ref={inputRef}
            type="search"
            id="app-settings-find"
            role="combobox"
            aria-label={t('Find settings', { ns: 'settings2' })}
            aria-expanded={isOpen}
            aria-controls={listId}
            aria-autocomplete="list"
            aria-activedescendant={
              isOpen && found.length ? getOptionId(activeIndex) : undefined
            }
            placeholder={`${t('Find settings', { ns: 'settings2' })} ...`}
            value={query}
            readOnly={isLocked}
            onChange={event => {
              setQuery(event.target.value)
              setActiveIndex(0)
              setIsOpen(true)
            }}
            onClick={open}
            onFocus={event => event.target.select()}
            onKeyDown={handleKeyDown}
            iconLeft={<Search className="h-4 w-4" />}
            classNameInput="h-7 pr-0"
            className="h-9 bg-slate-50 dark:bg-slate-900 dark:border-slate-700"
          />
        </Box>
      </PopoverAnchor>
      <PopoverContent
        align="start"
        sideOffset={6}
        collisionPadding={12}
        className="w-[min(380px,var(--radix-popover-content-available-width))] p-0 overflow-hidden bg-slate-50 dark:bg-slate-900"
        onOpenAutoFocus={event => event.preventDefault()}
        onCloseAutoFocus={event => event.preventDefault()}
        onInteractOutside={event => {
          if (fieldRef.current?.contains(event.target as Node)) event.preventDefault()
        }}
        // Keeps the focus in the input
        onMouseDown={event => event.preventDefault()}
      >
        <SimpleBar
          style={{
            maxHeight: 'min(440px, var(--radix-popover-content-available-height))',
          }}
          autoHide={false}
        >
          <div
            ref={listRef}
            id={listId}
            role="listbox"
            aria-label={t('Find settings', { ns: 'settings2' })}
            className="p-2"
          >
            {pages.map(({ path, title, settings }) => (
              <div key={path} role="group" aria-label={title} className="pb-2 last:pb-0">
                <div className="mb-1 px-2 py-1.5 rounded-md text-base font-bold text-slate-700 bg-slate-200 dark:text-slate-200 dark:bg-slate-700">
                  {title}
                </div>
                {settings.map(setting => {
                  const own = ++index
                  const isActive = own === activeIndex
                  return (
                    <div
                      key={setting.id}
                      id={getOptionId(own)}
                      role="option"
                      aria-selected={isActive}
                      className={cn(
                        'px-2 py-1.5 rounded-md cursor-pointer select-none',
                        isActive && 'bg-blue-100 dark:bg-blue-900/60'
                      )}
                      onMouseMove={() => setActiveIndex(own)}
                      onClick={() => goTo(path, setting)}
                    >
                      <div className="text-sm font-medium text-slate-600 dark:text-slate-300">
                        <Marked text={setting.title} query={query} />
                      </div>
                      {setting.turnOnFirst ? (
                        <Text className="text-xs text-amber-700 dark:text-amber-400">
                          {t('Turn on “{{name}}” first', {
                            ns: 'settings2',
                            name: setting.turnOnFirst,
                          })}
                        </Text>
                      ) : (
                        setting.hint && (
                          <div className="text-xs text-muted-foreground truncate">
                            <Marked text={setting.hint} query={query} />
                          </div>
                        )
                      )}
                    </div>
                  )
                })}
              </div>
            ))}
            {found.length === 0 && (
              <Text className="p-3 text-sm text-muted-foreground justify-center">
                {t('No settings found', { ns: 'settings2' })}
              </Text>
            )}
          </div>
        </SimpleBar>
      </PopoverContent>
    </Popover>
  )
}

import { useEffect, useRef, useState } from 'react'
import { listen } from '@tauri-apps/api/event'
import { uiStoreAtom } from '~/store'
import { useAtomValue } from 'jotai'
import { useTranslation } from 'react-i18next'

import {
  clearHotkey,
  getHotkeyName,
  getHotkeyProblemText,
  getHotkeys,
  Hotkey,
  HotkeyAction,
  HotkeyProblem,
  HOTKEYS_CHANGED_EVENT,
  setHotkey,
  startRecordingHotkey,
  stopRecordingHotkey,
} from '~/lib/hotkeys'

import InputField from '~/components/molecules/input'
import { Box, Button, Flex } from '~/components/ui'

const MODIFIER_KEYS = ['Control', 'Shift', 'Alt', 'AltGraph', 'Meta']

/** After these, the user can simply press other keys */
const KEYS_PROBLEMS: HotkeyProblem[] = ['unsupportedKey', 'needsModifier', 'reserved']

function getModifiers(event: KeyboardEvent, isWindows: boolean) {
  // For Windows, AltGr is Ctrl and Alt
  const isAltGraph = isWindows && event.getModifierState('AltGraph')
  return {
    ctrl: event.ctrlKey || isAltGraph,
    shift: event.shiftKey,
    alt: event.altKey || isAltGraph,
    meta: event.metaKey,
  }
}

function getModifiersLabel(
  { ctrl, shift, alt, meta }: ReturnType<typeof getModifiers>,
  isMacOSX: boolean
) {
  const names = isMacOSX
    ? [ctrl && '⌃', alt && '⌥', shift && '⇧', meta && '⌘']
    : [ctrl && 'Ctrl+', shift && 'Shift+', alt && 'Alt+', meta && 'Win+']
  return names.filter(Boolean).join('')
}

export default function HotkeySettings() {
  const { t } = useTranslation()
  const { isWindows, isMacOSX } = useAtomValue(uiStoreAtom)

  const [hotkeys, setHotkeys] = useState<Hotkey[]>([])
  const [recording, setRecording] = useState<HotkeyAction | null>(null)
  const [pressedModifiers, setPressedModifiers] = useState('')
  const [error, setError] = useState<{
    action: HotkeyAction
    problem: HotkeyProblem
  } | null>(null)
  const recordingBoxRef = useRef<HTMLDivElement>(null)

  useEffect(() => {
    let isNewer = false
    const unlisten = listen<Hotkey[]>(HOTKEYS_CHANGED_EVENT, event => {
      isNewer = true
      setHotkeys(event.payload)
    })
    unlisten
      .then(getHotkeys)
      .then(current => {
        if (!isNewer) setHotkeys(current)
      })
      .catch(e => console.error(e))

    return () => {
      unlisten.then(stop => stop())
    }
  }, [])

  const change = async (action: HotkeyAction, call: () => Promise<unknown>) => {
    try {
      await call()
      setError(null)
      setRecording(null)
    } catch (e) {
      const problem = e as HotkeyProblem
      setError({ action, problem })
      if (!KEYS_PROBLEMS.includes(problem)) {
        setRecording(null)
      }
    }
  }

  useEffect(() => {
    if (!recording) return

    let isStarted = false
    let isSaving = false
    const stop = () => setRecording(null)

    const handleKeyDown = async (event: KeyboardEvent) => {
      // Before the shortcuts of this page get it
      event.preventDefault()
      event.stopImmediatePropagation()
      if (event.repeat || !isStarted || isSaving) return

      const modifiers = getModifiers(event, isWindows)
      setPressedModifiers(getModifiersLabel(modifiers, isMacOSX))
      if (MODIFIER_KEYS.includes(event.key)) return

      const hasModifier = Object.values(modifiers).some(Boolean)
      if (event.code === 'Escape' && !hasModifier) {
        stop()
        return
      }

      isSaving = true
      const isClearing = ['Backspace', 'Delete'].includes(event.code) && !hasModifier
      await change(recording, () =>
        isClearing
          ? clearHotkey(recording)
          : setHotkey(recording, {
              ...modifiers,
              code: event.code,
              keyCode: event.keyCode,
            })
      )
      isSaving = false
    }

    const handleKeyUp = (event: KeyboardEvent) => {
      event.preventDefault()
      event.stopImmediatePropagation()
      setPressedModifiers(getModifiersLabel(getModifiers(event, isWindows), isMacOSX))
    }

    const handlePointerDown = (event: PointerEvent) => {
      if (!recordingBoxRef.current?.contains(event.target as Node)) stop()
    }

    const handleVisibilityChange = () => {
      if (document.hidden) stop()
    }

    window.addEventListener('keydown', handleKeyDown, true)
    window.addEventListener('keyup', handleKeyUp, true)
    window.addEventListener('pointerdown', handlePointerDown, true)
    window.addEventListener('blur', stop)
    document.addEventListener('visibilitychange', handleVisibilityChange)

    startRecordingHotkey()
      .then(() => {
        isStarted = true
      })
      .catch(e => {
        console.error(e)
        stop()
      })

    return () => {
      window.removeEventListener('keydown', handleKeyDown, true)
      window.removeEventListener('keyup', handleKeyUp, true)
      window.removeEventListener('pointerdown', handlePointerDown, true)
      window.removeEventListener('blur', stop)
      document.removeEventListener('visibilitychange', handleVisibilityChange)
      setPressedModifiers('')
      stopRecordingHotkey().catch(e => console.error(e))
    }
  }, [recording])

  const startRecording = (action: HotkeyAction) => {
    setError(null)
    setRecording(action)
  }

  return (
    <>
      {hotkeys.map(({ action, label, problem: savedProblem }) => {
        const isRecording = recording === action
        const problem =
          error?.action === action ? error.problem : isRecording ? null : savedProblem

        return (
          <Box key={action} className="mb-4 last:mb-0" data-hotkey={action}>
            <div className="relative" ref={isRecording ? recordingBoxRef : undefined}>
              <InputField
                label={getHotkeyName(t, action)}
                value={isRecording ? pressedModifiers : label ?? ''}
                readOnly
                onClick={() => !isRecording && startRecording(action)}
                placeholder={
                  isRecording
                    ? t('Press your key combination...', { ns: 'settings2' })
                    : t('No keys set', { ns: 'settings2' })
                }
                classNameInput={`cursor-pointer ${
                  isRecording ? 'border-blue-300 dark:border-blue-600' : ''
                }`}
                error={problem ? getHotkeyProblemText(t, problem) : undefined}
              />
              {isRecording && (
                <div className="absolute right-3 top-8 text-xs text-blue-600 dark:text-blue-400">
                  <div className="flex items-center gap-1">
                    <div className="w-2 h-2 bg-blue-500 rounded-full animate-pulse"></div>
                    <span>{t('Recording...', { ns: 'settings2' })}</span>
                  </div>
                </div>
              )}
            </div>
            <Flex className="mt-2 gap-2 justify-start">
              {isRecording ? (
                <Button variant="secondary" size="sm" onClick={() => setRecording(null)}>
                  {t('Cancel', { ns: 'common' })}
                </Button>
              ) : (
                <>
                  <Button
                    variant="secondary"
                    size="sm"
                    onClick={() => startRecording(action)}
                  >
                    {label
                      ? t('Change', { ns: 'settings2' })
                      : t('Set', { ns: 'settings2' })}
                  </Button>
                  {label && (
                    <Button
                      variant="ghost"
                      size="sm"
                      onClick={() => change(action, () => clearHotkey(action))}
                    >
                      {t('Clear', { ns: 'history' })}
                    </Button>
                  )}
                </>
              )}
            </Flex>
          </Box>
        )
      })}
    </>
  )
}

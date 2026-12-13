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

/** `actions`: only these hotkeys, as the What's New tour shows one; all without it */
export default function HotkeySettings({ actions }: { actions?: HotkeyAction[] } = {}) {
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

  const cancelRecording = () => {
    setError(null)
    setRecording(null)
  }

  // The user can already be recording the other one
  const endRecording = (action: HotkeyAction) =>
    setRecording(current => (current === action ? null : current))

  const change = async (action: HotkeyAction, call: () => Promise<unknown>) => {
    try {
      await call()
      setError(current => (current?.action === action ? null : current))
      endRecording(action)
    } catch (e) {
      // The recording goes on, so that the user can press other keys
      const problem = e as HotkeyProblem
      setError({ action, problem })
      if (problem === 'notSaved') {
        endRecording(action)
      }
    }
  }

  useEffect(() => {
    if (!recording) return

    let isStarted = false
    let isSaving = false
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
        cancelRecording()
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

    // Not when the mouse is pressed: the page changes then, and the click would hit another button
    const handleClick = (event: MouseEvent) => {
      if (!recordingBoxRef.current?.contains(event.target as Node)) cancelRecording()
    }

    const handleVisibilityChange = () => {
      if (document.hidden) cancelRecording()
    }

    window.addEventListener('keydown', handleKeyDown, true)
    window.addEventListener('keyup', handleKeyUp, true)
    window.addEventListener('click', handleClick, true)
    window.addEventListener('blur', cancelRecording)
    document.addEventListener('visibilitychange', handleVisibilityChange)

    startRecordingHotkey()
      .then(() => {
        isStarted = true
      })
      .catch(e => {
        console.error(e)
        cancelRecording()
      })

    return () => {
      window.removeEventListener('keydown', handleKeyDown, true)
      window.removeEventListener('keyup', handleKeyUp, true)
      window.removeEventListener('click', handleClick, true)
      window.removeEventListener('blur', cancelRecording)
      document.removeEventListener('visibilitychange', handleVisibilityChange)
      setPressedModifiers('')
      stopRecordingHotkey().catch(e => console.error(e))
    }
  }, [recording])

  const startRecording = (action: HotkeyAction) => {
    setError(null)
    setRecording(action)
  }

  const shownHotkeys = actions
    ? hotkeys.filter(({ action }) => actions.includes(action))
    : hotkeys

  return (
    <>
      {shownHotkeys.map(({ action, label, problem: savedProblem }) => {
        const isRecording = recording === action
        const problem =
          error?.action === action ? error.problem : isRecording ? null : savedProblem

        return (
          <Box
            key={action}
            className="mb-4 last:mb-0"
            data-hotkey={action}
            data-setting={action}
            ref={isRecording ? recordingBoxRef : undefined}
          >
            <div className="relative">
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
                <Button variant="secondary" size="sm" onClick={cancelRecording}>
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

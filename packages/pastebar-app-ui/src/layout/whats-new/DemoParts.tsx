import { useEffect, useState, type ReactNode } from 'react'
import { RotateCcw } from 'lucide-react'
import { useTranslation } from 'react-i18next'

// Parts of the demos in the What's New tour. Only made-up items are shown: nothing is copied or pasted, and the
// windows of the app are not used.

/** A step of a demo: the key that it shows pressed, and how long it stays */
export type DemoFrame<T> = T & { key: string | null; duration: number }

/**
 * Plays the frames one after the other, and again. Stops when the user clicks in the demo: `play` starts it again
 * from the first frame.
 */
export function useAutoplay<T>(frames: DemoFrame<T>[]) {
  const [frame, setFrame] = useState(0)
  const [isPlaying, setIsPlaying] = useState(true)

  useEffect(() => {
    if (!isPlaying) return
    const timer = setTimeout(
      () => setFrame(current => (current + 1) % frames.length),
      frames[frame].duration
    )
    return () => clearTimeout(timer)
  }, [frame, isPlaying, frames])

  return {
    frame,
    isPlaying,
    stop: () => setIsPlaying(false),
    play: () => {
      setFrame(0)
      setIsPlaying(true)
    },
  }
}

/** The window of a demo, with the key being pressed on it and a button to play it again after a click */
export function DemoWindow({
  pressedKey,
  frame,
  isPlaying,
  onPlay,
  className,
  children,
}: {
  pressedKey: string | null
  /** Each frame shows its key again, also the same key */
  frame: number
  isPlaying: boolean
  onPlay: () => void
  className: string
  children: ReactNode
}) {
  const { t } = useTranslation()
  return (
    <div
      className={`relative h-[250px] overflow-hidden rounded-lg border border-slate-200 shadow-lg dark:border-slate-700 ${className}`}
      data-demo-window
    >
      {children}
      {isPlaying && pressedKey && (
        <kbd
          key={frame}
          aria-hidden
          className="animate-in fade-in zoom-in-50 duration-200 pointer-events-none absolute bottom-1.5 right-2 min-w-[34px] rounded-md border border-slate-300 border-b-[3px] bg-white px-2 py-0.5 text-center font-sans text-sm font-semibold text-slate-700 shadow-md dark:border-slate-500 dark:bg-slate-700 dark:text-slate-100"
        >
          {pressedKey}
        </kbd>
      )}
      {!isPlaying && (
        <button
          type="button"
          onClick={onPlay}
          className="absolute right-2 top-2 flex items-center gap-1 rounded-full bg-white/90 px-2 py-0.5 text-xs text-slate-600 shadow-sm hover:text-slate-900 dark:bg-slate-800/90 dark:text-slate-300 hover:dark:text-white"
        >
          <RotateCcw size={12} />
          {t('WHATS_NEW_0_8_1_INTRO:::play', { ns: 'tours' })}
        </button>
      )}
    </div>
  )
}

/** A key and what it does, as under the columns of Quick Clip Paste. Lit while the demo presses it. */
export function DemoHint({
  keys,
  pressedKey,
  children,
}: {
  keys: string
  pressedKey: string | null
  children: ReactNode
}) {
  const isPressed = !!pressedKey && keys.split(' ').includes(pressedKey)
  return (
    <span className="flex items-center gap-1">
      <kbd
        className={`px-1 rounded font-sans text-[10px] transition-colors ${
          isPressed
            ? 'bg-blue-500 text-white dark:bg-blue-600'
            : 'bg-slate-100 dark:bg-slate-800 text-slate-500 dark:text-slate-400'
        }`}
      >
        {keys}
      </kbd>
      {children}
    </span>
  )
}

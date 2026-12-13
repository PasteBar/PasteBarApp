import { useState } from 'react'
import { Check } from 'lucide-react'
import { useTranslation } from 'react-i18next'

import { Badge } from '~/components/ui'

import type { DemoData } from './demo-data'
import { DemoHint, DemoWindow, useAutoplay, type DemoFrame } from './DemoParts'

// Quick Paste as its window looks, with a made-up history: the demo goes down to an item with the keys and pastes
// it. Its own copy of the look of the rows (ClipboardHistoryQuickPasteRow), so that the window is not changed for
// the tour. Nothing is pasted.

type Place = { row: number; isPasted?: boolean }

const FRAMES: DemoFrame<Place>[] = [
  { row: 0, key: null, duration: 1600 },
  { row: 1, key: '↓', duration: 1000 },
  { row: 2, key: '↓', duration: 1000 },
  { row: 2, key: 'Enter', isPasted: true, duration: 2800 },
]

const isLink = (text: string) => /^https?:\/\/\S+$/.test(text.trim())

export default function QuickPasteDemo({ demo }: { demo: DemoData['quickPaste'] }) {
  const { t } = useTranslation()
  const tq = (key: string) => t(key, { ns: 'quickClipPaste' })
  const { frame, isPlaying, stop, play } = useAutoplay(FRAMES)
  const [chosen, setChosen] = useState<Place>(FRAMES[0])
  const place = isPlaying ? FRAMES[frame] : chosen
  const pressedKey = isPlaying ? FRAMES[frame].key : null

  const choose = (next: Place) => {
    stop()
    setChosen(next)
  }

  return (
    <DemoWindow
      pressedKey={pressedKey}
      frame={frame}
      isPlaying={isPlaying}
      onPlay={() => {
        setChosen(FRAMES[0])
        play()
      }}
      className="flex flex-col bg-gray-50 dark:bg-gray-800 pt-3 px-3 pb-2 select-none"
    >
      <div className="flex-1 min-h-0 overflow-hidden flex flex-col gap-1 pt-1">
        {demo.history.map((text, index) => {
          const isSelected = index === place.row
          const isPasted = isSelected && !!place.isPasted
          return (
            <div key={index} className="relative" data-demo-row={index}>
              <div
                onClick={() => choose({ row: index })}
                onDoubleClick={() => choose({ row: index, isPasted: true })}
                className={`rounded-md justify-start duration-300 relative px-3 py-0.5 shadow-none border-2 flex flex-col cursor-pointer ${
                  isPasted
                    ? 'bg-green-50 border-green-600 dark:bg-green-950/80 dark:border-green-800'
                    : isSelected
                      ? 'bg-blue-50 !shadow-sm border-blue-300 dark:bg-blue-950/80 dark:border-blue-900/80'
                      : 'bg-slate-50 hover:border-slate-300 dark:border-slate-800 dark:bg-slate-900 dark:hover:border-slate-700'
                }`}
              >
                <div className="text-ellipsis self-start text-sm w-full overflow-hidden">
                  <code
                    className={`justify-start whitespace-pre ${
                      isLink(text) ? 'underline decoration-slate-400' : ''
                    }`}
                  >
                    {text}
                  </code>
                </div>
                {isLink(text) && (
                  <div className="absolute right-1 bottom-1 mb-[2px] bg-slate-200 text-slate-700 dark:bg-slate-600 dark:text-slate-300 text-xs rounded-sm px-1.5">
                    {t('Type:::Link', { ns: 'common' })}
                  </div>
                )}
              </div>
              {isPasted && (
                <div className="absolute z-50 w-full top-[-9px] flex justify-center fade-in-animation">
                  <Badge
                    variant="default"
                    className="bg-green-700 dark:bg-green-800 dark:text-white pointer-events-none px-2 py-[1.5px] pr-4 text-[10px] uppercase font-semibold"
                  >
                    <Check size={14} className="mr-1" />
                    {t('Pasted', { ns: 'common' })}
                  </Badge>
                </div>
              )}
            </div>
          )
        })}
      </div>
      <div className="shrink-0 flex flex-wrap items-center gap-x-3 gap-y-1 pt-2 pl-0.5 pr-16 min-h-[30px] text-[11px] leading-4 text-slate-400 dark:text-slate-500">
        <DemoHint keys="↑ ↓" pressedKey={pressedKey}>
          {tq('move')}
        </DemoHint>
        <DemoHint keys="Enter" pressedKey={pressedKey}>
          {tq('paste')}
        </DemoHint>
        <span>{tq('type to find')}</span>
        <DemoHint keys="Esc" pressedKey={pressedKey}>
          {tq('close')}
        </DemoHint>
      </div>
    </DemoWindow>
  )
}

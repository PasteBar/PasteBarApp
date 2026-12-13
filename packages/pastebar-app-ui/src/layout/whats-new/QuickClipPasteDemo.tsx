import { useState, type ReactNode } from 'react'
import { Check } from 'lucide-react'
import { useTranslation } from 'react-i18next'

import { bgColor } from '~/lib/utils'

import type { DemoData } from './demo-data'
import { DemoHint, DemoWindow, useAutoplay, type DemoFrame } from './DemoParts'

// Quick Clip Paste as its window looks, with made-up clips: the demo moves from a tab to a board and a clip with the
// keys, and pastes it. Its own copy of the look of the window (pages/main/QuickClipPastePage.tsx), so that the window
// is not changed for the tour. Nothing is pasted.

type Column = 0 | 1 | 2
type Place = {
  tab: number
  board: number
  clip: number
  column: Column
  isPasted?: boolean
}

const TAB_COLORS = ['blue', 'emerald', 'violet']
const BOARD_COLORS = [
  ['sky', 'amber'],
  ['teal', 'rose'],
  ['slate', 'indigo'],
]

// To the second clip of the second board of the second tab, and Enter
const FRAMES: DemoFrame<Place>[] = [
  { tab: 0, board: 0, clip: 0, column: 0, key: null, duration: 1600 },
  { tab: 1, board: 0, clip: 0, column: 0, key: '↓', duration: 1000 },
  { tab: 1, board: 0, clip: 0, column: 1, key: '→', duration: 1000 },
  { tab: 1, board: 1, clip: 0, column: 1, key: '↓', duration: 1000 },
  { tab: 1, board: 1, clip: 0, column: 2, key: '→', duration: 1000 },
  { tab: 1, board: 1, clip: 1, column: 2, key: '↓', duration: 1000 },
  { tab: 1, board: 1, clip: 1, column: 2, key: 'Enter', isPasted: true, duration: 2800 },
]

const selectionRing = (isSelected: boolean, isFocused: boolean) =>
  isSelected
    ? isFocused
      ? 'ring-2 ring-blue-400 dark:ring-blue-500'
      : 'ring-1 ring-slate-400/70 dark:ring-slate-500'
    : ''

export default function QuickClipPasteDemo({
  demo,
}: {
  demo: DemoData['quickClipPaste']
}) {
  const { t } = useTranslation()
  const tq = (key: string) => t(key, { ns: 'quickClipPaste' })
  const { frame, isPlaying, stop, play } = useAutoplay(FRAMES)
  // Chosen with the mouse, after the demo is stopped
  const [chosen, setChosen] = useState<Place>(FRAMES[0])
  const place = isPlaying ? FRAMES[frame] : chosen
  const pressedKey = isPlaying ? FRAMES[frame].key : null

  const choose = (next: Partial<Place>) => {
    stop()
    setChosen({ ...place, isPasted: false, ...next })
  }

  const tab = demo.tabs[place.tab]
  const boards = tab?.boards ?? []
  const board = boards[place.board]
  const clips = board?.clips ?? []
  const tabColor = TAB_COLORS[place.tab] ?? 'slate'
  const boardColor = BOARD_COLORS[place.tab]?.[place.board] ?? 'slate'
  const tabTint = `bg-${tabColor}-100 dark:bg-${tabColor}-950 bg-opacity-70 dark:bg-opacity-60`

  return (
    <DemoWindow
      pressedKey={pressedKey}
      frame={frame}
      isPlaying={isPlaying}
      onPlay={() => {
        setChosen(FRAMES[0])
        play()
      }}
      className="flex flex-col gap-2 p-2 bg-white dark:bg-slate-900 select-none"
    >
      <div className="flex-1 min-h-0 grid gap-2 grid-rows-[minmax(0,1fr)] grid-cols-[minmax(0,0.6fr)_minmax(0,1fr)_minmax(0,1.8fr)] max-[479px]:grid-cols-[minmax(0,1fr)_minmax(0,1.15fr)]">
        {/* A narrow window has no room for the tabs: the boards and the clips stay */}
        <div className="flex flex-col min-h-0 max-[479px]:hidden">
          <Heading>{demo.collection}</Heading>
          <Panel className={`${tabTint} gap-1`}>
            {demo.tabs.map((demoTab, index) => (
              <div
                key={index}
                data-demo-tab={index}
                onClick={() => choose({ tab: index, board: 0, clip: 0, column: 0 })}
                className={`shrink-0 flex items-center px-2 py-1 rounded-md cursor-pointer text-sm min-w-0 text-slate-800 dark:text-slate-200 ${bgColor(
                  TAB_COLORS[index] ?? 'slate',
                  '200'
                )} ${
                  index === place.tab
                    ? 'font-medium'
                    : 'bg-opacity-50 dark:bg-opacity-40 hover:bg-opacity-80 dark:hover:bg-opacity-70'
                } ${selectionRing(index === place.tab, place.column === 0)}`}
              >
                <span className="truncate first-letter:uppercase">{demoTab.name}</span>
              </div>
            ))}
          </Panel>
        </div>

        <div className="flex flex-col min-h-0">
          <Heading>{tq('Boards')}</Heading>
          <Panel className={`${tabTint} gap-1`}>
            {boards.map((demoBoard, index) => (
              <div
                key={index}
                data-demo-board={index}
                onClick={() => choose({ board: index, clip: 0, column: 1 })}
                className={`shrink-0 flex items-center gap-1.5 px-2 py-1 rounded-md cursor-pointer text-sm min-w-0 ${bgColor(
                  BOARD_COLORS[place.tab]?.[index] ?? 'slate',
                  '200'
                )} hover:bg-opacity-80 dark:hover:bg-opacity-80 ${selectionRing(
                  index === place.board,
                  place.column === 1
                )}`}
              >
                <span className="truncate font-medium text-slate-800 dark:text-slate-200 first-letter:uppercase">
                  {demoBoard.name}
                </span>
                <span className="ml-auto shrink-0 min-w-[20px] max-[479px]:hidden text-center text-[11px] rounded-full bg-white/60 dark:bg-black/20 text-slate-500 dark:text-slate-300">
                  {demoBoard.clips.length}
                </span>
              </div>
            ))}
          </Panel>
        </div>

        <div className="flex flex-col min-h-0">
          <Heading>{board?.name}</Heading>
          <Panel
            className={`${bgColor(
              boardColor,
              '200'
            )} bg-opacity-70 dark:bg-opacity-70 items-start gap-1.5`}
          >
            {clips.map((clip, index) => {
              const isActive = index === place.clip && place.column === 2
              const isPasted = isActive && !!place.isPasted
              return (
                <div
                  key={index}
                  data-demo-clip={index}
                  title={!isActive ? `${clip.name}\n${clip.text}` : undefined}
                  onClick={() => choose({ clip: index, column: 2 })}
                  onDoubleClick={() => choose({ clip: index, column: 2, isPasted: true })}
                  className={`shrink-0 flex flex-col min-w-0 px-2 py-1 rounded-md cursor-pointer w-fit max-w-full bg-${boardColor}-50 dark:bg-${boardColor}-950 dark:bg-opacity-80 hover:bg-white dark:hover:bg-opacity-60 ${
                    isActive ? selectionRing(true, true) : ''
                  } ${
                    isPasted
                      ? 'ring-1 ring-green-600 !bg-green-50 dark:ring-green-700 dark:!bg-green-900'
                      : ''
                  }`}
                >
                  <div className="flex items-center gap-2 min-w-0">
                    <span className="truncate text-sm font-medium text-slate-800 dark:text-slate-200">
                      {clip.name}
                    </span>
                    {isPasted && (
                      <span className="shrink-0 flex items-center rounded-full bg-green-700 dark:bg-green-800 text-white px-1.5 py-px text-[10px] uppercase font-semibold fade-in-animation">
                        <Check size={12} className="mr-0.5" />
                        {t('Pasted', { ns: 'common' })}
                      </span>
                    )}
                  </div>
                  {isActive && (
                    <span className="truncate text-xs text-slate-500 dark:text-slate-400">
                      {clip.text}
                    </span>
                  )}
                </div>
              )
            })}
          </Panel>
        </div>
      </div>

      <div className="shrink-0 flex flex-wrap items-center gap-x-3 gap-y-1 pl-0.5 pr-16 min-h-[28px] text-[11px] leading-4 text-slate-400 dark:text-slate-500">
        <DemoHint keys="↑ ↓" pressedKey={pressedKey}>
          {tq('move')}
        </DemoHint>
        <DemoHint keys="← →" pressedKey={pressedKey}>
          {tq('tabs · boards · clips')}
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

function Heading({ children }: { children: ReactNode }) {
  return (
    <div className="shrink-0 px-1 mb-1 text-[10px] leading-4 uppercase tracking-wide font-semibold text-slate-400 dark:text-slate-500 truncate">
      {children}
    </div>
  )
}

function Panel({ className, children }: { className: string; children: ReactNode }) {
  return (
    <div
      className={`flex-1 min-h-0 overflow-hidden flex flex-col p-1.5 rounded-lg ${className}`}
    >
      {children}
    </div>
  )
}

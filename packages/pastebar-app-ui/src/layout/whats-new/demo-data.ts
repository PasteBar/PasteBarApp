import { load } from 'js-yaml'

// The made-up clips and history of the demos in the What's New tour, in `locales/demo`. Not translations of the app:
// only the file of the language shown is loaded, when the tour opens.

export type DemoClip = { name: string; text: string }
export type DemoBoard = { name: string; clips: DemoClip[] }
export type DemoTab = { name: string; boards: DemoBoard[] }
export type DemoData = {
  quickClipPaste: { collection: string; tabs: DemoTab[] }
  quickPaste: { history: string[] }
}

const files = import.meta.glob<string>('../../locales/demo/*.yaml', {
  query: '?raw',
  import: 'default',
})

const isText = (value: unknown): value is string =>
  typeof value === 'string' && value.trim().length > 0

/** The places the demos move through are there: 3 tabs, the boards and clips of the second tab, 3 history items */
function isComplete(data: unknown): data is DemoData {
  const demo = data as DemoData | null
  const tabs = demo?.quickClipPaste?.tabs
  const history = demo?.quickPaste?.history
  return (
    isText(demo?.quickClipPaste?.collection) &&
    Array.isArray(tabs) &&
    tabs.length >= 3 &&
    tabs.every(
      tab =>
        isText(tab?.name) &&
        Array.isArray(tab.boards) &&
        tab.boards.length > 0 &&
        tab.boards.every(
          board =>
            isText(board?.name) &&
            Array.isArray(board.clips) &&
            board.clips.length > 0 &&
            board.clips.every(clip => isText(clip?.name) && isText(clip?.text))
        )
    ) &&
    tabs[1].boards.length >= 2 &&
    tabs[1].boards[1].clips.length >= 2 &&
    Array.isArray(history) &&
    history.length >= 3 &&
    history.every(isText)
  )
}

async function read(language: string) {
  const file = files[`../../locales/demo/${language}.yaml`]
  if (!file) return null
  try {
    const data = load(await file())
    return isComplete(data) ? data : null
  } catch (error) {
    console.error(`Failed to read the demo of the tour in ${language}`, error)
    return null
  }
}

/** In the language, or in English when it has none or it is not complete */
export async function loadDemoData(language: string): Promise<DemoData | null> {
  return (await read(language)) ?? (await read('en'))
}

import i18n from '~/locales'
import {
  getSettingId,
  Setting,
  SETTINGS_PAGES,
  SWITCHES,
} from '~/pages/settings/settingsMap'

import { IS_APP_STORE } from '~/lib/distribution'

/** Also finds "Einfugen", "ЕЩЕ" and "istatistik" for "Einfügen", "ещё" and "İstatistik" */
const simplify = (text: string) =>
  text
    .toLowerCase()
    .normalize('NFD')
    .replace(/\p{M}/gu, '')
    .replace(/ı/g, 'i')
    .replace(/ß/g, 'ss')

/** "auto-start" also finds "auto start" */
const getWords = (query: string) =>
  simplify(query)
    .split(/[\s\p{P}]+/u)
    .filter(Boolean)

/** Cuts a text into parts, and tells which of them are words of the query */
export function markWords(text: string, query: string) {
  const letters = [...text]
  let simple = ''
  // Which letter each character of the simplified text comes from
  const origin: number[] = []
  letters.forEach((letter, index) => {
    for (const char of simplify(letter)) {
      simple += char
      origin.push(index)
    }
  })

  const marked = new Set<number>()
  for (const word of getWords(query)) {
    for (let at = simple.indexOf(word); at >= 0; at = simple.indexOf(word, at + 1)) {
      for (let i = at; i < at + word.length; i++) marked.add(origin[i])
    }
  }

  const parts: { text: string; isMarked: boolean }[] = []
  letters.forEach((letter, index) => {
    const isMarked = marked.has(index)
    const last = parts[parts.length - 1]
    if (last?.isMarked === isMarked) last.text += letter
    else parts.push({ text: letter, isMarked })
  })
  return parts
}

export interface FoundSetting {
  id: string
  title: string
  /** Why it was found, or the card that it is in */
  hint?: string
  /** Title of the setting that must be turned on first */
  turnOnFirst?: string
  /** Where to go on the page, with the next one if the first is not there */
  targets: string[]
}

export interface FoundPage {
  path: string
  title: string
  settings: FoundSetting[]
}

type State = Record<keyof typeof SWITCHES, boolean>

/** The part of a text with the word, for a single line */
function getPart(text: string, word: string) {
  const at = simplify(text).indexOf(word)
  if (at < 30) return text
  const start = text.lastIndexOf(' ', at - 12)
  return `…${text.slice(start < at - 30 ? at - 12 : start + 1)}`
}

/** Makes a search in English and in the language of the user. Without a query, it gives all settings. */
export function createSettingsSearch(system: Setting['system'] | undefined) {
  const languages = [...new Set([i18n.resolvedLanguage ?? 'en', 'en'])]
  // Not with t(), which saves missing texts to the files of the language in development
  const read = ([ns, key]: Setting['title']) =>
    languages.map(
      language =>
        (i18n.getResource(language, ns, key) ||
          i18n.getResource('en', ns, key) ||
          key) as string
    )

  const pages = SETTINGS_PAGES.map(({ path, title, settings }) => {
    const pageTitles = read(title)
    const own = settings.filter(
      setting =>
        (!setting.system || setting.system === system) &&
        !(IS_APP_STORE && setting.notInAppStore)
    )
    return {
      path,
      title: pageTitles[0],
      settings: own.map(setting => {
        const card = own.find(other => getSettingId(other) === setting.card)
        const titles = read(setting.title)
        const texts = (setting.texts ?? []).flatMap(read)
        // What it is about, which counts more than what its description mentions
        const topic = simplify(
          [...titles, ...(card ? read(card.title) : []), setting.words ?? ''].join('\n')
        )
        return {
          setting,
          card: card && read(card.title)[0],
          titles,
          texts,
          simpleTitles: titles.map(simplify),
          topic,
          all: simplify([topic, ...texts, ...pageTitles].join('\n')),
        }
      }),
    }
  })

  return (query: string, state: State): FoundPage[] => {
    const simpleQuery = simplify(query.trim())
    const words = getWords(query)
    const hasAll = (text: string) => words.every(word => text.includes(word))

    const getRank = ({ simpleTitles, topic }: (typeof pages)[0]['settings'][0]) => {
      if (simpleTitles.some(title => title.startsWith(simpleQuery))) return 0
      if (
        simpleTitles.some(title => words.every(word => ` ${title}`.includes(` ${word}`)))
      )
        return 1
      if (simpleTitles.some(hasAll)) return 2
      return hasAll(topic) ? 3 : 4
    }

    const getHint = ({
      titles,
      simpleTitles,
      texts,
      card,
    }: (typeof pages)[0]['settings'][0]) => {
      if (words.length && !hasAll(simpleTitles[0])) {
        if (titles[1] && hasAll(simpleTitles[1])) return titles[1]
        const text = texts.find(text => hasAll(simplify(text)))
        if (text) return getPart(text, words[0])
      }
      return card
    }

    return pages
      .map(({ path, title, settings }) => {
        const found = settings
          .filter(({ all }) => hasAll(all))
          .map(entry => ({ entry, rank: words.length ? getRank(entry) : 0 }))
          .sort((a, b) => a.rank - b.rank)
        return {
          path,
          title,
          rank: found[0]?.rank ?? 9,
          settings: found.map(({ entry }) => {
            const { setting, titles } = entry
            const off = setting.needs?.find(name => !state[name])
            return {
              id: getSettingId(setting),
              title: titles[0],
              hint: getHint(entry),
              turnOnFirst: off && read(SWITCHES[off])[0],
              targets: off
                ? [SWITCHES[off][1]]
                : [getSettingId(setting), ...(setting.card ? [setting.card] : [])],
            }
          }),
        }
      })
      .filter(({ settings }) => settings.length > 0)
      .sort((a, b) => a.rank - b.rank)
  }
}

let timer: ReturnType<typeof setTimeout> | undefined

function clearHighlight() {
  for (const name of ['pulse-setting', 'scale-setting']) {
    document.querySelector(`.${name}`)?.classList.remove(name)
  }
}

/** It is short, so it must not start while the page still scrolls */
function highlightAfterScroll(element: Element, lastTop?: number, tries = 30) {
  const { top } = element.getBoundingClientRect()
  if (top !== lastTop && tries > 0) {
    timer = setTimeout(() => highlightAfterScroll(element, top, tries - 1), 50)
    return
  }

  element.classList.add('pulse-setting')
  // The whole card, also for a row in it
  const card = element.closest('[data-setting]:is(.border, .border-2)') ?? element
  card.classList.add('scale-setting')

  const end = (event: Event) => {
    // Not when something in it has ended
    if (event.target !== element) return
    clearHighlight()
    element.removeEventListener('animationend', end)
  }
  element.addEventListener('animationend', end)
}

/** Not with scrollIntoView, which also moves the sidebar and the title of the page */
export function scrollToSetting(element: Element, behavior: ScrollBehavior) {
  const page = element.closest('.simplebar-content-wrapper')
  if (page) {
    const { top: pageTop, height } = page.getBoundingClientRect()
    const space = Math.max((height - element.clientHeight) / 2, 16)
    page.scrollBy({
      top: element.getBoundingClientRect().top - pageTop - space,
      behavior,
    })
  }
}

/** Scrolls to a setting on the page that is opening, and highlights it */
export function showSetting(targets: string[]) {
  clearTimeout(timer)
  clearHighlight()
  const started = Date.now()
  let lastTop: number | undefined

  const find = (ids: string[]) =>
    ids
      .map(id => document.querySelector(`[data-setting="${CSS.escape(id)}"]`))
      .find(Boolean)

  const look = () => {
    const time = Date.now() - started
    const element = find(time < 500 ? targets.slice(0, 1) : targets)
    const top = element?.getBoundingClientRect().top
    // Some cards get their content later and move the ones below them
    if (!element || top !== lastTop) {
      lastTop = top
      if (time < 3000) timer = setTimeout(look, 100)
      return
    }

    scrollToSetting(element, 'smooth')
    // The next Tab goes to its switch, if the user has not gone somewhere else
    if (element instanceof HTMLElement && document.activeElement === document.body) {
      element.tabIndex = -1
      element.focus({ preventScroll: true })
    }
    timer = setTimeout(() => highlightAfterScroll(element), 50)
  }
  timer = setTimeout(look, 50)
}

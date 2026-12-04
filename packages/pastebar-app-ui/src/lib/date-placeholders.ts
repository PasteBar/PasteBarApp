import { Options } from '~/store/options'

// The same formats are in `services/date_placeholders.rs`, which fills them when a clip is copied

const PLACEHOLDER = /^\s*(datetime|date|time)\s*(?::([^{}\r\n]*))?$/i

export const DATE_FORMATS = [
  'YYYY-MM-DD',
  'DD.MM.YYYY',
  'D.M.YYYY',
  'DD/MM/YYYY',
  'MM/DD/YYYY',
  'YYYY/MM/DD',
]

export const TIME_FORMATS = ['HH:mm', 'HH:mm:ss', 'h:mm A', 'h:mm:ss A']

export function formatDate(date: Date, format: string): string {
  const two = (number: number) => String(number).padStart(2, '0')
  const hours = date.getHours()
  const hour12 = hours % 12 || 12

  const parts: Record<string, string> = {
    YYYY: String(date.getFullYear()).padStart(4, '0'),
    YY: two(date.getFullYear() % 100),
    MM: two(date.getMonth() + 1),
    M: String(date.getMonth() + 1),
    DD: two(date.getDate()),
    D: String(date.getDate()),
    HH: two(hours),
    H: String(hours),
    hh: two(hour12),
    h: String(hour12),
    mm: two(date.getMinutes()),
    m: String(date.getMinutes()),
    ss: two(date.getSeconds()),
    s: String(date.getSeconds()),
    A: hours < 12 ? 'AM' : 'PM',
    a: hours < 12 ? 'am' : 'pm',
  }

  return format.replace(
    /\[([^\]]*)\]|Y+|M+|D+|H+|h+|m+|s+|A+|a+/g,
    (part, text?: string) => text ?? parts[part] ?? part
  )
}

type DateOptions = Pick<
  Options,
  'isDatePlaceholdersEnabled' | 'datePlaceholderFormat' | 'timePlaceholderFormat'
>

/** The current date for the name in `{{name}}`, or null if it is not one */
export function datePlaceholderValue(name: string, options: DateOptions): string | null {
  const [, kind, ownFormat] = PLACEHOLDER.exec(name) ?? []
  if (!kind || !options.isDatePlaceholdersEnabled) {
    return null
  }
  const { datePlaceholderFormat: date, timePlaceholderFormat: time } = options
  const format = { date, time, datetime: `${date} ${time}` }[kind.toLowerCase()]
  return formatDate(new Date(), ownFormat?.trim() || format || '')
}

/** The date placeholders in a text, as templates that can be shown like those of the user */
export function datePlaceholderTemplates(text: string, options: DateOptions) {
  if (!options.isDatePlaceholdersEnabled) {
    return []
  }
  return [...text.matchAll(/\{\{\s*(.*?)\s*\}\}/g)].flatMap(([, name]) => {
    const value = datePlaceholderValue(name, options)
    // HH and hh are different
    return value === null ? [] : [{ name, value, isEnabled: true, isCaseSensitive: true }]
  })
}

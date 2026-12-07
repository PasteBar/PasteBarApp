import { format, Locale } from 'date-fns'
import en from 'date-fns/locale/en-US'
import esES from 'date-fns/locale/es'
import id from 'date-fns/locale/id'
import it from 'date-fns/locale/it'
import ja from 'date-fns/locale/ja'
import nl from 'date-fns/locale/nl'
import ptBR from 'date-fns/locale/pt-BR'
import ru from 'date-fns/locale/ru'
import uk from 'date-fns/locale/uk'
import zhCN from 'date-fns/locale/zh-CN'
import zhTW from 'date-fns/locale/zh-TW'

interface LocaleMap {
  [key: string]: Locale
}

const locales: LocaleMap = { en, esES, ru, uk, it, zhCN, zhTW, nl, ptBR, id, ja }

export function formatLocale(date: Date | number, formatStr = 'Pp'): string {
  const currentLocale = window.__locale__ || 'en'
  const localeToUse = locales[currentLocale] || en

  return format(date, formatStr, {
    locale: localeToUse,
  })
}

export { locales }

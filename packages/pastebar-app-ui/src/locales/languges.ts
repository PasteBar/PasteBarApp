import brFlagUrl from '~/assets/images/br-flag.svg'
import jpFlagUrl from '~/assets/images/jp-flag.svg'
import nlFlagUrl from '~/assets/images/nl-flag.svg'
import zhTwFlagUrl from '~/assets/images/zhtw-flag.png'

export const DEFAULT_LOCALE = 'en'

export const LANGUAGES: {
  code: string
  name: string
  website: string
  flag: string
  flagSrc?: string
}[] = [
  {
    code: 'en',
    name: 'English',
    website: 'www.pastebar.app',
    flag: '🇺🇸',
  },
  { code: 'esES', name: 'Español', flag: '🇪🇸', website: 'www.pastebar.app' },
  { code: 'de', name: 'Deutsch', flag: '🇩🇪', website: 'www.pastebar.app' },
  { code: 'fr', name: 'Français', flag: '🇫🇷', website: 'www.pastebar.app' },
  { code: 'it', name: 'Italiano', flag: '🇮🇹', website: 'www.pastebar.app' },
  { code: 'tr', name: 'Türkçe', flag: '🇹🇷', website: 'www.pastebar.app' },
  { code: 'zhCN', name: '简体中文', flag: '🇨🇳', website: 'www.pastebar.app' },
  {
    code: 'ru',
    name: 'Русский',
    website: 'www.pastebar.ru',
    flag: '🇷🇺',
  },
  { code: 'uk', name: 'Українська', flag: '🇺🇦', website: 'www.pastebar.app' },
  // The flag font of the app has no flags for these three (it shows letters), so they come as pictures
  { code: 'nl', name: 'Nederlands', flag: '🇳🇱', flagSrc: nlFlagUrl, website: 'www.pastebar.app' },
  {
    code: 'ptBR',
    name: 'Português (Brasil)',
    flag: '🇧🇷',
    flagSrc: brFlagUrl,
    website: 'www.pastebar.app',
  },
  { code: 'id', name: 'Bahasa Indonesia', flag: '🇮🇩', website: 'www.pastebar.app' },
  { code: 'ja', name: '日本語', flag: '🇯🇵', flagSrc: jpFlagUrl, website: 'www.pastebar.app' },
  {
    code: 'zhTW',
    name: '繁體中文',
    website: 'www.pastebar.app',
    flag: '繁',
    flagSrc: zhTwFlagUrl,
  },
]

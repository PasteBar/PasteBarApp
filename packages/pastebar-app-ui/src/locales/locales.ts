import { invoke } from '@tauri-apps/api/core'
import { settingsStore } from '~/store'
import i18n, { type BackendModule } from 'i18next'
import LanguageDetector from 'i18next-browser-languagedetector'
import TimeAgo from 'javascript-time-ago'
import deTimeAgo from 'javascript-time-ago/locale/de'
import enTimeAgo from 'javascript-time-ago/locale/en'
import esTimeAgo from 'javascript-time-ago/locale/es'
import frTimeAgo from 'javascript-time-ago/locale/fr'
import idTimeAgo from 'javascript-time-ago/locale/id'
import itTimeAgo from 'javascript-time-ago/locale/it'
import jaTimeAgo from 'javascript-time-ago/locale/ja'
import nlTimeAgo from 'javascript-time-ago/locale/nl'
import ptTimeAgo from 'javascript-time-ago/locale/pt'
import ruTimeAgo from 'javascript-time-ago/locale/ru'
import ukTimeAgo from 'javascript-time-ago/locale/uk'
import zhTimeAgo from 'javascript-time-ago/locale/zh'
import zhHantTimeAgo from 'javascript-time-ago/locale/zh-Hant'
import { initReactI18next } from 'react-i18next'
// @ts-expect-error - Vite plugin
// eslint-disable-next-line import/no-unresolved
import resources, { loaders, namespaces } from 'virtual:i18next-loader'

import { DEFAULT_LOCALE, LANGUAGES } from './languges'
import { missingKeys, saveMissingKeysDevOnly } from './translation-utils'

TimeAgo.addDefaultLocale(enTimeAgo)
TimeAgo.addLocale(deTimeAgo)
TimeAgo.addLocale(esTimeAgo)
TimeAgo.addLocale(frTimeAgo)
TimeAgo.addLocale(ruTimeAgo)
TimeAgo.addLocale(ukTimeAgo)
TimeAgo.addLocale(zhTimeAgo)
TimeAgo.addLocale(zhHantTimeAgo)
TimeAgo.addLocale(itTimeAgo)
TimeAgo.addLocale(nlTimeAgo)
TimeAgo.addLocale(ptTimeAgo)
TimeAgo.addLocale(idTimeAgo)
TimeAgo.addLocale(jaTimeAgo)

export const timeAgoCache = new Map()

// Define a mapping for non-dash language codes to the correct dash format
const langCodeMapping: { [key: string]: string } = {
  zhCN: 'zh-CN',
  zhTW: 'zh-Hant',
  esES: 'es-ES',
  ptBR: 'pt',
}

const DOCUMENT_LANGUAGES: Record<string, string> = { nl: 'nl', ptBR: 'pt-BR', id: 'id', ja: 'ja' }

const timeAgoInstancesCache = {
  en: new TimeAgo(DEFAULT_LOCALE),
}

export let missingKeyInterval: NodeJS.Timeout | undefined

type LanguageModule = { default: Record<string, Record<string, unknown>> }
const languageLoaders = loaders as Record<string, () => Promise<LanguageModule>>

/**
 * English is in the bundle. The language of the user is loaded with it, and another one when the
 * user switches to it, so a page does not load the texts of all languages.
 */
const lazyLanguages: BackendModule = {
  type: 'backend',
  init() {},
  read(language, namespace, callback) {
    const load = languageLoaders[language]
    if (!load) {
      callback(null, {})
      return
    }
    // Asked for each namespace: the module is loaded once
    load().then(
      module => callback(null, (module.default[namespace] ?? {}) as never),
      error => callback(error, null)
    )
  },
}

const isDev = import.meta.env.DEV
const fallbackLng = !isDev
  ? DEFAULT_LOCALE
  : import.meta.env.VITE_DISABLE_LANGUAGE_FALLBACK
    ? false
    : DEFAULT_LOCALE

if (isDev) {
  console.log('Fallback Lang', fallbackLng)
  console.log('Translations', resources)
}

/** Wait for it before the first render: then the texts of the language are there. */
export const i18nReady = i18n
  .use(LanguageDetector)
  .use(lazyLanguages)
  .use(initReactI18next)
  .init(
    {
      debug: false,
      resources,
      // Only English is bundled, the others come from lazyLanguages
      partialBundledLanguages: true,
      ns: namespaces,
      fallbackLng,
      detection: {
        order: ['localStorage', 'cookie', 'navigator'],
        caches: ['localStorage'],
      },
      supportedLngs: LANGUAGES.map(lang => lang.code),
      interpolation: {
        escapeValue: false,
      },
      saveMissing: isDev,
      defaultNS: 'common',
      keySeparator: ':::', // Use ::: instead of . for key separation
      nsSeparator: false, // Disable namespace separator if you're not using namespaces
      saveMissingTo: 'current', // Save missing keys to all files
      updateMissing: isDev,
      missingKeyHandler: async (languages, namespace, translationKey, fallbackValue) => {
        if (!isDev) {
          return
        }

        if (import.meta.env.VITE_DISABLE_SAVE_TRANSLATIONS) {
          return
        }

        if (['tours'].includes(namespace)) {
          return
        }

        console.warn(
          'missingKeyHandler',
          languages,
          namespace,
          translationKey,
          fallbackValue
        )

        const resources = i18n.services.resourceStore.data[languages[0] ?? DEFAULT_LOCALE]
        const checkNs = namespace ?? 'common'
        // Not for a language whose texts are not loaded (yet): nothing is missing there
        if (!resources?.[checkNs]) {
          return
        }
        const keys = Object.keys(resources[checkNs])

        const key = keys.find(key => key === translationKey)
        if (key) {
          console.log('Key already found in translations', key)
          return
        }

        if (
          missingKeys.some(
            key => key.translationKey === translationKey && key.namespace === namespace
          )
        ) {
          return
        }
        console.debug(
          `Translations [${namespace}]:[${translationKey}] not available in ${languages.join(
            ', '
          )}. Fallback value: ${fallbackValue}.`
        )

        missingKeys.push({
          translationKey: translationKey,
          namespace: namespace ?? '',
          language: languages[0] ?? DEFAULT_LOCALE,
          fallbackValue: fallbackValue ?? '',
        })

        if (!missingKeyInterval && missingKeys.length > 0) {
          missingKeyInterval = setInterval(async () => {
            if (missingKeys.length > 0) {
              await saveMissingKeysDevOnly()
            }
          }, 5_000)
        }
      },
      react: {
        // Changing the language loads it first, so the texts are always there
        useSuspense: false,
        transSupportBasicHtmlNodes: true, // allow <br/> and simple html elements in translations
        transKeepBasicHtmlNodesFor: ['br', 'strong', 'b', 'i'], // don't convert to <1></1> if simple react elements
      },
    },
    async err => {
      if (err) {
        console.log(err)
      }
      window.__locale__ = i18n.language
    }
  )

// "ptBR" is not a locale that Intl knows, so i18next would find no plural forms (_one, _other) for it and
// show "1 campos". They come from pt-BR. Only for this new language: the others work as before.
const pluralResolver = i18n.services.pluralResolver as {
  getRule: (code: string, options?: object) => unknown
}
const getPluralRule = pluralResolver.getRule.bind(pluralResolver)
pluralResolver.getRule = (code, options) =>
  getPluralRule(code === 'ptBR' ? 'pt-BR' : code, options)

// The language a page starts with is not a choice of the user, so it is not saved or sent. Before
// the texts were loaded later, the start was over before this listener existed.
let isStarted = false
// The choice was made in the other window, which also saves it
let syncedLanguage: string | undefined
i18nReady.finally(() => {
  isStarted = true
})

i18n.on('languageChanged', async function (lng) {
  window.__locale__ = lng
  // The languages added in 0.8.0 tell their language to the page (screen readers, and Japanese fonts in
  // globals.css). The others keep lang="en" of the pages, as before.
  document.documentElement.lang = DOCUMENT_LANGUAGES[lng] ?? 'en'
  // eslint-disable-next-line sonarjs/no-empty-collection
  timeAgoCache.clear()
  if (!isStarted) {
    return
  }
  if (lng === syncedLanguage) {
    // Not sent back: the other window can have a newer one by now
    settingsStore.setState({ userSelectedLanguage: lng })
    return
  }
  settingsStore.getState().setUserSelectedLanguage(lng)
  invoke('change_menu_language', { language: lng })
  invoke('build_system_menu')
})

let latestSwitch = 0
let loadingLanguage: string | undefined

/** The language that this page has, or will have as soon as its texts are loaded */
export const getWantedLanguage = () =>
  loadingLanguage ?? settingsStore.getState().userSelectedLanguage

// One load for each language. A second i18n.loadLanguages() for a language that is still loading
// does not always finish, so a second request would wait for ever.
const loading: Record<string, Promise<unknown>> = {}
function loadLanguage(language: string) {
  loading[language] ??= i18n.loadLanguages(language).catch(error => {
    delete loading[language]
    throw error
  })
  return loading[language]
}

/**
 * Changes the language after its texts are loaded. Use it instead of i18n.changeLanguage(): only
 * the latest request is applied, and a language whose texts could not be loaded is not applied.
 */
export async function switchLanguage(language: string | undefined, isSynced = false) {
  if (!language) {
    return
  }
  const request = ++latestSwitch
  loadingLanguage = language
  await loadLanguage(language).catch(() => {})
  if (request !== latestSwitch) {
    return
  }
  loadingLanguage = undefined
  if (languageLoaders[language] && !i18n.hasResourceBundle(language, 'common')) {
    console.error(`The texts of the language ${language} could not be loaded`)
    return
  }
  syncedLanguage = isSynced ? language : undefined
  await i18n.changeLanguage(language)
}

export const timeAgoInstance = () => {
  let lang =
    langCodeMapping[i18n.language === 'en' ? 'en' : i18n.language] ||
    (i18n.language === 'en' ? 'en' : i18n.language)

  if (!timeAgoInstancesCache[lang as keyof typeof timeAgoInstancesCache]) {
    timeAgoInstancesCache[lang as keyof typeof timeAgoInstancesCache] = new TimeAgo(lang)
  }
  return timeAgoInstancesCache[lang as keyof typeof timeAgoInstancesCache]
}

export default i18n

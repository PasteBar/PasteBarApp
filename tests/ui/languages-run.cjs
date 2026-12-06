// Each page loads only English and the language of the user
const { chromium, fakeTauri } = require('./harness.cjs')
const tauri2 = require('./tauri2.cjs')
const { extraInit } = require('./clips.cjs')

const URL = process.env.QP_URL
const LANGUAGES = { de: 'de', esES: 'es', fr: 'fr', it: 'it', ru: 'ru', tr: 'tr', uk: 'uk', zhCN: 'zh', zhTW: 'zh', nl: 'nl', ptBR: 'pt', id: 'id', ja: 'ja' }
let failed = 0
const check = (name, got, want) => {
  const ok = JSON.stringify(got) === JSON.stringify(want)
  if (!ok) failed++
  console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}: ${JSON.stringify(got)}${ok ? '' : `   expected ${JSON.stringify(want)}`}`)
}

const PAGES = { main: '/history', history: '/history-index', quickpaste: '/quickpaste-index.html' }
const LANGUAGE_FILE = new RegExp(`(?:i18next-loader/|assets/)(${Object.keys(LANGUAGES).join('|')})(?:-[\\w-]+\\.js)?$`)

async function open(label, language, { slow } = {}) {
  const browser = await chromium.launch({ channel: 'chrome', headless: true })
  const page = await browser.newPage({ viewport: { width: label === 'main' ? 1300 : 420, height: 850 } })
  const loaded = []
  page.on('request', request => {
    const name = decodeURIComponent(request.url()).match(LANGUAGE_FILE)?.[1]
    if (name) loaded.push(name)
  })
  if (slow) {
    await page.route(
      url => decodeURIComponent(url.href).match(LANGUAGE_FILE)?.[1] === slow,
      route => setTimeout(() => route.continue(), 1500)
    )
  }
  await page.addInitScript(fakeTauri, { total: 20, pinned: 0, autoUpdate: true, saved: { userSelectedLanguage: { valueText: language } } })
  await page.addInitScript(l => { window.__TAURI_METADATA__ = { __windows: [{ label: 'main' }, { label: 'history' }], __currentWindow: { label: l } } }, label)
  await page.addInitScript(extraInit, { multiple: false, settings: { userSelectedLanguage: { valueText: language } } })
  await page.addInitScript(tauri2.shim, tauri2.options())
  await page.addInitScript(language => {
    window.__languages = []
    const save = window.__commands.update_setting
    window.__commands.update_setting = args => {
      if (args.setting.name === 'userSelectedLanguage') window.__languages.push(args.setting.valueText)
      return save(args)
    }
    if (!localStorage.getItem('i18nextLng')) localStorage.setItem('i18nextLng', language)
    // Everything that was on the page while it opened
    window.__seen = new Set()
    const look = () => {
      document.querySelectorAll('body *').forEach(e => {
        for (const text of [e.childElementCount ? '' : e.textContent, e.title, e.placeholder]) {
          if (text?.trim()) window.__seen.add(text.trim())
        }
      })
      requestAnimationFrame(look)
    }
    requestAnimationFrame(look)
  }, language)
  // Tauri serves the page without the extension
  await page.route(URL + '/history-index', async r => r.fulfill({ response: await r.fetch({ url: URL + '/history-index.html' }) }))
  await page.goto(URL + PAGES[label])
  await page.getByText('item 1 text').first().waitFor({ timeout: 60000 })
  await page.waitForTimeout(800)
  return { browser, page, loaded: () => [...new Set(loaded)] }
}

const sync = (page, value, from) =>
  page.evaluate(([value, from]) => window.__emit('settings-store-sync', { setting: 'userSelectedLanguage', value }, from), [value, from])
const language = page => page.evaluate(() => [window.__locale__, localStorage.getItem('i18nextLng')])
// What was saved as the choice of the user
const saved = page => page.evaluate(() => window.__languages)

;(async () => {
  for (const label of Object.keys(PAGES)) {
    const { browser, page, loaded } = await open(label, 'en')
    check(`${label} in English loads no other language`, loaded(), [])
    await browser.close()
  }

  // Some texts of these pages, in English
  const ENGLISH = ['History', 'Find in history...', 'Split Windows', 'View', 'Clipboard History', 'now']
  for (const name of Object.keys(LANGUAGES)) {
    for (const label of ['main', 'quickpaste']) {
      const { browser, page, loaded } = await open(label, name)
      check(`${label} in ${name} loads only that`, loaded(), [name])
      const seen = await page.evaluate(() => [...window.__seen])
      check(`${label} in ${name} never shows English`, ENGLISH.filter(text => seen.includes(text)), [])
      check(`${label} in ${name} keeps it`, await language(page), [name, name])
      await browser.close()
    }
  }

  // The other window changes the language
  {
    const { browser, page, loaded } = await open('history', 'en')
    await sync(page, 'ru', 'main')
    await page.waitForTimeout(900)
    check('the history window follows the main window', await language(page), ['ru', 'ru'])
    await sync(page, 'en', 'main')
    await page.waitForTimeout(500)
    check('and back to English', await language(page), ['en', 'en'])
    check('it loaded only that one', loaded(), ['ru'])
    await browser.close()
  }
  {
    const { browser, page } = await open('history', 'en', { slow: 'de' })
    const before = (await saved(page)).length
    await sync(page, 'de', 'main')
    await page.waitForTimeout(200)
    await sync(page, 'en', 'main')
    await page.waitForTimeout(2500)
    check('back to English while the other one is still loading', await language(page), ['en', 'en'])
    await sync(page, 'de', 'main')
    await page.waitForTimeout(900)
    check('it can still be chosen', await language(page), ['de', 'de'])
    check('the other window saves it, and gets nothing back', (await saved(page)).length, before)
    await browser.close()
  }

  process.exit(failed ? 1 : 0)
})()

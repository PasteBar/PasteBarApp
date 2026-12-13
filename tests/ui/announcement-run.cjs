// The announcement after an update or in a new installation, and its files in src/announcement
// PICTURES=<folder> also saves pictures of it, or of the example, in all languages
const fs = require('node:fs')
const path = require('node:path')
const { chromium, fakeTauri } = require('./harness.cjs')
const { extraInit } = require('./clips.cjs')
const tauri2 = require('./tauri2.cjs')
const URL = process.env.QP_URL
const SRC = path.join(__dirname, '../../packages/pastebar-app-ui/src')
let pass = 0, all = 0
const check = (name, got, want) => { all++; const ok = JSON.stringify(got) === JSON.stringify(want); if (ok) pass++; console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}: ${JSON.stringify(got)}${ok ? '' : `   expected: ${JSON.stringify(want)}`}`) }
const bool = valueBool => ({ valueBool })
const text = valueText => ({ valueText })

const LANGUAGES = [...fs.readFileSync(path.join(SRC, 'locales/languges.ts'), 'utf8').matchAll(/code: '(\w+)'/g)].map(m => m[1])
const FOLDER = path.join(SRC, 'announcement')
const FILES = fs.readdirSync(FOLDER).filter(name => !['README.md', 'index.ts', 'example'].includes(name))
const VERSION = require('../announcement.cjs')
// The welcome tour is done: the announcement comes at once. WELCOME: it is not, so it comes first.
const NEW = { announcementShownIn: text(''), appToursSkippedList: text(''), appToursCompletedList: text('WHATS_NEW_0_8_1_TOUR,HISTORY_PANEL_TOUR') }
const WELCOME = { appToursCompletedList: text('WHATS_NEW_0_8_1_TOUR') }
const UPDATED = { appToursCompletedList: text(''), appToursSkippedList: text('HISTORY_PANEL_TOUR') }

// trusted: the permission on a Mac
async function start({ example = true, label = 'main', settings = {}, trusted = true, focus = true, viewport = { width: 1105, height: 710 }, colorScheme = 'light', locale = 'en-US' } = {}) {
  const browser = await chromium.launch({ channel: 'chrome', headless: true })
  const context = await browser.newContext({ viewport, colorScheme, locale })
  const page = await context.newPage()
  page.on('pageerror', e => console.log('   page error:', String(e).slice(0, 200)))
  await page.addInitScript(fakeTauri, { total: 20, pinned: 0, autoUpdate: true })
  await page.addInitScript(l => { window.__TAURI_METADATA__ = { __windows: [{ label: 'main' }, { label: 'history' }], __currentWindow: { label: l } } }, label)
  await page.addInitScript(extraInit, { multiple: false, settings: { ...NEW, ...settings } })
  await page.addInitScript(({ example, trusted, focus }) => {
    document.hasFocus = () => focus
    if (example) localStorage.setItem('exampleAnnouncement', '1')
    window.__trusted = trusted
    window.__commands.check_osx_accessibility_preferences = () => window.__trusted
    const base = window.__TAURI_IPC__
    window.__TAURI_IPC__ = async m => {
      if (m.cmd === 'app_ready') {
        const cb = `_${m.callback}`, real = window[cb]
        window[cb] = json => real(JSON.stringify({ ...JSON.parse(json), permissionstrusted: trusted }))
      }
      return base(m)
    }
  }, { example, trusted, focus })
  await page.addInitScript(tauri2.shim, tauri2.options())
  await page.route(URL + '/history-index', async r => r.fulfill({ response: await r.fetch({ url: URL + '/history-index.html' }) }))
  await page.goto(URL + (label === 'main' ? '/history' : '/history-index'))
  await page.waitForTimeout(3500)
  const overlay = page.locator('.announcement')
  return {
    browser, page, overlay,
    title: async () => (await overlay.count()) ? overlay.locator('h2').first().innerText() : null,
    tour: async () => (await page.getByText('Skip All Tours').count()) > 0,
    saved: () => page.evaluate(() => window.__saved.announcementShownIn ?? null),
    opened: () => page.evaluate(() => window.__plugin.filter(c => c.cmd === 'plugin:opener|open_url').map(c => c.args?.url ?? c.url)),
    wait: () => page.waitForTimeout(700),
  }
}

function checkFiles(folder, files) {
  const wrong = files.filter(name => {
    if (/^image(-dark)?\.(svg|png|jpg|webp)$/.test(name)) return false
    const [, head, body] = /^\s*---\r?\n([\s\S]*?)\r?\n---\r?\n([\s\S]*)$/.exec(fs.readFileSync(path.join(folder, name), 'utf8')) ?? []
    return !(LANGUAGES.includes(path.parse(name).name) && /^title: *\S/m.test(head) && /^button: *\S/m.test(head) && /^url: *https:\/\/\S+$/m.test(head) && body.trim())
  })
  check('files that are not complete', wrong, [])
}

async function takePictures() {
  const folder = process.env.PICTURES
  fs.mkdirSync(folder, { recursive: true })
  for (const language of LANGUAGES) {
    for (const [name, options] of [['light', {}], ['dark', { colorScheme: 'dark' }], ['small', { viewport: { width: 300, height: 400 } }]]) {
      const t = await start({ example: !FILES.length, settings: { userSelectedLanguage: text(language) }, ...options })
      await t.page.screenshot({ path: path.join(folder, `announcement-${language}-${name}.png`) })
      await t.browser.close()
    }
  }
}

;(async () => {
  checkFiles(FOLDER, FILES)
  checkFiles(path.join(FOLDER, 'example'), fs.readdirSync(path.join(FOLDER, 'example')))
  if (FILES.length) check('languages without a file', LANGUAGES.filter(code => !FILES.includes(`${code}.md`)), [])

  let t = await start({ example: false })
  check('without the example: only a real one is shown', [await t.overlay.count(), await t.tour()], FILES.length ? [1, false] : [0, false])
  if (FILES.length) {
    // The Mac App Store build (VITE_APP_STORE=true) leaves out the paragraph with the link to a download
    const store = process.env.VITE_APP_STORE === 'true'
    const links = await t.overlay.locator('.announcement-text a').evaluateAll(list => list.map(a => a.getAttribute('href')))
    const hasDownload = FILES.some(name => /\]\(\s*https?:\/\/download\./.test(fs.readFileSync(path.join(FOLDER, name), 'utf8')))
    check(`${store ? 'App Store' : 'direct download'}: a link to a download`, links.some(href => /^https?:\/\/download\./.test(href ?? '')), hasDownload && !store)
    check('the other text stays', (await t.overlay.locator('.announcement-text li').count()) > 0, true)
  }
  await t.browser.close()

  // After an update
  t = await start()
  check('shown after an update', [await t.title(), await t.tour()], ['Meet Example App', false])
  check('saved as shown while it is still open', await t.saved(), VERSION)
  const box = await t.overlay.boundingBox()
  check('covers the whole window', [box.x <= 5, box.y <= 5, box.width >= 1095, box.height >= 700], [true, true, true, true])
  await t.page.keyboard.press('Enter'); await t.page.keyboard.press('Space'); await t.wait()
  check('Enter and Space do not answer it', [await t.title(), await t.opened()], ['Meet Example App', []])
  await t.overlay.getByRole('link').click(); await t.wait()
  check('a link in the text opens in the browser, and it stays', [await t.title(), await t.opened()], ['Meet Example App', ['https://www.example.com/about']])
  await t.overlay.getByRole('button', { name: 'Maybe Later' }).click(); await t.wait()
  check('Maybe Later: gone and remembered', [await t.title(), await t.saved(), (await t.opened()).length], [null, VERSION, 1])
  // Help > Learn About TalkBar shows it again, also when it was seen
  const skipTours = t.page.getByText('Skip All Tours')
  if (await skipTours.count()) await skipTours.first().click()
  for (const time of ['once', 'again']) {
    const help = t.page.locator('#navbar-help_tour')
    await help.hover(); await help.click(); await t.page.waitForTimeout(600)
    await t.page.getByRole('menuitem', { name: 'Learn About TalkBar' }).click(); await t.page.waitForTimeout(1500)
    const shown = await t.title()
    await t.overlay.getByRole('button', { name: 'Maybe Later' }).click(); await t.wait()
    check(`Help > Learn About TalkBar shows it ${time}`, [shown, await t.title()], ['Meet Example App', null])
  }
  await t.browser.close()

  t = await start()
  await t.overlay.getByRole('button', { name: 'Try it for free' }).click(); await t.wait()
  check('the button: opens the page, gone, remembered', [await t.opened(), await t.title(), await t.saved()], [['https://www.example.com/?lang=en'], null, VERSION])
  await t.browser.close()

  // After an update: the offer of What's New first, then the announcement
  t = await start({ settings: UPDATED })
  const news = async () => (await t.page.getByText("What's New in PasteBar").count()) > 0
  check('after an update: What\'s New first, the announcement waits', [await news(), await t.title()], [true, null])
  await t.page.getByRole('button', { name: 'Later', exact: true }).first().click(); await t.page.waitForTimeout(1500)
  check('then the announcement', [await news(), await t.title()], [false, 'Meet Example App'])
  await t.browser.close()

  // A new installation after the language: the welcome tour first, then the announcement
  t = await start({ settings: WELCOME })
  check('the welcome tour first, the announcement waits', [await t.tour(), await t.title()], [true, null])
  await t.page.getByRole('button', { name: 'Later', exact: true }).first().click(); await t.page.waitForTimeout(1500)
  check('Later on the welcome tour: then the announcement', [await t.tour(), await t.title()], [false, 'Meet Example App'])
  await t.browser.close()

  // Only one toast is shown: another one (such as the hotkey alert) pushes out the welcome tour, and nothing waits for it
  t = await start({ settings: WELCOME })
  await t.page.evaluate(async () => (await import('/src/components/ui/use-toast.ts')).toast({ title: 'Another message', duration: 1000 }))
  await t.page.waitForTimeout(3000)
  check('the welcome tour pushed out by another message: then the announcement', [await t.tour(), await t.title()], [false, 'Meet Example App'])
  await t.browser.close()

  t = await start({ settings: WELCOME })
  await t.page.getByRole('button', { name: 'Start Tour', exact: true }).first().click(); await t.page.waitForTimeout(1500)
  const touring = await t.page.locator('#boarding-popover-item').count()
  check('not during the welcome tour', [touring > 0, await t.title()], [true, null])
  await t.page.keyboard.press('Escape'); await t.page.waitForTimeout(800)
  const right = await t.title()
  await t.page.waitForTimeout(4500)
  check('the tour ended: not while its message is shown, then the announcement', [right, await t.title()], [null, 'Meet Example App'])
  await t.browser.close()

  t = await start()
  const x = t.overlay.getByRole('button', { name: 'Close' }), at = await x.boundingBox()
  check('the X is large, and at the top right', [at.width >= 40, at.height >= 40, at.y < 30, at.x + at.width > 1080], [true, true, true, true])
  await x.click(); await t.wait()
  check('the X closes it', [await t.title(), await t.saved(), await t.opened()], [null, VERSION, []])
  await t.browser.close()

  // The window is hidden at the start
  t = await start({ focus: false })
  check('not saved while nobody can have seen it', [await t.title(), await t.saved()], ['Meet Example App', null])
  await t.page.evaluate(() => window.dispatchEvent(new Event('focus'))); await t.wait()
  check('saved when the window is opened, and it stays', [await t.title(), await t.saved()], ['Meet Example App', VERSION])
  await t.browser.close()

  t = await start({ settings: { isEscapeHidesWindow: bool(true) } })
  await t.page.keyboard.press('Escape'); await t.wait()
  check('Escape skips it, and does not hide the window', [await t.title(), await t.saved(), await t.page.evaluate(() => window.__calls.some(c => c.startsWith('hide_window')))], [null, VERSION, false])
  await t.browser.close()

  t = await start({ settings: { announcementShownIn: text('0.7.9') } })
  check('the same one again after an update from a version that showed it', await t.title(), 'Meet Example App')
  await t.browser.close()

  // When it is not shown
  for (const [name, options, tour] of [
    ['shown before in this version', { settings: { announcementShownIn: text(VERSION), ...WELCOME } }, true],
    ['in the history window', { label: 'history', settings: { isSplitView: bool(true) } }],
    ['locked', { settings: { isAppLocked: bool(true) } }],
  ]) {
    t = await start(options)
    check(`not shown: ${name}`, [await t.title(), await t.saved(), ...(tour === undefined ? [] : [await t.tour()])], [null, null, ...(tour === undefined ? [] : [tour])])
    await t.browser.close()
  }

  t = await start({ trusted: false })
  check('waits for the permissions on a Mac', [await t.title(), await t.tour()], [null, false])
  await t.page.evaluate(() => { window.__trusted = true }); await t.page.waitForTimeout(4500)
  check('and comes after them', [await t.title(), await t.tour()], ['Meet Example App', false])
  await t.browser.close()

  // A new installation
  t = await start({ settings: { isFirstRun: bool(true), userSelectedLanguage: text(''), ...WELCOME } })
  check('new installation: the language first', [await t.title(), await t.page.getByText('Please select your preferred language').count()], [null, 1])
  await t.page.getByRole('button', { name: 'Deutsch' }).click(); await t.wait()
  await t.page.locator('[role=dialog] button.bg-blue-500').click(); await t.wait()
  // First Quick Clip Paste and Quick Paste with their hotkeys, in that language
  const screen = () => t.page.evaluate(() => document.querySelector('[data-whats-new-intro]')?.getAttribute('data-whats-new-intro') ?? null)
  check('then the screens with a demo, not the announcement', [await screen(), (await t.page.getByText('Clip-Schnelleinfügen').count()) > 0, await t.title()], ['quickClipPaste', true, null])
  await t.page.keyboard.press('Escape'); await t.wait()
  check('then the welcome tour, not the announcement', [await screen(), await t.title(), await t.page.getByRole('button', { name: 'Alle Touren überspringen' }).count()], [null, null, 1])
  await t.page.getByRole('button', { name: 'Alle Touren überspringen' }).click(); await t.page.waitForTimeout(1500)
  check('then the announcement, in that language', [await t.title(), await t.overlay.getByRole('button').allInnerTexts()], ['Das ist Example App', ['', 'Vielleicht später', 'Kostenlos testen']])
  await t.browser.close()

  t = await start({ settings: { userSelectedLanguage: text('fr') } })
  check('a language without a file: English text', [await t.title(), await t.overlay.getByRole('button').allInnerTexts()], ['Meet Example App', ['', 'Peut-être plus tard', 'Try it for free']])
  await t.browser.close()

  t = await start({ viewport: { width: 300, height: 400 } })
  check('smallest window: both buttons are there, nothing is cut at the side', await t.overlay.evaluate(o => {
    const inside = [...o.querySelectorAll('button')].every(b => { const r = b.getBoundingClientRect(); return r.left >= 0 && r.right <= innerWidth && r.bottom <= innerHeight })
    // The parts of the scrollbar of the text are wider on purpose
    return [inside, [...o.querySelectorAll('*')].filter(e => ![...e.classList].some(c => c.startsWith('simplebar'))).every(e => e.scrollWidth <= e.clientWidth + 1 || getComputedStyle(e).display === 'inline')]
  }), [true, true])
  const end = t.overlay.getByText('Read more about it')
  const isInView = () => end.evaluate(e => { const r = e.getBoundingClientRect(), b = e.closest('.announcement-body').getBoundingClientRect(); return r.top >= b.top && r.bottom <= b.bottom + 1 })
  const before = await isInView()
  await t.overlay.locator('.announcement-body').hover(); await t.page.mouse.wheel(0, 2000); await t.wait()
  check('the rest of the text can be scrolled to', [before, await isInView()], [false, true])
  await t.browser.close()

  // What goes wrong
  t = await start({ focus: false })
  await t.page.evaluate(() => { const invoke = window.__TAURI_INTERNALS__.invoke; window.__rejected = 0; window.__TAURI_INTERNALS__.invoke = (cmd, ...rest) => cmd === 'update_setting' ? (window.__rejected++, Promise.reject('read-only')) : invoke(cmd, ...rest) })
  const open = await t.title()
  await t.overlay.getByRole('button', { name: 'Maybe Later' }).click(); await t.wait()
  check('it goes also when that cannot be saved', [open, await t.title(), await t.page.evaluate(() => window.__rejected > 0), await t.saved()], ['Meet Example App', null, true, null])
  await t.browser.close()

  t = await start()
  await t.page.evaluate(() => { const invoke = window.__TAURI_INTERNALS__.invoke; window.__TAURI_INTERNALS__.invoke = (cmd, ...rest) => cmd === 'plugin:opener|open_url' ? Promise.reject('no browser') : invoke(cmd, ...rest) })
  await t.overlay.getByRole('button', { name: 'Try it for free' }).click(); await t.wait()
  check('it stays when the browser cannot be opened', [await t.title(), await t.overlay.getByRole('button', { name: 'Try it for free' }).isEnabled()], ['Meet Example App', true])
  await t.browser.close()

  t = await start()
  await t.page.evaluate(() => { const invoke = window.__TAURI_INTERNALS__.invoke; window.__opens = 0; window.__TAURI_INTERNALS__.invoke = (cmd, ...rest) => cmd === 'plugin:opener|open_url' ? (window.__opens++, new Promise(resolve => setTimeout(resolve, 400))) : invoke(cmd, ...rest) })
  await t.overlay.getByRole('button', { name: 'Try it for free' }).dblclick(); await t.wait(); await t.wait()
  check('a double click opens the page once', [await t.page.evaluate(() => window.__opens), await t.title()], [1, null])
  await t.browser.close()

  if (process.env.PICTURES) await takePictures()
  console.log(`${pass} of ${all} passed`); process.exit(pass === all ? 0 : 1)
})()

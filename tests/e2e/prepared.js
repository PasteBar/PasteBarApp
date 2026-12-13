// Checks the Quick Paste window that is prepared in the background (Windows, Tauri 2):
//   node prepared.js <debug program with an identifier that contains "compare"> <identifier>
const os = require('node:os')
const path = require('node:path')
const { App, sleep, waitFor } = require('./lib/app')
const { Win } = require('./lib/win')

const [exe, identifier] = process.argv.slice(2)
const work = path.join(os.tmpdir(), 'pastebar-e2e-prepared')
const win = new Win()
const app = new App({ exe: path.resolve(exe), version: 'v2', identifier, work, port: 9361, win })
process.on('exit', () => {
  app.kill()
  app.removeFromAutostart()
})

let failed = 0
function equal(name, got, want) {
  const isEqual = JSON.stringify(got) === JSON.stringify(want)
  if (!isEqual) failed++
  console.log(isEqual ? 'ok  ' : 'FAIL', name, isEqual ? '' : `got ${JSON.stringify(got)}, want ${JSON.stringify(want)}`)
}

const toggle = (title = 'Quick Paste test') => app.invoke('open_quickpaste_window', { title })
// Also one without a title, which a prepared window is
const isOpen = async () =>
  (await win.call('windows', { pid: app.pid })).some(
    w => w.visible && w.class === 'Tauri Window' && w.title !== 'PasteBar'
  )
const closed = () => waitFor('closed', async () => !(await isOpen()) && !(await app.findPage('quickpaste')))
const prepared = () => waitFor('the next window is prepared', () => app.findPage('prepared'), 15000)
const rows = async () => {
  const page = await app.page('quickpaste')
  await page.waitForSelector('.history-item')
  await sleep(300)
  return page
}

function noErrors(when) {
  const errors = app.errors.filter(e => !/img-srcset|Content-Security/.test(e))
  equal(`no errors in the pages ${when}`, errors, [])
}

async function main() {
  await app.clean()
  await app.start()
  await app.setting('isHistoryEnabled', false)
  await app.setting('isAnonymousAnalyticsEnabled', false)
  await app.setting('announcementShownIn', require('../announcement.cjs'))
  await app.setting('isFirstRun', false)
  await app.setting('isSkipAutoStartPrompt', true)

  await sleep(6500)
  equal('without a hotkey, nothing is prepared at the start', await app.findPage('prepared'), null)

  await toggle()
  await rows()
  await toggle()
  await closed()
  const before = (await app.windows()).main.foreground
  const hidden = await prepared()
  await sleep(1500)
  equal('prepared after the first use, and hidden', await isOpen(), false)
  equal('it does not take the focus', (await app.windows()).main.foreground, before)
  equal('its page has nothing in it', await hidden.evaluate(() => document.getElementById('root').childElementCount), 0)

  // Everything that can change while it waits
  const [template] = await app.invoke('get_clipboard_history', { limit: 1, offset: 0 })
  const now = Date.now()
  const date = new Date(now).toISOString().slice(0, -1)
  const item = { historyId: 'new-one', value: 'copied while it waited', valuePreview: 'copied while it waited' }
  await app.invoke('insert_clipboard_history', {
    newHistory: {
      ...template,
      ...item,
      valueHash: 'new-one',
      createdAt: now,
      updatedAt: now,
      createdDate: date,
      updatedDate: date,
    },
  })
  await app.setting('userSelectedLanguage', 'de')
  await (await app.page('main')).evaluate(() => {
    localStorage.setItem('theme', 'dark')
    localStorage.setItem('i18nextLng', 'de')
    const store = JSON.parse(localStorage.getItem('ui-store'))
    store.state.fontSize = '130%'
    localStorage.setItem('ui-store', JSON.stringify(store))
  })

  const pages = app.context.pages().length
  const start = Date.now()
  await toggle('Quick Paste second')
  const page = await rows()
  console.log('     opened and shown after', Date.now() - start - 300, 'ms, with the test around it')
  equal('the prepared one is used', [app.context.pages().length, page === hidden], [pages, true])
  equal('its title is set', (await app.windows()).quickpaste.title, 'Quick Paste second')
  equal('it is in front', (await app.windows()).quickpaste.foreground, true)
  equal('the page has the keyboard', await page.evaluate(() => document.hasFocus()), true)
  equal(
    'new item, language, theme and font size',
    await page.evaluate(() => [
      document.querySelector('.history-item').innerText.includes('copied while it waited'),
      /jetzt|vor /i.test(document.body.innerText),
      document.documentElement.classList.contains('dark'),
      document.documentElement.style.fontSize,
    ]),
    [true, true, true, '130%']
  )
  equal('the first item is selected', await page.locator('.history-item[aria-selected=true]').count(), 1)
  await page.keyboard.press('Escape')
  await closed()

  // A size that the user chose
  await prepared()
  await toggle()
  await rows()
  const scale = await (await app.page('main')).evaluate(() => devicePixelRatio)
  const { quickpaste } = await app.settled()
  await win.call('set_bounds', {
    hwnd: quickpaste.hwnd,
    width: quickpaste.outer.width + Math.round(60 * scale),
    height: quickpaste.outer.height + Math.round(80 * scale),
  })
  const chosen = (await app.settled()).quickpaste.outer
  await toggle()
  await closed()
  await prepared()
  await toggle()
  await rows()
  const again = (await app.settled()).quickpaste.outer
  equal('remembers its size', [again.width, again.height], [chosen.width, chosen.height])
  await toggle()
  await closed()

  // Locked: the main window opens, and the prepared one stays empty
  const waiting = await prepared()
  await app.setting('isAppLocked', true)
  await app.invoke('hide_window')
  await toggle()
  await sleep(1000)
  equal('locked: only the main window opens', [await isOpen(), (await app.open()).main], [false, 'open'])
  equal('locked: the prepared page is empty', await waiting.evaluate(() => document.getElementById('root').childElementCount), 0)
  await app.setting('isAppLocked', false)
  await toggle()
  await rows()
  equal('unlocked: it opens', await isOpen(), true)
  await app.setting('isAppLocked', true)
  await closed()
  equal('locking closes an open one', await isOpen(), false)
  await app.setting('isAppLocked', false)

  // As fast as someone can press the keys, and faster
  await prepared()
  for (let i = 0; i < 12; i++) {
    toggle()
    await sleep(i % 3 ? 40 : 130)
  }
  await sleep(3500)
  if (await isOpen()) await toggle()
  await closed()
  equal('only one is left after many quick presses', (await prepared()) !== null, true)
  await toggle()
  await rows()
  equal('and it opens', await isOpen(), true)
  await toggle()
  await closed()

  // A page that does not answer, for example because its process was ended
  const broken = await prepared()
  await broken.evaluate(() => location.replace('about:blank')).catch(() => {})
  await sleep(800)
  await toggle('Quick Paste after a problem')
  const good = await rows()
  equal('replaces one that does not answer', [await isOpen(), good === broken], [true, false])
  await toggle()
  await closed()

  await prepared()
  noErrors('until now')
  equal('quits with a prepared one', await app.quit(), 0)

  await app.start()
  await app.setting('hotKeysShowHideQuickPasteWindow', 'Control+Alt+Shift+F11')
  await app.restart()
  await prepared()
  equal('with a hotkey, it is prepared at the start', await isOpen(), false)
  await app.setting('hotKeysShowHideQuickPasteWindow', '')
  noErrors('after the restart')

  await app.quit()
  await app.clean()
  console.log(failed ? `${failed} failed` : 'all passed')
  process.exit(failed ? 1 : 0)
}

main().catch(e => {
  console.error(e)
  process.exit(1)
})

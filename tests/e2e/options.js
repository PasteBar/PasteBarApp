// Checks the options of 0.8.0 in the real program: the small window, the hidden title bar, Escape, the maximum number
// of history items and the settings file.
//   node options.js <debug program with an identifier that contains "compare"> <identifier>
const fs = require('node:fs')
const os = require('node:os')
const path = require('node:path')
const { App, sleep } = require('./lib/app')
const { Win } = require('./lib/win')

const [exe, identifier] = process.argv.slice(2)
const work = path.join(os.tmpdir(), 'pastebar-e2e-options')
const win = new Win()
const app = new App({ exe: path.resolve(exe), version: 'v2', identifier, work, port: 9363, win })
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

// Each start empties the list
const errors = []
const keepErrors = () => errors.push(...app.errors.filter(e => !/img-srcset|Content-Security/.test(e)))
const restart = async () => {
  keepErrors()
  await app.restart()
}
const size = async () => {
  await app.settled()
  return (await app.page('main')).evaluate(() => [innerWidth, innerHeight])
}
// The smallest size that the user can give the window
const limit = async () => {
  const { main } = await app.windows()
  const scale = await (await app.page('main')).evaluate(() => devicePixelRatio)
  return (await win.call('min_size', { hwnd: main.hwnd })).map(n => Math.round(n / scale))
}
const set = async values => {
  for (const [name, value] of Object.entries(values)) equal(`saved: ${name}`, await app.setting(name, value), 'ok')
}
const count = async () => (await app.invoke('get_clipboard_history', { limit: 1000, offset: 0 })).length

async function main() {
  await app.clean()
  await app.start()
  await set({ isHistoryEnabled: false, isAnonymousAnalyticsEnabled: false, announcementAnsweredIn: require('../announcement.cjs'), isFirstRun: false, isSkipAutoStartPrompt: true })
  await restart()

  console.log('-- the smallest size')
  equal('without the option', await limit(), [720, 620])
  await set({ isHistoryPanelVisibleOnly: true })
  equal('history only, without the option: needs a restart, as before', await limit(), [720, 620])
  await restart()
  equal('after the restart', await limit(), [310, 620])
  await set({ isSmallWindowAllowed: true })
  equal('with the option: at once', await limit(), [300, 400])
  await app.setMainSize(300, 400)
  equal('it can be that small', await size(), [300, 400])
  await restart()
  equal('the same after a restart', [await size(), await limit()], [[300, 400], [300, 400]])
  await set({ isSmallWindowAllowed: false })
  equal('turned off: grows', [await size(), await limit()], [[310, 620], [310, 620]])
  await set({ isSmallWindowAllowed: true })
  await app.setMainSize(300, 400)
  await set({ isHistoryPanelVisibleOnly: false })
  equal('with the boards again: grows', [await size(), await limit()], [[720, 620], [720, 620]])

  console.log('-- the maximum number of history items')
  const [template] = await app.invoke('get_clipboard_history', { limit: 1, offset: 0 })
  const now = Date.now()
  for (let i = 0; i < 130; i++) {
    const time = now - i * 60000
    const date = new Date(time).toISOString().slice(0, -1)
    await app.invoke('insert_clipboard_history', {
      newHistory: { ...template, historyId: `limit-${i}`, value: `item ${i}`, valuePreview: `item ${i}`, valueHash: `limit-${i}`, createdAt: time, updatedAt: time, createdDate: date, updatedDate: date },
    })
  }
  const before = await count()
  equal('more than 100 items', before >= 130, true)
  equal('how many are over 100', await app.invoke('count_history_items_over_limit', { limit: 100 }), before - 100)
  equal('counting deletes nothing', await count(), before)
  await app.invoke('set_history_limit', { limit: 100 })
  equal('100 are left', await count(), 100)
  equal('the newest one is there', (await app.invoke('get_clipboard_history', { limit: 1, offset: 0 }))[0].value, 'item 0')

  console.log('-- the settings file')
  const file = path.join(work, 'settings.json')
  const write = settings => fs.writeFileSync(file, JSON.stringify({ format: 'pastebar-settings', version: 1, appVersion: '0.8.0', settings, page: { theme: 'dark' } }))
  write({ historyLimit: 1 })
  equal('a wrong value is refused', Boolean((await app.invoke('import_settings', { path: file })).rejected), true)
  write({ isTitleBarHidden: true, isEscapeHidesWindow: true, historyLimit: 250, screenLockPassCode: 'x', isAutoClearSettingsEnabled: true })
  equal('it says that history can be deleted', await app.invoke('check_settings_file', { path: file }), true)
  equal('imported', await app.invoke('import_settings', { path: file }), { theme: 'dark' })
  await restart()
  const settings = await app.settings()
  equal('as in the file', [settings.isTitleBarHidden.valueBool, settings.historyLimit.valueInt, settings.screenLockPassCode?.valueText || null], [true, 250, null])

  console.log('-- the title bar and Escape')
  const page = await app.page('main')
  const top = () => page.evaluate(() => document.querySelector('#navbar-panel_tour').getBoundingClientRect().top)
  equal('the title bar is hidden', (await top()) < 0, true)
  // The message for new users is closed first
  await page.evaluate(() => [...document.querySelectorAll('button')].find(b => b.textContent === 'Skip All Tours')?.click())
  await sleep(700)
  if (process.env.PICTURES) await page.screenshot({ path: path.join(process.env.PICTURES, 'no-title-bar.png') })
  await page.keyboard.press('Escape')
  await sleep(600)
  equal('Escape hides the window', await app.open(), { main: 'hidden' })
  await app.invoke('show_window', { label: 'main' })
  equal('and it can be opened again', await app.open(), { main: 'open' })

  // Mouse events in the page only, so the mouse of the person at this computer is not moved
  const isShown = async () => (await top()) >= 0
  const move = async (...ys) => {
    for (const y of ys) {
      await page.mouse.move(300, y)
      await sleep(30)
    }
    await sleep(400)
  }
  let good = 0
  for (let i = 0; i < 12; i++) {
    const seen = []
    for (const ys of [[200, 60, 30, 12], [25], [120], [60, 30], [120]]) {
      await move(...ys)
      seen.push(await isShown())
    }
    if (seen.join() === 'true,true,false,false,false') good++
    else {
      const inUse = await page.evaluate(() =>
        [...document.querySelector('#navbar-panel_tour').parentElement.querySelectorAll('[data-state="open"], [aria-expanded="true"], input:focus')].map(e => e.outerHTML.slice(0, 200))
      )
      console.log('round', i, seen.join(), inUse)
    }
  }
  equal('the title bar comes at the top edge and goes again, 12 times', good, 12)
  await move(200, 60, 30, 12)
  const bar = await page.evaluate(() => {
    const at = x => document.elementFromPoint(x, 20)
    return Array.from({ length: innerWidth }, (_, x) => x).filter(x => at(x)?.hasAttribute('data-tauri-drag-region')).length
  })
  equal('there is a place to drag the window by', bar > 60, true)
  console.log('   ', bar, 'of', await page.evaluate(() => innerWidth), 'points can be dragged')

  keepErrors()
  equal('no errors in the pages', errors, [])
  await app.quit()
  await app.clean()
  win.stop()
  console.log(failed ? `${failed} failed` : 'All passed')
  process.exit(failed ? 1 : 0)
}

main().catch(e => {
  console.log('ERROR', e)
  process.exit(1)
})

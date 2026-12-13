const { chromium, fakeTauri } = require('./harness.cjs')
const tauri2 = require('./tauri2.cjs')
const { extraInit } = require('./clips.cjs')
const URL = process.env.QP_URL
let pass = 0, all = 0
const check = (name, got, want) => { all++; const ok = JSON.stringify(got) === JSON.stringify(want); if (ok) pass++; console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}: ${JSON.stringify(got)}${ok ? '' : '   expected ' + JSON.stringify(want)}`) }
// Adds the window commands, and the settings under test, to the fake backend
function splitBackend({ settings, label, storedSplit }) {
  if (storedSplit !== undefined && !localStorage.getItem('ui-store')) localStorage.setItem('ui-store', JSON.stringify({ state: { isSplitPanelView: storedSplit }, version: 0 }))
  window.__cmds = []
  const base = window.__TAURI_IPC__
  window.__TAURI_IPC__ = async m => {
    const reply = v => window[`_${m.callback}`]?.(v)
    if (m.cmd === 'app_ready') {
      const cb = `_${m.callback}`, real = window[cb]
      window[cb] = json => { const d = JSON.parse(json); for (const k in settings) d.settings[k] = { valueBool: settings[k] }; real(JSON.stringify(d)) }
      return base(m)
    }
    if (['split_windows', 'join_windows', 'hide_window', 'toggle_windows', 'show_window'].includes(m.cmd)) {
      window.__cmds.push(m.cmd)
      if (m.cmd === 'split_windows') window.__emit('split-view-changed', true, 'main')
      if (m.cmd === 'join_windows') window.__emit('split-view-changed', false, 'main')
      return reply(null)
    }
    if (m.cmd === 'quit_app') { window.__cmds.push(m.cmd); return reply(null) }
    if (m.cmd === 'update_setting' && m.setting.name === 'isAppLocked') window.__locks = [...(window.__locks || []), m.setting.valueBool]
    if (m.cmd === 'tauri' && m.message?.cmd === 'emit' && m.message.payload) { const p = m.message.payload; if (p.signal === 'isAppLocked') window.__lockEvents = [...(window.__lockEvents || []), p.value] }
    if (m.cmd === 'tauri' && m.message?.data?.cmd?.type === 'close') window.__cmds.push('CLOSE')
    return base(m)
  }
}
async function start({ label = 'main', settings = {}, storedSplit, options = {} }) {
  const browser = await chromium.launch({ channel: 'chrome', headless: true })
  const page = await browser.newPage({ viewport: { width: label === 'main' ? 1300 : 450, height: 850 } })
  page.on('pageerror', e => console.log('   page error:', String(e).slice(0, 160)))
  await page.addInitScript(fakeTauri, { total: 20, pinned: 0, autoUpdate: true })
  await page.addInitScript(l => { window.__TAURI_METADATA__ = { __windows: [{ label: 'main' }, { label: 'history' }], __currentWindow: { label: l } } }, label)
  await page.addInitScript(extraInit, { multiple: false, settings: options })
  await page.addInitScript(splitBackend, { settings, label, storedSplit })
  await page.addInitScript(tauri2.shim, tauri2.options())
  // Tauri serves the page without the extension
  await page.route(URL + '/history-index', async r => r.fulfill({ response: await r.fetch({ url: URL + '/history-index.html' }) }))
  await page.goto(URL + (label === 'main' ? '/history' : '/history-index'))
  await page.waitForTimeout(3800)
  const skip = page.getByText('Skip All Tours'); if (await skip.count()) await skip.first().click().catch(() => {})
  await page.waitForTimeout(400)
  return { browser, page }
}
const view = page => page.evaluate(() => { const t = document.body.innerText; return (/item 2 text/.test(t) ? 'history ' : '') + (/clip11/.test(t) ? 'boards' : '') })
const cmds = page => page.evaluate(() => window.__cmds.splice(0).filter((c, i, l) => c !== l[i - 1]))
const toggle = page => page.locator('#navbar-toggle-history-split')
;(async () => {
  let { browser, page } = await start({ settings: { isSplitView: false } })
  check('joined: main window shows', await view(page), 'history boards')
  await toggle(page).click(); await page.waitForTimeout(700)
  check('split button calls', await cmds(page), ['split_windows']); check('split: main window shows', await view(page), 'boards')
  check('button text while split', await toggle(page).getAttribute('title'), 'Join Windows')
  await page.evaluate(() => window.__emit('window-events', 'history-window-closed')); await page.waitForTimeout(400)
  check('history window closed: still split', await view(page), 'boards')
  await page.keyboard.press('Control+n'); await page.waitForTimeout(700)
  check('Ctrl+N joins', [await cmds(page), await view(page)], [['join_windows'], 'history boards'])
  await page.evaluate(() => window.__emit('split-view-changed', true)); await page.waitForTimeout(500)
  check('split from the tray or another window', await view(page), 'boards')
  await browser.close()

  ;({ browser, page } = await start({ settings: { isSplitView: true }, storedSplit: false }))
  check('start: saved as split', [await view(page), await cmds(page)], ['boards', []]); await browser.close()
  ;({ browser, page } = await start({ settings: { isSplitView: false }, storedSplit: true }))
  check('start: saved as joined, old value is ignored', [await view(page), await cmds(page)], ['history boards', []]); await browser.close()
  ;({ browser, page } = await start({ storedSplit: true }))
  check('first start after the update, was split', [await cmds(page), await view(page)], [['split_windows'], 'boards']); await browser.close()
  ;({ browser, page } = await start({ storedSplit: true, settings: { isHistoryPanelVisibleOnly: true } }))
  check('first start, was split but shows one panel', [await cmds(page), await view(page)], [[], 'history ']); await browser.close()

  ;({ browser, page } = await start({ label: 'history', settings: { isSplitView: true } }))
  check('history window shows', await view(page), 'history ')
  const cursor = () => page.evaluate(() => document.activeElement?.placeholder ?? null)
  check('it opens without the cursor in the search', await cursor(), null)
  await page.evaluate(() => window.__emit('find-in-history', undefined, 'main')); await page.waitForTimeout(300)
  check('Ctrl+F in the main window: the cursor is in its search', await cursor(), 'Find in history...')
  await page.mouse.click(200, 700); await page.waitForTimeout(200); await page.keyboard.press('Control+f'); await page.waitForTimeout(300)
  check('Ctrl+F in it', await cursor(), 'Find in history...')
  await page.evaluate(() => localStorage.setItem('find-in-history-asked-at', String(Date.now()))); await page.goto(URL + '/history-index'); await page.waitForTimeout(3500)
  await page.evaluate(() => { document.activeElement.blur(); history.pushState({}, '', '/menu'); dispatchEvent(new PopStateEvent('popstate', { state: {} })) }); await page.waitForTimeout(1000)
  const other = await page.evaluate(() => location.pathname)
  await page.evaluate(() => { localStorage.setItem('find-in-history-asked-at', String(Date.now())); window.__emit('find-in-history', undefined, 'main') }); await page.waitForTimeout(1500)
  check('it shows the Paste Menu, and Ctrl+F in the main window: back to the history', [other, await cursor(), await view(page), await page.evaluate(() => location.pathname)], ['/menu', 'Find in history...', 'history ', '/history-index'])
  await page.evaluate(() => localStorage.setItem('find-in-history-asked-at', String(Date.now()))); await page.goto(URL + '/history-index'); await page.waitForTimeout(3500)
  check('created by Ctrl+F in the main window: the cursor is in its search', [await cursor(), await page.evaluate(() => localStorage.getItem('find-in-history-asked-at'))], ['Find in history...', null])
  await cmds(page); await page.locator('#navbar-close-window_tour').click(); await page.waitForTimeout(200)
  check('its close button hides it', await cmds(page), ['hide_window'])
  await page.keyboard.press('Control+w'); await page.waitForTimeout(200)
  check('Ctrl+W hides it', await cmds(page), ['hide_window'])
  await page.getByRole('menuitem').first().click(); await page.waitForTimeout(400)
  await page.getByRole('menuitem', { name: /Join Windows/ }).click(); await page.waitForTimeout(400)
  check('its menu joins', await cmds(page), ['join_windows'])
  await browser.close()
  ;({ browser, page } = await start({ label: 'history', settings: { isSplitView: true, isAppLocked: true } }))
  check('history window opened while locked: never says unlocked', await page.evaluate(() => [(window.__lockEvents || []).includes(false), (window.__locks || []).includes(false)]), [false, false])
  await browser.close()
  // The tour of the new features leaves them separate, and leaves out what is in the other window
  ;({ browser, page } = await start({ settings: { isSplitView: true }, options: { appToursSkippedList: { valueText: 'HISTORY_PANEL_TOUR' } } }))
  // A first screen, with a demo: intro:<its name>
  const step = () => page.evaluate(() => { const intro = document.querySelector('[data-whats-new-intro]')?.getAttribute('data-whats-new-intro'); return intro ? `intro:${intro}` : document.querySelector('.boarding-popover-title')?.innerText ?? null })
  await cmds(page); await page.getByRole('button', { name: 'Start Tour' }).click(); await page.waitForTimeout(2200)
  const steps = [await step()]
  for (let i = 0; i < 6; i++) { await page.keyboard.press('ArrowRight'); await page.waitForTimeout(1800); steps.push(await step()) }
  await page.keyboard.press('Escape'); await page.waitForTimeout(900)
  // The steps of the history are left out: after the new ones of 0.8.1 (Hide PasteBar only on Windows), Separate Windows
  check("What's new with separate windows", [steps, await step(), await view(page), await cmds(page)], [['intro:quickClipPaste', 'intro:quickPaste', 'Clips Show', 'Secret Apps List', 'Paste Into the App Before PasteBar', 'Hide PasteBar While Quick Paste Is Open', 'Separate Windows'], null, 'boards', []])
  await browser.close()
  ;({ browser, page } = await start({ label: 'history', settings: { isSplitView: true }, options: { appToursSkippedList: { valueText: 'HISTORY_PANEL_TOUR' } } }))
  check('it is not offered in the history window', await page.getByText("What's New in PasteBar").count(), 0)
  await browser.close()
  ;({ browser, page } = await start({ settings: { isSplitView: false } }))
  await cmds(page); await page.keyboard.press('Control+q'); await page.waitForTimeout(300)
  check('Ctrl+Q quits the app', await cmds(page), ['quit_app']); await browser.close()
  console.log(`${pass} of ${all} passed`); process.exit(pass === all ? 0 : 1)
})().catch(e => { console.log('ERROR', String(e).slice(0, 500), `${pass} of ${all}`); process.exit(1) })

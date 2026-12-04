// What is different in Tauri 2: events between windows, hotkeys, updates, dropped files, permissions
const { chromium, fakeTauri } = require('./harness.cjs')
const { extraInit } = require('./clips.cjs')
const tauri2 = require('./tauri2.cjs')
const URL = process.env.QP_URL
let pass = 0, all = 0
const check = (name, got, want) => { all++; const ok = JSON.stringify(got) === JSON.stringify(want); if (ok) pass++; console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}: ${JSON.stringify(got)}${ok ? '' : '   expected ' + JSON.stringify(want)}`) }

function settingsInit(settings) {
  const base = window.__TAURI_IPC__
  window.__cmds = []
  window.__TAURI_IPC__ = async m => {
    if (!['tauri'].includes(m.cmd)) window.__cmds.push({ cmd: m.cmd, args: m })
    if (m.cmd === 'list_backups') return window[`_${m.callback}`]({ backups: [], total_size: 0, total_size_formatted: '0 B' })
    if (m.cmd === 'app_ready') {
      const cb = `_${m.callback}`, real = window[cb]
      window[cb] = json => { const d = JSON.parse(json); Object.assign(d.settings, settings); d.constants.app_detect_languages_supported = ['sql']; real(JSON.stringify(d)) }
    }
    return base(m)
  }
}
async function start({ label = 'main', settings = {}, answers = {} } = {}) {
  const browser = await chromium.launch({ channel: 'chrome', headless: true, args: ['--lang=en-US'] })
  const context = await browser.newContext({ viewport: { width: 1300, height: 850 }, timezoneId: 'America/New_York' })
  const page = await context.newPage()
  const errors = []
  page.on('pageerror', e => errors.push(`${page.url().replace(URL, '')} ${e.stack.replace(/\s+/g, ' ').slice(0, 300)}`))
  page.on('console', m => { if (/unhandled|not allowed|ACL/i.test(m.text())) errors.push(m.text().slice(0, 200)) })
  await page.addInitScript(fakeTauri, { total: 20, pinned: 0, autoUpdate: true })
  await page.addInitScript(l => { window.__TAURI_METADATA__ = { __windows: [{ label: 'main' }, { label: 'history' }], __currentWindow: { label: l } } }, label)
  await page.addInitScript(extraInit, { multiple: true })
  await page.addInitScript(settingsInit, settings)
  await page.addInitScript(tauri2.shim, tauri2.options())
  await page.addInitScript(a => Object.assign(window.__answers, a), answers)
  await page.route(URL + '/history-index', async r => r.fulfill({ response: await r.fetch({ url: URL + '/history-index.html' }) }))
  await page.goto(URL + (label === 'main' ? '/history' : '/history-index'))
  await page.waitForTimeout(3800)
  const skip = page.getByText('Skip All Tours'); if (await skip.count()) await skip.first().click().catch(() => {})
  await page.waitForTimeout(400)
  return { browser, page, errors }
}
const plugin = (page, cmd) => page.evaluate(c => window.__plugin.filter(p => p.cmd === c).map(p => p.args), cmd)
const cmds = (page, name) => page.evaluate(n => window.__cmds.filter(c => c.cmd === n).length, name)
const go = async (page, url) => { await page.evaluate(u => { history.pushState({}, '', u); dispatchEvent(new PopStateEvent('popstate', { state: {} })) }, url); await page.waitForTimeout(1200) }
const t = v => ({ valueText: v })

;(async () => {
  // Hotkeys
  let { browser, page, errors } = await start({ settings: { hotKeysShowHideMainAppWindow: t('Ctrl+Alt+K'), hotKeysShowHideQuickPasteWindow: t('Ctrl+Alt+J') } })
  check('hotkeys: not registered by the page', (await plugin(page, 'plugin:global-shortcut|register')).length, 0)

  // Events between windows
  const isSwitchOn = async () => (await page.getByRole('switch', { name: 'Keep multiple clips open' }).getAttribute('aria-checked'))
  await go(page, '/app-settings/preferences')
  await page.evaluate(() => window.__emit('settings-store-sync', { setting: 'isMultipleClipsOpenEnabled', value: false }, 'main')); await page.waitForTimeout(200)
  check('events: the own event is ignored', await isSwitchOn(), 'true')
  await page.evaluate(() => window.__emit('settings-store-sync', { setting: 'isMultipleClipsOpenEnabled', value: false }, 'history')); await page.waitForTimeout(200)
  check('events: the event of the other window is used', await isSwitchOn(), 'false')
  const sent = (await plugin(page, 'plugin:event|emit')).filter(e => e.event === 'signal-store-sync')
  check('events: say which window sent them', [...new Set(sent.map(e => e.payload.windowLabel))], ['main'])

  // Every page, without a missing permission
  for (const url of ['/app-settings/collections', '/app-settings/history', '/app-settings/preferences', '/app-settings/backup-restore', '/app-settings/security', '/menu', '/history']) await go(page, url)
  check('main window: nothing denied', [await page.evaluate(() => window.__denied), errors], [[], []])
  await browser.close()

  // History window
  ;({ browser, page, errors } = await start({ label: 'history', settings: { hotKeysShowHideMainAppWindow: t('Ctrl+Alt+K') } }))
  check('history window: registers no hotkeys', (await plugin(page, 'plugin:global-shortcut|register')).length, 0)
  for (const url of ['/menu', '/app-settings/preferences', '/history-index']) await go(page, url)
  check('history window: nothing denied', [await page.evaluate(() => window.__denied), errors], [[], []])
  await browser.close()

  // Updates. Just after midnight in UTC it is still the day before in New York.
  const found = { rid: 7, currentVersion: '0.7.0', version: '9.9.9', date: '2026-12-10T01:00:00Z', body: 'New things', rawJson: {} }
  ;({ browser, page, errors } = await start({ answers: { 'plugin:updater|check': found } }))
  await page.evaluate(async () => { const { settingsStore } = await import('/src/store/settingsStore.ts'); await settingsStore.getState().checkForUpdate(true) })
  await page.waitForTimeout(500)
  const signals = () => page.evaluate(async () => { const s = await import('/src/store/signalStore.ts'); return { version: s.availableVersionNumber.value, date: s.availableVersionDateISO.value, available: s.showUpdateAvailable.value, installing: s.showUpdateInstalling.value, restart: s.showRestartAfterUpdate.value, error: s.showUpdateError.value, denied: s.showUpdateErrorPermissionDenied.value } })
  check('update: found', await signals(), { version: '9.9.9', date: '2026-12-10', available: true, installing: false, restart: false, error: false, denied: false })
  check('update: resource is freed', (await plugin(page, 'plugin:resources|close')).some(r => r.rid === 7), true)
  await page.evaluate(async () => { const { settingsStore } = await import('/src/store/settingsStore.ts'); await settingsStore.getState().installUpdate() })
  await page.waitForTimeout(1000)
  check('update: installed and restarted', [(await plugin(page, 'plugin:updater|download_and_install')).map(a => a.rid), (await plugin(page, 'plugin:process|restart')).length, (await signals()).restart], [[7], 1, true])
  await page.evaluate(async () => { window.__answers['plugin:updater|check'] = null; const { settingsStore } = await import('/src/store/settingsStore.ts'); await settingsStore.getState().installUpdate() })
  check('update: gone before it is installed shows an error', (await signals()).error, true)
  check('update: nothing denied', [await page.evaluate(() => window.__denied), errors], [[], []])

  // Dialogs, links, error report and windows for dropped files
  const r = await page.evaluate(async () => {
    const dialog = await import('/node_modules/.vite/deps/@tauri-apps_plugin-dialog.js').catch(() => null)
    const c = await import('/src/lib/commands.ts')
    await c.sendErrorReport({ errorMessage: 'x' })
    return { dialog: Boolean(dialog), report: window.__cmds.filter(x => x.cmd === 'send_error_report').map(x => x.args.report) }
  })
  check('error report', r.report, [{ errorMessage: 'x' }])
  await browser.close()
  console.log(`${pass} of ${all} passed`); process.exit(pass === all ? 0 : 1)
})().catch(e => { console.log('ERROR', String(e).slice(0, 700), `${pass} of ${all}`); process.exit(1) })

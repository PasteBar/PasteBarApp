// Portable mode on Windows: the badges, the card with its folder, no autostart by itself, and updates without the installer
const { chromium, fakeTauri } = require('./harness.cjs')
const { extraInit } = require('./clips.cjs')
const tauri2 = require('./tauri2.cjs')
const URL = process.env.QP_URL
const FOLDER = 'E:\\Apps\\PasteBar\\pastebar-data'
let pass = 0, all = 0
const check = (name, got, want) => { all++; const ok = JSON.stringify(got) === JSON.stringify(want); if (ok) pass++; console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}: ${JSON.stringify(got)}${ok ? '' : '   expected ' + JSON.stringify(want)}`) }

function portableInit({ isPortable, folder }) {
  const base = window.__TAURI_IPC__
  window.__autostart = []
  window.__TAURI_IPC__ = async m => {
    if (m.cmd === 'cmd_get_custom_db_path') return window[`_${m.callback}`](null)
    if (m.cmd === 'is_autostart_enabled') return window[`_${m.callback}`](false)
    if (m.cmd === 'autostart') { window.__autostart.push(m.enabled); return window[`_${m.callback}`](m.enabled) }
    if (m.cmd === 'app_ready') {
      const cb = `_${m.callback}`, real = window[cb]
      window[cb] = json => {
        const d = JSON.parse(json)
        d.constants = { ...d.constants, app_detect_languages_supported: ['sql'], app_data_dir: folder, app_dev_data_dir: folder, is_portable: isPortable }
        d.settings.isSkipAutoStartPrompt = { valueBool: false }
        real(JSON.stringify(d))
      }
    }
    return base(m)
  }
}

async function run(isPortable) {
  const browser = await chromium.launch({ channel: 'chrome', headless: true, args: ['--lang=en-US'] })
  const page = await (await browser.newContext({ viewport: { width: 1300, height: 850 } })).newPage()
  const errors = []
  page.on('pageerror', e => errors.push(String(e).slice(0, 200)))
  await page.addInitScript(fakeTauri, { total: 20, pinned: 0, autoUpdate: true })
  await page.addInitScript(() => { window.__TAURI_METADATA__ = { __windows: [{ label: 'main' }], __currentWindow: { label: 'main' } } })
  await page.addInitScript(extraInit, { multiple: true })
  await page.addInitScript(portableInit, { isPortable, folder: FOLDER })
  await page.addInitScript(tauri2.shim, tauri2.options())
  await page.addInitScript(() => Object.assign(window.__answers, { 'plugin:updater|check': { rid: 7, currentVersion: '0.8.2', version: '9.9.9', body: '', rawJson: {} } }))
  await page.goto(URL + '/history')
  await page.waitForTimeout(3800)
  const skip = page.getByText('Skip All Tours'); if (await skip.count()) await skip.first().click().catch(() => {})
  const mode = isPortable ? 'portable' : 'installed'

  // React runs effects twice in development
  check(`${mode}: autostart is turned on by itself`, await page.evaluate(() => [...new Set(window.__autostart)]), isPortable ? [] : [true])

  const badges = scope => scope.getByText('portable', { exact: true }).count()
  await page.getByRole('menuitem', { name: 'PasteBar', exact: true }).click(); await page.waitForTimeout(400)
  const about = page.getByRole('menuitem', { name: /^About PasteBar/ })
  const picture = async (name, clip) => process.env.PICTURES && page.screenshot({ path: `${process.env.PICTURES}/${mode}-${name}.png`, clip })
  await picture('menu', { x: 0, y: 0, width: 520, height: 330 })
  const inMenu = await badges(about)
  await about.click(); await page.waitForTimeout(600)
  const lines = (await page.getByText(/^Version: /).locator('xpath=..').innerText()).split('\n').map(line => line.trim()).filter(Boolean).slice(0, isPortable ? 3 : 2)
  await picture('about')
  check(`${mode}: the badge in the menu and in About`, [inMenu, lines.map(line => line.replace(/[\d.]+$/, ''))], isPortable ? [1, ['PasteBar', 'portable', 'Version: ']] : [0, ['PasteBar', 'Version: ']])
  await page.keyboard.press('Escape'); await page.waitForTimeout(400)
  if (process.env.PICTURES && isPortable) {
    await page.evaluate(async () => { document.documentElement.classList.add('dark'); await (await import('/src/locales/index.ts')).default.changeLanguage('ru') }).catch(e => console.log(String(e).slice(0, 200)))
    await page.waitForTimeout(800)
    await page.getByRole('menuitem', { name: 'PasteBar', exact: true }).click(); await page.waitForTimeout(400)
    await picture('menu-ru-dark', { x: 0, y: 0, width: 520, height: 330 })
    await page.getByRole('menuitem', { name: /^О PasteBar/ }).click({ timeout: 2000 }).catch(() => {}); await page.waitForTimeout(600)
    await picture('about-ru-dark', { x: 400, y: 170, width: 500, height: 450 })
    await page.keyboard.press('Escape')
    await page.evaluate(async () => { document.documentElement.classList.remove('dark'); await (await import('/src/locales/index.ts')).default.changeLanguage('en') }).catch(() => {})
    await page.waitForTimeout(800)
  }

  await page.evaluate(() => { history.pushState({}, '', '/app-settings/preferences'); dispatchEvent(new PopStateEvent('popstate', { state: {} })) })
  await page.waitForTimeout(1200)
  const card = page.locator('[data-setting="Custom Application Data Location"]')
  const text = await card.innerText()
  check(`${mode}: the card says so, shows the folder, its switches and buttons`, [/Portable mode is on/.test(text), text.includes(FOLDER), await card.getByRole('switch').count(), await card.getByRole('button').count()], isPortable ? [true, true, 0, 0] : [false, false, 1, 0])
  if (process.env.PICTURES) { await card.scrollIntoViewIfNeeded(); await card.screenshot({ path: `${process.env.PICTURES}/${mode}.png` }) }

  await page.evaluate(async () => { const { settingsStore } = await import('/src/store/settingsStore.ts'); await settingsStore.getState().checkForUpdate(true) })
  await page.waitForTimeout(400)
  await page.locator('#updater-trigger').click(); await page.waitForTimeout(400)
  const item = page.getByRole('menuitem', { name: /^(Install|Download) Update/ })
  check(`${mode}: the text of the update`, (await item.innerText()).split('\n')[0].trim(), isPortable ? 'Download Update' : 'Install Update')
  await item.click(); await page.waitForTimeout(1600)
  const calls = await page.evaluate(() => window.__plugin.filter(c => /download_and_install|open_url/.test(c.cmd)).map(c => [c.cmd.split('|')[1], c.args?.url ?? null]))
  check(`${mode}: the update`, calls, isPortable ? [['open_url', 'https://github.com/PasteBar/PasteBarApp/releases/latest']] : [['download_and_install', null]])
  check(`${mode}: nothing denied, no errors`, [await page.evaluate(() => window.__denied), errors], [[], []])
  await browser.close()
}

;(async () => {
  await run(true)
  await run(false)
  console.log(`${pass} of ${all} passed`)
  process.exit(pass === all ? 0 : 1)
})().catch(e => { console.log('ERROR', String(e).slice(0, 900)); process.exit(1) })

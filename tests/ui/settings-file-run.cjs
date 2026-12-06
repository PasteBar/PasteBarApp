// Exporting and importing the settings: what the page sends, asks and applies
const { start } = require('./clips.cjs')
let pass = 0, all = 0
const check = (name, got, want) => { all++; const ok = JSON.stringify(got) === JSON.stringify(want); if (ok) pass++; console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}: ${JSON.stringify(got)}${ok ? '' : `   expected: ${JSON.stringify(want)}`}`) }

;(async () => {
  const { browser, page } = await start(false)
  await page.evaluate(() => {
    window.__log = []
    Object.assign(window.__commands, {
      list_backups: () => ({ backups: [], total_size: 0, total_size_formatted: '0 B' }),
      export_settings: ({ page }) => { window.__log.push(['export', page]); return window.__isSaved },
      check_settings_file: ({ path }) => { window.__log.push(['check', path]); return window.__deletes },
      import_settings: ({ path }) => { window.__log.push(['import', path]); return window.__page },
    })
    history.pushState({}, '', '/app-settings/backup-restore'); dispatchEvent(new PopStateEvent('popstate', { state: {} }))
  })
  await page.waitForTimeout(1200)
  const button = name => page.getByRole('button', { name, exact: true })
  const set = values => page.evaluate(v => { Object.assign(window, v.page); Object.assign(window.__answers, v.answers); window.__plugin.length = 0 }, values)
  const log = () => page.evaluate(() => window.__log.splice(0))
  const plugins = () => page.evaluate(() => window.__plugin.filter(c => /dialog|process/.test(c.cmd)).map(c => c.cmd === 'plugin:dialog|message' ? `asks, deletes: ${/deleted automatically/.test(c.args.message)}` : c.cmd.split('|')[1]))
  const stored = () => page.evaluate(() => { const ui = JSON.parse(localStorage['ui-store']).state; return [localStorage.theme ?? null, JSON.parse(localStorage['theme-store']).state.mode, ui.fontSize, ui.isSwapPanels, ui.isShowPinned] })
  const file = 'C:\\test\\settings.json'

  await set({ page: { __isSaved: true }, answers: {} })
  await button('Export Settings').click(); await page.waitForTimeout(400)
  check('export: sends what only the page knows', await log(), [['export', { theme: 'system', fontSize: '100%', isSwapPanels: false, isShowPinned: true, isShowHistoryPinned: true }]])
  check('export: says that it is saved', await page.getByText('Settings exported', { exact: true }).count() > 0, true)

  const before = await stored()
  await set({ page: { __deletes: false }, answers: { 'plugin:dialog|open': null } })
  await button('Import Settings').click(); await page.waitForTimeout(400)
  check('import: no file chosen, nothing happens', [await log(), await plugins()], [[], ['open']])

  await set({ page: { __deletes: true }, answers: { 'plugin:dialog|open': file, 'plugin:dialog|message': 'Cancel' } })
  await button('Import Settings').click(); await page.waitForTimeout(400)
  check('import: the answer is no, nothing is imported', [await log(), await plugins(), await stored()], [[['check', file]], ['open', 'asks, deletes: true'], before])

  await set({ page: { __deletes: false, __page: { theme: 'pink', fontSize: 'calc(1px)', isSwapPanels: 'yes' } }, answers: { 'plugin:dialog|message': 'Ok' } })
  await button('Import Settings').click(); await page.waitForTimeout(400)
  check('import: wrong values of the page are ignored', [await log(), await plugins(), await stored()], [[['check', file], ['import', file]], ['open', 'asks, deletes: false', 'restart'], before])

  await set({ page: { __page: { theme: 'dark', fontSize: '110%', isSwapPanels: true, isShowPinned: false, isShowHistoryPinned: true } }, answers: {} })
  await button('Import Settings').click(); await page.waitForTimeout(400)
  check('import: the values of the page are applied, then it restarts', [await plugins(), await stored()], [['open', 'asks, deletes: false', 'restart'], ['dark', 'dark', '110%', true, false]])
  if (process.env.PICTURES) await page.screenshot({ path: `${process.env.PICTURES}/settings-file.png` })

  await browser.close()

  // A backup in the list shows its age (react-time-ago, whose defaults React 19 no longer applies by itself)
  const second = await start(false)
  const pageErrors = []
  second.page.on('pageerror', e => pageErrors.push(String(e).slice(0, 200)))
  await second.page.evaluate(() => {
    const at = new Date(Date.now() - 3 * 3600 * 1000)
    const two = n => String(n).padStart(2, '0')
    const filename = `pastebar-data-backup-${at.getFullYear()}-${two(at.getMonth() + 1)}-${two(at.getDate())}-${two(at.getHours())}-${two(at.getMinutes())}.zip`
    window.__commands.list_backups = () => ({ backups: [{ filename, full_path: `C:\\test\\${filename}`, created_date: 'then', size: 2048, size_formatted: '2 KB' }], total_size: 2048, total_size_formatted: '2 KB' })
    history.pushState({}, '', '/app-settings/backup-restore'); dispatchEvent(new PopStateEvent('popstate', { state: {} }))
  })
  await second.page.waitForTimeout(1500)
  const age = second.page.locator('time').first()
  check('backup list: shows the age of a backup, with its date as a tooltip', [pageErrors, await second.page.getByText('Application Error').count(), (await age.count()) ? await age.innerText() : null, /\d{4}/.test((await age.getAttribute('title').catch(() => null)) ?? '')], [[], 0, '3 hours ago', true])
  await second.browser.close()
  console.log(`${pass} of ${all} passed`)
  process.exit(pass === all ? 0 : 1)
})().catch(e => { console.log('ERROR', String(e).slice(0, 900)); process.exit(1) })

// The error page and its report. It is only in production builds (in development, Vite shows the error), so this check
// needs one: in packages/pastebar-app-ui `npx vite build` and `npx vite preview --port 4472`, then here
// QP_URL=http://localhost:4472 node error-page-run.cjs
// An error is made with a wrong answer of the backend for the list of backups.
const { start } = require('./clips.cjs')
let pass = 0, all = 0
const check = (name, got, want) => { all++; const ok = JSON.stringify(got) === JSON.stringify(want); if (ok) pass++; console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}: ${JSON.stringify(got)}${ok ? '' : `   expected: ${JSON.stringify(want)}`}`) }

;(async () => {
  const { browser, page } = await start(false)
  await page.evaluate(() => {
    Object.assign(window.__commands, {
      list_backups: () => ({ backups: null, total_size: 0, total_size_formatted: '0 B' }),
      send_error_report: ({ report }) => { window.__report = report; return null },
    })
    history.pushState({}, '', '/app-settings/backup-restore'); dispatchEvent(new PopStateEvent('popstate', { state: {} }))
  })
  await page.waitForTimeout(1500)
  const title = page.getByText('PasteBar Application Error', { exact: true })
  if (!(await title.count())) {
    console.log('FAIL  no error page: is QP_URL a production build?')
    process.exit(1)
  }
  // Nothing behind it shows through: the window of the app is transparent
  const background = await page.evaluate(() => getComputedStyle(document.querySelector('.w-screen.h-screen')).backgroundColor)
  check('error page: its background is not transparent', /^rgba\(.*,\s*0?\.\d+\)$|^transparent$/.test(background) ? background : 'opaque', 'opaque')

  await page.getByRole('button', { name: 'Report and Try Again' }).click()
  await page.waitForTimeout(500)
  const report = await page.evaluate(() => window.__report ?? null)
  const details = report?.componentStack ?? ''
  if (process.env.DEBUG) console.log(details)
  if (process.env.SAVE_REPORT) require('fs').writeFileSync(process.env.SAVE_REPORT, details)
  check('report: the message and the fields as before', report && [report.errorMessage, report.name, report.isError, report.appVersion, Object.keys(report).sort()], [
    "Cannot read properties of null (reading 'length')", '', true, require('../../package.json').version,
    ['appLanguage', 'appOs', 'appVersion', 'componentStack', 'deviceId', 'errorMessage', 'isError', 'name'],
  ])
  check('report: the stack of the error, then the components that were rendered', [/^TypeError: Cannot read properties of null/.test(details), /\n\nComponents:\n\s+at \S+ \(\S+assets\/\S+\.js:\d+:\d+\)/.test(details)], [true, true])
  check('report: window, page, build and system', [
    /\nWindow: \S+, page: \/app-settings\/backup-restore\n/.test(details),
    /\nBuild: \d+\.\d+\.\d+, commit ([0-9a-f]{12}\+?|unknown), React 19\.\d+\.\d+\n/.test(details),
    /\nSystem: Mozilla\//.test(details),
  ], [true, true, true])
  await page.waitForTimeout(2200)
  check('report: says thank you, then tries again', await title.count(), 1)
  await browser.close()
  console.log(`${pass} of ${all} passed`)
  process.exit(pass === all ? 0 : 1)
})().catch(e => { console.log('ERROR', String(e).slice(0, 900)); process.exit(1) })

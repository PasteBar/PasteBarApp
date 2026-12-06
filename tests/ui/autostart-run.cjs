// Start at login: the direct-download build turns it on at its start, the Mac App Store build only when the user
// turns it on (App Review 2.4.5). The switch in User Preferences shows what the system answers.
// Run once as it is and once with VITE_APP_STORE=true for the page and this file.
const { start } = require('./clips.cjs')
let pass = 0, all = 0
const check = (name, got, want) => { all++; const ok = JSON.stringify(got) === JSON.stringify(want); if (ok) pass++; console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}: ${JSON.stringify(got)}${ok ? '' : `   expected: ${JSON.stringify(want)}`}`) }
const STORE = process.env.VITE_APP_STORE === 'true'
const TOURS = { appToursSkippedList: { valueText: 'historyTour,settingsTour,menuTour,HISTORY_PANEL_TOUR,WHATS_NEW_0_8_TOUR' } }

// The system: start at login is off, and it says `answer` to each change
async function open(settings, answer) {
  const t = await start(false, { settings: { ...TOURS, ...settings } })
  await t.page.addInitScript(answer => {
    window.__autostart = []
    Object.assign(window.__commands, {
      is_autostart_enabled: () => false,
      autostart: ({ enabled }) => { window.__autostart.push(enabled); return answer === 'same' ? enabled : answer },
    })
  }, answer)
  await t.page.reload()
  await t.page.waitForTimeout(3500)
  return { ...t, asked: () => t.page.evaluate(() => window.__autostart) }
}

;(async () => {
  const build = STORE ? 'App Store' : 'direct download'
  let t = await open({}, 'same')
  // The page in development starts its effects twice, so only what it asked for counts
  check(`${build}: at the start`, [...new Set(await t.asked())], STORE ? [] : [true])
  await t.browser.close()

  t = await open({ isSkipAutoStartPrompt: { valueBool: true } }, 'same')
  check(`${build}: at the start, when it was skipped`, await t.asked(), [])
  await t.page.evaluate(() => { history.pushState({}, '', '/app-settings/preferences'); dispatchEvent(new PopStateEvent('popstate', { state: {} })) })
  await t.page.waitForTimeout(1200)
  const toggle = t.page.locator('[data-setting="Application Auto Start"] [role="switch"]')
  const state = () => toggle.getAttribute('aria-checked')
  check('the switch is off', await state(), 'false')
  await toggle.click(); await t.page.waitForTimeout(400)
  check('turned on: on, as the system says', [await t.asked(), await state()], [[true], 'true'])
  await toggle.click(); await t.page.waitForTimeout(400)
  check('turned off: off', [await t.asked(), await state()], [[true, false], 'false'])
  await t.browser.close()

  // The system refuses it (macOS 12 has no SMAppService, or an error)
  t = await open({ isSkipAutoStartPrompt: { valueBool: true } }, false)
  await t.page.evaluate(() => { history.pushState({}, '', '/app-settings/preferences'); dispatchEvent(new PopStateEvent('popstate', { state: {} })) })
  await t.page.waitForTimeout(1200)
  const refused = t.page.locator('[data-setting="Application Auto Start"] [role="switch"]')
  await refused.click(); await t.page.waitForTimeout(400)
  check('refused by the system: stays off', [await t.asked(), await refused.getAttribute('aria-checked')], [[true], 'false'])
  await t.browser.close()

  console.log(`\n${pass}/${all} passed`)
  process.exit(pass === all ? 0 : 1)
})()

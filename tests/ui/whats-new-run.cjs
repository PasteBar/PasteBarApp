// The tour of the new features: when it is offered, and all of its steps
// PICTURES=<folder> also saves a picture of each step
const { start } = require('./clips.cjs')
const path = require('node:path')
let pass = 0, all = 0
const check = (name, got, want) => { all++; const ok = JSON.stringify(got) === JSON.stringify(want); if (ok) pass++; console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}: ${JSON.stringify(got)}${ok ? '' : `   expected: ${JSON.stringify(want)}`}`) }
const text = valueText => ({ valueText })
const bool = valueBool => ({ valueBool })
const TOUR = 'WHATS_NEW_0_8_TOUR'
const OLD = 'HISTORY_PANEL_TOUR,MENU_TOUR,DASHBOARD_CLIPS_TOUR,NAVBAR_TOUR,SETTINGS_TOUR'
const UPDATED = { appToursSkippedList: text(OLD), appToursCompletedList: text('') }

async function open(settings = {}, options = {}) {
  const t = await start(false, { settings: { ...UPDATED, ...settings }, ...options })
  const { page } = t
  const errors = []
  page.on('pageerror', e => errors.push(String(e).slice(0, 200)))
  page.on('console', m => { if (m.type() === 'error') errors.push(m.text().slice(0, 200)) })
  await page.evaluate(() => Object.assign(window.__commands, { list_backups: () => ({ backups: [], total_size: 0, total_size_formatted: '0 B' }) }))
  await page.waitForTimeout(1200)
  const popover = page.locator('#boarding-popover-item')
  return {
    ...t, errors, popover,
    wait: ms => page.waitForTimeout(ms ?? 900),
    offer: () => page.getByText("What's New in PasteBar").count(),
    welcome: () => page.getByText('Skip All Tours').count(),
    title: async () => (await popover.count()) && (await popover.isVisible()) ? popover.locator('.boarding-popover-title').innerText() : null,
    path: () => page.evaluate(() => location.pathname),
    saved: name => page.evaluate(n => window.__saved[n] ?? null, name),
    // The step and its element are in the window, and do not cover each other
    place: () => page.evaluate(() => {
      const p = document.querySelector('#boarding-popover-item').getBoundingClientRect()
      const e = document.querySelector('.boarding-highlighted-element:not(button.fixed)').getBoundingClientRect()
      const isIn = r => r.width > 0 && r.left >= -1 && r.top >= -1 && r.right <= innerWidth + 1 && r.bottom <= innerHeight + 1
      const covers = Math.min(p.right, e.right) - Math.max(p.left, e.left) > 2 && Math.min(p.bottom, e.bottom) - Math.max(p.top, e.top) > 2
      return [isIn(p) ? 'shown' : `outside ${JSON.stringify(p)}`, isIn(e) ? 'shown' : `outside ${JSON.stringify(e)}`, covers ? 'covered' : 'free'].join(' ')
    }),
  }
}

const STEPS = [
  ['Find with the Keyboard', '/history'], ['More Space for Your History', '/history'], ['Separate Windows', '/history'],
  ['Find a Setting', '/app-settings/history'], ['Limit Your History', '/app-settings/history'],
  ['Compact Window', '/app-settings/preferences'], ['Date and Time in Clips', '/app-settings/preferences'],
  ['Take Your Settings with You', '/app-settings/backup-restore'],
]

;(async () => {
  // After an update
  let t = await open()
  check('offered after an update, and not the welcome tour', [await t.offer(), await t.welcome()], [1, 0])
  await t.page.getByRole('button', { name: 'Later' }).click(); await t.wait()
  check('Later: closed, and nothing is saved', [await t.offer(), await t.saved('appToursSkippedList')], [0, null])
  await t.browser.close()

  t = await open()
  await t.page.getByRole('button', { name: 'Start Tour' }).click(); await t.wait(2000)
  const pictures = process.env.PICTURES
  for (const [i, [title, page]] of STEPS.entries()) {
    check(`step ${i + 1}`, [await t.title(), await t.path(), await t.place()], [title, page, 'shown shown free'])
    if (pictures) await t.page.screenshot({ path: path.join(pictures, `step-${i + 1}.png`) })
    await t.popover.locator('.boarding-next-btn').click(); await t.wait(1700)
  }
  check('the end: saved as completed, and back in the main window', [await t.title(), await t.saved('appToursCompletedList'), await t.path(), await t.page.getByText('Tour Completed').count()], [null, TOUR, '/history', 1])
  if (pictures) await t.page.screenshot({ path: path.join(pictures, 'end.png') })
  check('no errors', t.errors.filter(e => /boarding|WhatsNew|Maximum update/i.test(e)), [])
  await t.browser.close()

  // Back, and the keyboard
  t = await open()
  await t.page.getByRole('button', { name: 'Start Tour' }).click(); await t.wait(2000)
  for (let i = 0; i < 3; i++) { await t.page.keyboard.press('ArrowRight'); await t.wait(1500) }
  check('arrow right goes on, also to the settings', await t.title(), 'Find a Setting')
  await t.page.keyboard.press('ArrowLeft'); await t.wait(1700)
  check('arrow left goes back to the main window', [await t.title(), await t.path()], ['Separate Windows', '/history'])
  await t.page.keyboard.press('Escape'); await t.wait()
  check('Escape skips it', [await t.title(), await t.saved('appToursSkippedList'), await t.saved('appToursCompletedList')], [null, `${OLD},${TOUR}`, null])
  await t.page.keyboard.press('ArrowRight'); await t.wait()
  check('and it stays closed', await t.title(), null)
  await t.browser.close()

  t = await open()
  await t.page.getByRole('button', { name: 'Skip Tour' }).click(); await t.wait()
  check('Skip Tour in the question', [await t.offer(), await t.saved('appToursSkippedList')], [0, `${OLD},${TOUR}`])
  // From the menu again, with the button
  await t.page.locator('#navbar-help_tour').click(); await t.page.getByRole('menuitem', { name: 'App Guided Tours' }).hover(); await t.wait(600)
  // Over the first menu to the second one, as with the mouse
  await t.page.keyboard.press('ArrowRight'); await t.wait(400)
  if (pictures) await t.page.screenshot({ path: path.join(pictures, 'menu.png') })
  check('it is the first one in the Help menu', await t.page.evaluate(() => document.activeElement.innerText.trim()), "What's New Tour")
  await t.page.keyboard.press('Enter'); await t.wait(2000)
  check('from the Help menu', await t.title(), 'Find with the Keyboard')
  await t.page.getByRole('button', { name: 'Skip Tour' }).click(); await t.wait()
  check('Skip Tour in the tour', [await t.title(), await t.saved('appToursSkippedList')], [null, `${OLD},${TOUR}`])
  await t.browser.close()

  // Not for everybody
  t = await open({ appToursCompletedList: text(TOUR) })
  check('not offered again after it was completed', await t.offer(), 0)
  await t.browser.close()
  t = await open({ isFirstRun: bool(true), appToursSkippedList: text('') })
  check('a new installation: first the language', [await t.offer(), await t.welcome()], [0, 0])
  await t.page.getByRole('button', { name: 'Start using PasteBar' }).click(); await t.wait(1500)
  check('then the welcome tour, and not what is new', [await t.offer(), await t.welcome(), await t.saved('appToursCompletedList')], [0, 1, TOUR])
  await t.browser.close()

  // What is hidden comes back for it
  t = await open({ isTitleBarHidden: bool(true), isHistorySearchHidden: bool(true), isBottomBarHidden: bool(true) })
  await t.page.getByRole('button', { name: 'Start Tour' }).click(); await t.wait(2000)
  for (const [title] of STEPS.slice(0, 3)) {
    check(`with hidden bars: ${title}`, [await t.title(), await t.place()], [title, 'shown shown free'])
    await t.page.keyboard.press('ArrowRight'); await t.wait(1500)
  }
  await t.browser.close()

  t = await open({ userSelectedLanguage: text('de') })
  check('in the language of the user', [await t.page.getByText('Neu in PasteBar').count(), await t.page.getByRole('button', { name: 'Tour starten' }).count()], [1, 1])
  await t.browser.close()

  // A small window. LANGUAGE=<code> for the length of the texts in another language
  const language = process.env.LANGUAGE ?? 'en'
  t = await open({ userSelectedLanguage: text(language) }, { viewport: { width: 750, height: 620 } })
  if (pictures) await t.page.screenshot({ path: path.join(pictures, 'offer.png') })
  await t.page.locator('[role=status] button, li button').first().click(); await t.wait(2000)
  for (const [i, [title]] of STEPS.entries()) {
    const got = await t.title()
    check(`small window, step ${i + 1}`, [language === 'en' ? got : got !== null, (await t.place()).split(' ')[0]], [language === 'en' ? title : true, 'shown'])
    if (pictures) await t.page.screenshot({ path: path.join(pictures, `small-${language}-${i + 1}.png`) })
    await t.popover.locator('.boarding-next-btn').click(); await t.wait(1700)
  }
  await t.browser.close()

  console.log(`${pass} of ${all} passed`)
  process.exit(pass === all ? 0 : 1)
})()

// The tour of the new features: when it is offered, and all of its steps
// PICTURES=<folder> also saves a picture of each step
const { start } = require('./clips.cjs')
const path = require('node:path')
let pass = 0, all = 0
const check = (name, got, want) => { all++; const ok = JSON.stringify(got) === JSON.stringify(want); if (ok) pass++; console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}: ${JSON.stringify(got)}${ok ? '' : `   expected: ${JSON.stringify(want)}`}`) }
const text = valueText => ({ valueText })
const bool = valueBool => ({ valueBool })
const TOUR = 'WHATS_NEW_0_8_1_TOUR'
const OLD = 'HISTORY_PANEL_TOUR,MENU_TOUR,DASHBOARD_CLIPS_TOUR,NAVBAR_TOUR,SETTINGS_TOUR'
const UPDATED = { appToursSkippedList: text(OLD), appToursCompletedList: text('') }

async function open(settings = {}, options = {}) {
  const t = await start(false, { settings: { ...UPDATED, ...settings }, ...options })
  const { page } = t
  const errors = []
  page.on('pageerror', e => errors.push(String(e).slice(0, 200)))
  page.on('console', m => { if (m.type() === 'error') errors.push(m.text().slice(0, 200)) })
  // With a backup: its age in the list failed with React 19 in production builds, at the step of the settings file
  const backup = 'pastebar-data-backup-2026-12-01-10-30.zip'
  await page.evaluate(filename => Object.assign(window.__commands, { list_backups: () => ({ backups: [{ filename, full_path: `C:\\test\\${filename}`, created_date: 'then', size: 2048, size_formatted: '2 KB' }], total_size: 2048, total_size_formatted: '2 KB' }) }), backup)
  await page.waitForTimeout(1200)
  const popover = page.locator('#boarding-popover-item')
  return {
    ...t, errors, popover,
    wait: ms => page.waitForTimeout(ms ?? 900),
    offer: () => page.getByText("What's New in PasteBar").count(),
    welcome: () => page.getByText('Skip All Tours').count(),
    // A first screen: intro:<its name>
    title: async () => {
      const intro = await page.evaluate(() => document.querySelector('[data-whats-new-intro]')?.getAttribute('data-whats-new-intro'))
      if (intro) return `intro:${intro}`
      return (await popover.count()) && (await popover.isVisible()) ? popover.locator('.boarding-popover-title').innerText() : null
    },
    // Next on a first screen or on a step
    next: async () => {
      const intro = page.locator('[data-whats-new-intro]')
      if (await intro.count()) return intro.getByRole('button', { name: 'Next', exact: true }).click()
      return popover.locator('.boarding-next-btn').click()
    },
    path: () => page.evaluate(() => location.pathname),
    saved: name => page.evaluate(n => window.__saved[n] ?? null, name),
    // The step and its element are in the window, and do not cover each other
    place: () => page.evaluate(() => {
      // A first screen is a dialog in the middle
      if (document.querySelector('[data-whats-new-intro]')) return 'dialog'
      const p = document.querySelector('#boarding-popover-item').getBoundingClientRect()
      const e = document.querySelector('.boarding-highlighted-element:not(button.fixed)').getBoundingClientRect()
      const isIn = r => r.width > 0 && r.left >= -1 && r.top >= -1 && r.right <= innerWidth + 1 && r.bottom <= innerHeight + 1
      const covers = Math.min(p.right, e.right) - Math.max(p.left, e.left) > 2 && Math.min(p.bottom, e.bottom) - Math.max(p.top, e.top) > 2
      return [isIn(p) ? 'shown' : `outside ${JSON.stringify(p)}`, isIn(e) ? 'shown' : `outside ${JSON.stringify(e)}`, covers ? 'covered' : 'free'].join(' ')
    }),
  }
}

const STEPS = [
  // New in 0.8.1
  // The first screens, with a demo and the hotkey: Quick Paste only while it has none, as in the fake backend
  ['intro:quickClipPaste', '/history'], ['intro:quickPaste', '/history'],
  ['Clips Show', '/history'], ['Secret Apps List', '/app-settings/history'],
  ['Paste Into the App Before PasteBar', '/app-settings/preferences'],
  // Only on Windows, which the fake backend is
  ['Hide PasteBar While Quick Paste Is Open', '/app-settings/preferences'],
  // 0.8.0
  ['Find with the Keyboard', '/history'], ['More Space for Your History', '/history'], ['Separate Windows', '/history'],
  ['Find a Setting', '/app-settings/history'], ['Limit Your History', '/app-settings/history'],
  ['Compact Window', '/app-settings/preferences'], ['Date and Time in Clips', '/app-settings/preferences'],
  ['Take Your Settings with You', '/app-settings/backup-restore'],
]
const LAST = STEPS.length - 1
const COUNT = `${STEPS.length + 1}`
const FIND = STEPS.findIndex(([title]) => title === 'Find a Setting')
// What a step shows: a first screen is a dialog
const shown = title => (title.startsWith('intro:') ? 'dialog' : 'shown shown free')

const FIXES = ['Checkboxes in forms', 'Steadier history window', 'Done saves your edits', 'Faster Quick Paste', 'Reliable hotkeys', 'Smooth dragging', 'Windows stay as you left them', 'Safer lock screen', 'Moving your data', 'Copying in other apps']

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
    check(`step ${i + 1}`, [await t.title(), await t.path(), await t.place()], [title, page, shown(title)])
    if (pictures) await t.page.screenshot({ path: path.join(pictures, `step-${i + 1}.png`) })
    if (title === 'Find a Setting') {
      const r = await t.page.locator('#app-settings-find').boundingBox()
      await t.page.mouse.click(r.x + r.width / 2, r.y + r.height / 2); await t.page.keyboard.type('date'); await t.wait(500)
      await t.page.keyboard.press('Control+f'); await t.page.keyboard.type('date'); await t.page.keyboard.press('Enter'); await t.wait(900)
      check('the search can not be used during its step', [await t.page.locator('#app-settings-find').inputValue(), await t.page.getByRole('option').count(), await t.title()], ['', 0, title])
    }
    await t.next(); await t.wait(1700)
  }
  const fixes = t.page.getByRole('dialog', { name: 'Also Fixed in This Version' })
  const list = async () => (await fixes.count()) ? fixes.locator('li > div > div:first-child').allInnerTexts() : null
  check('last, the fixes, over the main window', [await t.title(), await list(), await t.path(), await fixes.getByText(`${COUNT}/${COUNT}`).count(), await t.page.getByRole('button', { name: 'Skip Tour' }).count()], [null, FIXES, '/history', 1, 0])
  check('the page behind it is dark', await fixes.evaluate(e => getComputedStyle(e.parentElement).backgroundColor), 'rgba(0, 0, 0, 0.65)')
  check('it is not completed before that', await t.saved('appToursCompletedList'), null)
  if (pictures) await t.page.screenshot({ path: path.join(pictures, 'fixes.png') })
  await fixes.getByRole('button', { name: 'Previous' }).click(); await t.wait(2000)
  check('Previous goes back to the last step', [await t.title(), await t.path(), await t.place(), await t.popover.getByText(`${LAST + 1}/${COUNT}`).count()], [...STEPS[LAST], 'shown shown free', 1])
  await t.page.keyboard.press('ArrowRight'); await t.wait(1500)
  const inside = []
  for (const key of ['Tab', 'Tab', 'Tab', 'Tab', 'Shift+Tab']) { await t.page.keyboard.press(key); inside.push(await t.page.evaluate(() => Boolean(document.activeElement.closest('[role=dialog]')))) }
  check('Tab stays in the list of fixes', inside, [true, true, true, true, true])
  await t.page.keyboard.down('ArrowLeft'); await t.wait(1800); await t.page.keyboard.up('ArrowLeft'); await t.wait(1800)
  check('a long press of arrow left goes back once', await t.title(), STEPS[LAST][0])
  await t.page.keyboard.press('ArrowRight'); await t.wait(1500)
  check('and arrow right to the fixes again, where Done has the keyboard', [await list(), await t.page.evaluate(() => document.activeElement.innerText)], [FIXES, 'Done'])
  await t.page.keyboard.press('Enter'); await t.wait(1200)
  check('the end: saved as completed, and back in the main window', [await t.title(), await t.saved('appToursCompletedList'), await t.path(), await t.page.getByText('Tour Completed').count()], [null, TOUR, '/history', 1])
  if (pictures) await t.page.screenshot({ path: path.join(pictures, 'end.png') })
  check('no errors', t.errors.filter(e => /boarding|WhatsNew|Maximum update/i.test(e)), [])
  await t.browser.close()

  // Back, and the keyboard
  t = await open()
  await t.page.getByRole('button', { name: 'Start Tour' }).click(); await t.wait(2000)
  for (let i = 0; i < FIND; i++) { await t.page.keyboard.press('ArrowRight'); await t.wait(1500) }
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
  check('it is the first one in the Help menu', await t.page.evaluate(() => document.activeElement.innerText.trim()), "What's New in 0.8.1")
  await t.page.keyboard.press('Enter'); await t.wait(2000)
  check('from the Help menu', await t.title(), STEPS[0][0])
  await t.page.getByRole('button', { name: 'Skip Tour' }).click(); await t.wait()
  check('the X in the tour skips it', [await t.title(), await t.saved('appToursSkippedList')], [null, `${OLD},${TOUR}`])
  await t.browser.close()

  // Not for everybody
  t = await open({ appToursCompletedList: text(TOUR) })
  check('not offered again after it was completed', await t.offer(), 0)
  await t.browser.close()
  t = await open({ isFirstRun: bool(true), appToursSkippedList: text('') })
  check('a new installation: first the language', [await t.offer(), await t.welcome()], [0, 0])
  await t.page.getByRole('button', { name: 'Start using PasteBar' }).click(); await t.wait(1500)
  // Then the screens with a demo and the hotkey, without the badge New, and not the tour of what is new
  const intro = t.page.locator('[data-whats-new-intro]')
  check('then Quick Clip Paste with its hotkey, before the welcome tour', [await t.title(), await intro.getByText('New', { exact: true }).count(), await intro.getByText('1/2').count(), await intro.getByRole('button', { name: 'Next', exact: true }).count(), await t.offer(), await t.welcome(), await t.saved('appToursSkippedList')], ['intro:quickClipPaste', 0, 1, 1, 0, 0, 'WHATS_NEW_0_8_1_NOT_OFFERED'])
  await t.page.keyboard.press('ArrowRight'); await t.wait(600)
  check('then Quick Paste, which has no hotkey, with Done', [await t.title(), await intro.getByText('2/2').count(), await intro.getByRole('button', { name: 'Done' }).count()], ['intro:quickPaste', 1, 1])
  await t.page.keyboard.press('ArrowLeft'); await t.wait(600)
  const back = await t.title()
  await intro.getByRole('button', { name: 'Next', exact: true }).click(); await t.wait(600)
  await intro.getByRole('button', { name: 'Done' }).click(); await t.wait(1500)
  check('back with the arrow, and Done: then the welcome tour, and not what is new', [back, await t.title(), await t.offer(), await t.welcome(), await t.saved('appToursSkippedList'), await t.saved('appToursCompletedList')], ['intro:quickClipPaste', null, 0, 1, 'WHATS_NEW_0_8_1_NOT_OFFERED', 'GET_STARTED'])
  check('no errors in a new installation', t.errors.filter(e => /WhatsNew|GetStarted|demo|Maximum update/i.test(e)), [])
  await t.browser.close()

  // Escape, or the X, closes them, and the welcome tour comes
  for (const how of ['Escape', 'X']) {
    t = await open({ isFirstRun: bool(true), appToursSkippedList: text('') })
    await t.page.getByRole('button', { name: 'Start using PasteBar' }).click(); await t.wait(1500)
    const was = await t.title()
    if (how === 'Escape') await t.page.keyboard.press('Escape')
    else await t.page.locator('[data-whats-new-intro]').getByRole('button', { name: 'Close' }).click()
    await t.wait(1500)
    check(`a new installation: ${how} closes the screens, the welcome tour comes`, [was, await t.title(), await t.welcome(), await t.offer(), await t.saved('appToursCompletedList')], ['intro:quickClipPaste', null, 1, 0, 'GET_STARTED'])
    await t.browser.close()
  }

  // Started again before they were seen, as macOS can ask after the permission: they come without the language.
  // An arrow held while Next is clicked is not for the next screen.
  const NEW_INSTALL = { isFirstRun: bool(false), appToursSkippedList: text('WHATS_NEW_0_8_1_NOT_OFFERED') }
  t = await open(NEW_INSTALL)
  const again = [await t.title(), await t.welcome(), await t.page.getByText('Please select your preferred language').count()]
  await t.page.keyboard.down('ArrowRight')
  await t.page.locator('[data-whats-new-intro]').getByRole('button', { name: 'Next', exact: true }).click(); await t.wait(600)
  await t.page.keyboard.up('ArrowRight'); await t.wait(800)
  check('started again before they were seen: the screens, without the language; a held arrow stays on the next one', [again, await t.title()], [['intro:quickClipPaste', 0, 0], 'intro:quickPaste'])
  await t.browser.close()
  // Seen, or the welcome tour answered already: not again
  for (const [name, settings] of [['seen', { appToursCompletedList: text('GET_STARTED') }], ['after the welcome tour', { appToursCompletedList: text('HISTORY_PANEL_TOUR') }]]) {
    t = await open({ ...NEW_INSTALL, ...settings })
    check(`not again when ${name}`, await t.title(), null)
    await t.browser.close()
  }
  // The history window shows neither the screens nor the welcome tour while they are due
  t = await open(NEW_INSTALL, { label: 'history' })
  await t.wait(1500)
  check('the history window waits for them: no screens, no welcome tour', [await t.page.evaluate(() => window.isHistoryWindow), await t.title(), await t.welcome(), await t.saved('appToursSkippedList')], [true, null, 0, null])
  await t.browser.close()

  // Quick Paste has a hotkey already: only Quick Clip Paste, with Done
  t = await open({ isFirstRun: bool(true), appToursSkippedList: text('') })
  await t.page.evaluate(() => { window.__commands.get_hotkeys = () => [{ action: 'toggleWindows', label: 'Ctrl+Alt+K', problem: null }, { action: 'quickPaste', label: 'Ctrl+Alt+P', problem: null }, { action: 'quickClipPaste', label: null, problem: null }] })
  await t.page.getByRole('button', { name: 'Start using PasteBar' }).click(); await t.wait(1500)
  const only = t.page.locator('[data-whats-new-intro]')
  check('a new installation with a hotkey for Quick Paste: one screen, without a count', [await t.title(), await only.getByRole('button', { name: 'Done' }).count(), await only.getByText('1/1').count()], ['intro:quickClipPaste', 1, 0])
  await t.browser.close()

  // The question stays until it is answered, and goes when something else comes
  t = await open()
  await t.wait(14000)
  check('the question stays', await t.offer(), 1)
  await t.page.evaluate(() => window.__emit('signal-store-sync', { signal: 'isAppLocked', value: true }, 'history')); await t.wait()
  const locked = await t.offer()
  await t.page.evaluate(() => window.__emit('signal-store-sync', { signal: 'isAppLocked', value: false }, 'history')); await t.wait(1500)
  check('locked: it is gone, and comes back after the unlocking', [locked, await t.offer()], [0, 1])
  await t.wait(13000)
  check('and stays', await t.offer(), 1)
  await t.page.getByRole('button', { name: 'Start Tour' }).click(); await t.wait(2000)
  const before = await t.title()
  await t.page.evaluate(() => window.__emit('signal-store-sync', { signal: 'isAppLocked', value: true }, 'history')); await t.wait()
  check('locked during the tour: it is gone, and not skipped', [before, await t.title(), await t.page.evaluate(() => document.body.className.includes('boarding')), await t.saved('appToursSkippedList')], [STEPS[0][0], null, false, null])
  await t.page.evaluate(() => window.__emit('signal-store-sync', { signal: 'isAppLocked', value: false }, 'history')); await t.wait(2200)
  check('and starts again after the unlocking', await t.title(), STEPS[0][0])
  await t.browser.close()

  t = await open()
  const lock = async value => { await t.page.evaluate(v => window.__emit('signal-store-sync', { signal: 'isAppLocked', value: v }, 'history'), value); await t.wait(1200) }
  await t.page.locator('[toast-close]').click(); await lock(true); await lock(false)
  check('closed with the X: as Later, also after a lock', [await t.offer(), await t.saved('appToursSkippedList')], [0, null])
  await t.browser.close()

  // From the settings, and Escape before it is there
  t = await open()
  await t.page.getByRole('button', { name: 'Later' }).click(); await t.page.reload(); await t.wait(4000)
  check('Later: not again when only the page is loaded again', await t.offer(), 0)
  const fromMenu = async () => {
    await t.page.locator('#navbar-help_tour').click(); await t.page.getByRole('menuitem', { name: 'App Guided Tours' }).hover(); await t.wait(500)
    await t.page.keyboard.press('ArrowRight'); await t.wait(300); await t.page.keyboard.press('Enter')
  }
  await t.page.evaluate(() => { history.pushState({}, '', '/app-settings/security'); dispatchEvent(new PopStateEvent('popstate', { state: {} })) }); await t.wait()
  await t.page.locator('#app-settings-whats-new').click(); await t.wait(2500)
  check('from the settings, it has the steps of the history too', [await t.title(), await t.path(), await t.page.getByText(`1/${COUNT}`).count()], [STEPS[0][0], '/history', 1])
  await t.page.keyboard.press('Escape'); await t.wait()
  await fromMenu(); await t.page.waitForTimeout(60); await t.page.keyboard.press('Escape'); await t.wait(2500)
  check('Escape while it is starting', await t.title(), null)
  await t.browser.close()

  // The settings ask about their own tour
  t = await open({ appToursSkippedList: text(OLD.replace(',SETTINGS_TOUR', '') + ',' + TOUR) })
  await t.page.evaluate(() => { history.pushState({}, '', '/app-settings/security'); dispatchEvent(new PopStateEvent('popstate', { state: {} })) }); await t.wait(1500)
  const asked = () => t.page.getByText('Welcome to PasteBar Settings').count()
  const wasAsked = await asked()
  await t.page.locator('#app-settings-whats-new').click(); await t.wait(2500)
  check('that question goes when this tour is started', [wasAsked > 0, await asked(), await t.title()], [true, 0, STEPS[0][0]])
  check('only the X skips it, as in the other tours', await t.page.getByRole('button', { name: 'Skip Tour' }).count(), 1)
  await t.page.getByRole('button', { name: 'Skip Tour' }).click(); await t.wait()
  check('the X ends it', await t.title(), null)
  await t.browser.close()

  t = await open({}, { system: 'Macintosh; Intel Mac OS X 10_15_7' })
  if (await t.offer()) {
    await t.page.getByRole('button', { name: 'Start Tour' }).click(); await t.wait(2000)
    for (let i = 0; i < STEPS.length; i++) { await t.page.keyboard.press('ArrowRight'); await t.wait(1500) }
    check('on a Mac, the fix for Macs', (await t.page.getByRole('dialog').locator('li > div > div:first-child').allInnerTexts()).slice(-2), ['Moving your data', 'macOS 26 Tahoe'])
  } else check('offered on a Mac', false, true)
  await t.browser.close()

  t = await open({ isShowNavBarItemsOnHoverOnly: bool(true) })
  await t.page.getByRole('button', { name: 'Start Tour' }).click(); await t.wait(2000)
  check('first the screen of Quick Clip Paste, also when the bar is only shown on hover', await t.title(), 'intro:quickClipPaste')
  for (let i = 0; i < STEPS.length && (await t.title()) !== 'Separate Windows'; i++) { await t.page.keyboard.press('ArrowRight'); await t.wait() }
  check('Separate Windows is reached', await t.title(), 'Separate Windows')
  check('the button for separate windows can be seen, also when it is only shown on hover', await t.page.evaluate(() => { let o = document.querySelector('#navbar-toggle-history-split.boarding-highlighted-element') ? 1 : -1; for (let e = document.querySelector('#navbar-toggle-history-split'); e; e = e.parentElement) o *= getComputedStyle(e).opacity; return o }), 1)
  await t.browser.close()

  // What is hidden comes back for it
  t = await open({ isTitleBarHidden: bool(true), isHistorySearchHidden: bool(true), isBottomBarHidden: bool(true) })
  await t.page.getByRole('button', { name: 'Start Tour' }).click(); await t.wait(2000)
  check('with hidden bars: the title bar is in its place, and does not cover the search', await t.page.evaluate(() => [document.documentElement.classList.contains('title-bar-hidden'), document.querySelector('#history-find_tour').getBoundingClientRect().top >= 40]), [false, true])
  for (const [title] of STEPS.slice(0, FIND)) {
    check(`with hidden bars: ${title}`, [await t.title(), await t.place()], [title, shown(title)])
    await t.page.keyboard.press('ArrowRight'); await t.wait(1500)
  }
  await t.page.keyboard.press('Escape'); await t.wait()
  check('and hidden again after the tour', await t.page.evaluate(() => document.documentElement.classList.contains('title-bar-hidden')), true)
  await t.browser.close()

  // The link in the settings stays in a short window, also in German
  t = await open({ appToursCompletedList: text(TOUR), userSelectedLanguage: text('de') }, { viewport: { width: 800, height: 620 } })
  await t.page.evaluate(() => { history.pushState({}, '', '/app-settings/history'); dispatchEvent(new PopStateEvent('popstate', { state: {} })) }); await t.wait(1500)
  check('a short window: the link to the tour is in it', await t.page.evaluate(() => document.querySelector('#app-settings-whats-new').getBoundingClientRect().bottom <= innerHeight), true)
  await t.browser.close()

  // The list of fixes scrolls in a small window
  t = await open({ appToursCompletedList: text(TOUR) }, { viewport: { width: 600, height: 400 } })
  await t.page.evaluate(() => { history.pushState({}, '', '/app-settings/history'); dispatchEvent(new PopStateEvent('popstate', { state: {} })) }); await t.wait(1200)
  await t.page.locator('#app-settings-whats-new').click(); await t.wait(2500)
  for (let i = 0; i < STEPS.length; i++) { await t.next(); await t.wait(1700) }
  const small = t.page.getByRole('dialog', { name: 'Also Fixed in This Version' })
  await t.page.mouse.move(300, 200); await t.page.mouse.wheel(0, 600); await t.wait(500)
  check('a small window: the list scrolls to its last line, and Done can be seen', await small.evaluate(e => { const u = e.querySelector('ul'), last = u.lastElementChild.getBoundingClientRect(), list = u.getBoundingClientRect(), done = [...e.querySelectorAll('button')].pop().getBoundingClientRect(); return [u.scrollTop > 0, last.bottom <= list.bottom + 1, done.bottom <= innerHeight] }), [true, true, true])
  await t.browser.close()

  // A step on another page is shown at once, also while the cards above it still get their content.
  // Then the page is scrolled to it again, and the frame follows it.
  t = await open()
  await t.page.getByRole('button', { name: 'Start Tour' }).click(); await t.wait(2000)
  for (let i = 0; i < STEPS.length && (await t.title()) !== 'Limit Your History'; i++) { await t.next(); await t.wait(1200) }
  const clicked = Date.now()
  await t.next()
  while ((await t.title()) !== 'Compact Window' && Date.now() - clicked < 4000) await t.wait(50)
  check('the next step on another page comes quickly', Date.now() - clicked < 900, true)
  await t.wait(300)
  await t.page.evaluate(() => { const card = document.getElementById('CompactWindow'); const late = document.createElement('div'); late.style.height = '400px'; card.parentElement.before(late) })
  await t.wait(900)
  const inView = () => t.page.evaluate(() => { const r = document.getElementById('CompactWindow').getBoundingClientRect(); const p = document.getElementById('CompactWindow').closest('.simplebar-content-wrapper').getBoundingClientRect(); return r.top >= p.top - 1 && r.top < p.bottom - 40 })
  check('a card that moves later is scrolled to again, and the frame stays around it', [await t.title(), await inView(), (await t.place()).split(' ')[1]], ['Compact Window', true, 'shown'])
  await t.browser.close()

  // More presses while a step changes do not move on again, and do not lose the change
  t = await open()
  await t.page.getByRole('button', { name: 'Start Tour' }).click(); await t.wait(2000)
  for (let i = 0; i < STEPS.length && (await t.title()) !== 'Limit Your History'; i++) { await t.next(); await t.wait(1200) }
  // The page of the next step blocks for 1.5 seconds when it appears, as the preferences on a Mac in development
  await t.page.evaluate(() => new MutationObserver((_, observer) => {
    if (!document.getElementById('CompactWindow')) return
    observer.disconnect()
    const end = performance.now() + 1500
    while (performance.now() < end) {}
  }).observe(document.body, { childList: true, subtree: true }))
  const box = await t.popover.locator('.boarding-next-btn').boundingBox()
  const click = () => t.page.mouse.click(box.x + box.width / 2, box.y + box.height / 2)
  await click(); await t.page.waitForTimeout(150)
  // While it is blocked: they come when it is free again
  const later = Promise.all([click(), click(), t.page.keyboard.press('ArrowRight')])
  await t.wait(2500); await later; await t.wait(800)
  check('three presses while a step changes: one step further', await t.title(), 'Compact Window')
  await t.next(); await t.wait(1200)
  check('and the next click works', await t.title(), 'Date and Time in Clips')
  await t.browser.close()

  // A step that takes long shows a spinner on Next, but only after 600 ms
  t = await open()
  await t.page.getByRole('button', { name: 'Start Tour' }).click(); await t.wait(2000)
  for (let i = 0; i < STEPS.length && (await t.title()) !== 'Limit Your History'; i++) { await t.next(); await t.wait(1200) }
  const spinner = () => t.page.evaluate(() => {
    const button = document.querySelector('.boarding-next-btn')
    // Without the class there is no spinner at all
    return button?.classList.contains('boarding-loading') ? `shown ${getComputedStyle(button, '::after').opacity}` : 'none'
  })
  // Quick: nothing to see
  await t.popover.locator('.boarding-prev-btn').click(); await t.wait(1200)
  await t.next(); await t.wait(1200)
  check('a quick step: no spinner', [await t.title(), await spinner()], ['Limit Your History', 'none'])
  // The card of the next step comes only after 2 seconds
  await t.page.evaluate(() => {
    const getElementById = document.getElementById.bind(document)
    const until = performance.now() + 2000
    document.getElementById = id => (id === 'CompactWindow' && performance.now() < until ? null : getElementById(id))
  })
  await t.next()
  await t.page.waitForTimeout(300)
  const early = await spinner()
  await t.page.waitForTimeout(700)
  const late = await spinner()
  if (process.env.SHOTS) await t.popover.screenshot({ path: process.env.SHOTS + '/next-spinner.png' })
  await t.wait(2000)
  check('a slow step: the spinner is there but hidden at first, seen after 600 ms, gone with the next step', [early, late, await t.title(), await spinner()], ['shown 0', 'shown 1', 'Compact Window', 'none'])
  // A key pressed while it is slow, and released after the step appeared, does not move on
  await t.popover.locator('.boarding-prev-btn').click(); await t.wait(1200)
  await t.page.evaluate(() => {
    const getElementById = document.getElementById.bind(document)
    const until = performance.now() + 1500
    document.getElementById = id => (id === 'CompactWindow' && performance.now() < until ? null : getElementById(id))
  })
  await t.next(); await t.page.waitForTimeout(300)
  await t.page.keyboard.down('ArrowDown')
  for (const started = Date.now(); (await t.title()) !== 'Compact Window' && Date.now() - started < 5000;) await t.wait(50)
  check('the next step came while the key was still held', await t.title(), 'Compact Window')
  await t.wait(300); await t.page.keyboard.up('ArrowDown'); await t.wait(900)
  check('a key held while a step is slow does not skip the next one', await t.title(), 'Compact Window')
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
    check(`small window, step ${i + 1}`, [language === 'en' ? got : got !== null, (await t.place()).split(' ')[0]], [language === 'en' ? title : true, shown(title).split(' ')[0]])
    if (pictures) await t.page.screenshot({ path: path.join(pictures, `small-${language}-${i + 1}.png`) })
    await t.next(); await t.wait(1700)
  }
  const last = t.page.getByRole('dialog')
  const isWhole = () => t.page.evaluate(() => { const r = document.querySelector('[role=dialog]').getBoundingClientRect(); const b = [...document.querySelectorAll('[role=dialog] button')].pop().getBoundingClientRect(); return [r.top >= 0 && r.bottom <= innerHeight && r.left >= 0 && r.right <= innerWidth, b.bottom < innerHeight] })
  check('small window: the fixes', [await last.locator('li').count(), await isWhole()], [FIXES.length, [true, true]])
  if (pictures) await t.page.screenshot({ path: path.join(pictures, `small-${language}-${COUNT}.png`) })
  await t.page.setViewportSize({ width: 320, height: 400 }); await t.wait()
  check('and in the smallest one', await isWhole(), [true, true])
  if (pictures) await t.page.screenshot({ path: path.join(pictures, `smallest-${language}.png`) })
  await t.page.keyboard.press('Escape'); await t.wait()
  check('Escape on the last screen: completed', [await last.count(), await t.saved('appToursCompletedList')], [0, TOUR])
  await t.browser.close()

  // The history is not captured: the Secret Apps List, an option of the capture, is not on its page. Its step is
  // left out at once, not after a wait.
  t = await open({ isHistoryEnabled: bool(false) })
  await t.page.getByRole('button', { name: 'Start Tour' }).click(); await t.wait(2000)
  for (let i = 0; i < 2; i++) { await t.next(); await t.wait(1500) }
  let was = await t.title()
  const seen = [was]
  for (let i = 0; i < 2; i++) {
    const started = Date.now()
    await t.page.locator('.boarding-next-btn').click()
    while ((await t.title()) === was && Date.now() - started < 5000) await t.wait(25)
    was = await t.title()
    seen.push(was, Date.now() - started < 2000)
  }
  check('history not captured: no Secret Apps List step, and no wait for it', seen, ['Clips Show', 'Paste Into the App Before PasteBar', true, 'Hide PasteBar While Quick Paste Is Open', true])
  await t.browser.close()

  // macOS hides the windows during Quick Paste always: no step for the option of Windows
  t = await open()
  await t.page.addInitScript(() => { window.__TAURI_OS_PLUGIN_INTERNALS__.os_type = 'macos' })
  await t.page.reload(); await t.wait(3000)
  await t.page.getByRole('button', { name: 'Start Tour' }).click(); await t.wait(2000)
  const macSteps = []
  for (let i = 0; i < 6; i++) {
    macSteps.push(await t.title())
    await t.next(); await t.wait(1700)
  }
  check('macOS: after Paste Into the App comes the 0.8.0 tour', macSteps.slice(4), ['Paste Into the App Before PasteBar', 'Find with the Keyboard'])
  await t.browser.close()

  // The first screens: a demo with made-up clips in the language of the user, which only looks as it pastes, and
  // the hotkey, which can be set there
  t = await open({ userSelectedLanguage: text('de') })
  await t.page.getByRole('button', { name: 'Tour starten' }).click(); await t.wait(2000)
  const demo = () => t.page.evaluate(() => {
    const w = document.querySelector('[data-demo-window]')
    if (!w) return null
    const names = selector => [...w.querySelectorAll(selector)].map(e => e.innerText.split('\n')[0].trim())
    return { tabs: names('[data-demo-tab]'), rows: names('[data-demo-row]').length, pasted: [...w.querySelectorAll('[data-demo-clip], [data-demo-row]')].filter(e => e.querySelector('.bg-green-700')).map(e => e.innerText.split('\n')[0].trim()) }
  })
  const PASTE_COMMANDS = /^(copy_paste_clip_item|copy_clip_item|quickpaste_hide_paste_close|quickclip_copy_only|copy_history_item|copy_paste_history_item|paste_and_hide):/
  const first = await demo()
  check('German: the title, the made-up tabs of its own file, and the count', [await t.title(), await t.page.getByRole('dialog').getByRole('heading').innerText(), first.tabs, await t.page.getByText(`1/${COUNT}`).count()], ['intro:quickClipPaste', 'Clip-Schnelleinfügen\nNEU', ['Arbeit', 'Privat', 'Code'], 1])
  let pasted = []
  for (const started = Date.now(); !pasted.length && Date.now() - started < 12000;) { await t.wait(200); pasted = (await demo()).pasted }
  check('the demo goes to a clip and pastes it, and nothing is copied or pasted', [pasted, await t.page.evaluate(re => window.__calls.filter(c => new RegExp(re).test(c)), PASTE_COMMANDS.source)], [['Geburtstag'], []])
  await t.page.locator('[data-demo-clip]').first().click(); await t.wait(400)
  const stopped = await t.page.getByRole('button', { name: 'Erneut abspielen' }).count()
  await t.page.getByRole('button', { name: 'Erneut abspielen' }).click(); await t.wait(400)
  check('a click stops it, Play Again starts it', [stopped, await t.page.getByRole('button', { name: 'Erneut abspielen' }).count(), (await demo()).tabs.length], [1, 0, 3])
  await t.browser.close()

  t = await open()
  await t.page.getByRole('button', { name: 'Start Tour' }).click(); await t.wait(2000)
  await t.page.getByRole('dialog').getByRole('button', { name: 'Set' }).click(); await t.wait(400)
  await t.page.keyboard.press('Control+Alt+V'); await t.wait(600)
  const setHotkey = await t.page.evaluate(() => window.__calls.filter(c => c.startsWith('set_hotkey:')).map(c => JSON.parse(c.slice(11))).map(({ action, keys }) => [action, keys.ctrl, keys.alt, keys.code]))
  check('the hotkey of Quick Clip Paste is set on its screen, and the tour stays there', [setHotkey, await t.title()], [[['quickClipPaste', true, true, 'KeyV']], 'intro:quickClipPaste'])
  // A hotkey with an arrow: its release comes after the recorder is gone, and does not move the tour
  await t.page.getByRole('dialog').getByRole('button', { name: 'Set' }).click(); await t.wait(400)
  for (const key of ['Control', 'Alt', 'ArrowRight']) await t.page.keyboard.down(key)
  await t.wait(800)
  for (const key of ['ArrowRight', 'Alt', 'Control']) await t.page.keyboard.up(key)
  await t.wait(800)
  const arrowHotkey = await t.page.evaluate(() => window.__calls.filter(c => c.startsWith('set_hotkey:')).map(c => JSON.parse(c.slice(11)).keys.code).pop())
  check('a hotkey with an arrow is set, and the tour stays', [arrowHotkey, await t.title()], ['ArrowRight', 'intro:quickClipPaste'])
  // Still held after the modifiers, so that it repeats after the recorder is gone
  await t.page.getByRole('dialog').getByRole('button', { name: 'Set' }).click(); await t.wait(400)
  for (const key of ['Control', 'Alt', 'ArrowRight']) await t.page.keyboard.down(key)
  await t.wait(800)
  for (const key of ['Alt', 'Control']) await t.page.keyboard.up(key)
  await t.page.keyboard.down('ArrowRight'); await t.page.keyboard.down('ArrowRight'); await t.page.keyboard.up('ArrowRight'); await t.wait(800)
  check('and when it repeats after the hotkey is saved', await t.title(), 'intro:quickClipPaste')
  // Released while the recorder listens, which keeps it; then the hotkey with it
  await t.page.keyboard.down('ArrowRight'); await t.page.getByRole('dialog').getByRole('button', { name: 'Set' }).click(); await t.wait(400)
  await t.page.keyboard.up('ArrowRight'); await t.wait(300)
  for (const key of ['Control', 'Alt', 'ArrowRight']) await t.page.keyboard.down(key)
  await t.wait(800)
  for (const key of ['ArrowRight', 'Alt', 'Control']) await t.page.keyboard.up(key)
  await t.wait(800)
  check('and when an earlier arrow was released in the recorder', await t.title(), 'intro:quickClipPaste')
  await t.page.getByRole('dialog').getByRole('button', { name: 'Set' }).click(); await t.wait(400)
  await t.page.keyboard.press('Escape'); await t.wait(600)
  check('Escape while a hotkey is recorded ends the recording, not the tour', [await t.title(), await t.saved('appToursSkippedList')], ['intro:quickClipPaste', null])
  await t.next(); await t.wait(800)
  check('then Quick Paste, which has no hotkey: its demo and its hotkey', [await t.title(), (await demo()).rows, await t.page.getByRole('dialog').getByText('Show/Hide Quick Paste Window').count(), await t.page.getByText(`2/${COUNT}`).count()], ['intro:quickPaste', 6, 1, 1])
  await t.page.getByRole('dialog').getByRole('button', { name: 'Previous' }).click(); await t.wait(600)
  const backTo = await t.title()
  await t.page.keyboard.press('ArrowRight'); await t.wait(600)
  const arrowTo = await t.title()
  await t.page.keyboard.press('ArrowRight'); await t.wait(2000)
  // An arrow held while Next is clicked, released when the first step is there
  await t.page.keyboard.press('ArrowLeft'); await t.wait(1500)
  const held = await t.title()
  await t.page.keyboard.down('ArrowDown')
  await t.page.locator('[data-whats-new-intro]').getByRole('button', { name: 'Next', exact: true }).click(); await t.wait(2000)
  await t.page.keyboard.up('ArrowDown'); await t.wait(1500)
  check('an arrow held while Next is clicked does not skip the first step', [held, await t.title()], ['intro:quickPaste', 'Clips Show'])
  check('Previous, the arrow keys, and then the first step', [backTo, arrowTo, await t.title(), await t.popover.getByText(`3/${COUNT}`).count()], ['intro:quickClipPaste', 'intro:quickPaste', 'Clips Show', 1])
  await t.popover.locator('.boarding-prev-btn').click(); await t.wait(1500)
  const fromStep = [await t.title(), await t.popover.count(), await t.path()]
  await t.next(); await t.wait(2000)
  await t.page.keyboard.press('ArrowLeft'); await t.wait(1500)
  check('Previous and arrow left on the first step go back to the screen of Quick Paste, and the steps are put away', [fromStep, await t.title(), await t.popover.count()], [['intro:quickPaste', 0, '/history'], 'intro:quickPaste', 0])
  await t.page.locator('[data-whats-new-intro] button[aria-label="Skip Tour"]').click(); await t.wait()
  check('the X on a screen skips the tour', [await t.title(), await t.saved('appToursSkippedList')], [null, `${OLD},${TOUR}`])
  check('no errors on the first screens', t.errors.filter(e => /boarding|WhatsNew|Maximum update|demo/i.test(e)), [])
  await t.browser.close()

  // The narrowest window: the demo shrinks, its clips stay in it
  t = await open({}, { viewport: { width: 310, height: 600 } })
  await t.page.getByRole('button', { name: 'Start Tour' }).click(); await t.wait(2000)
  check('a window 310 wide: the column of the clips is in the demo', await t.page.evaluate(() => {
    const w = document.querySelector('[data-demo-window]').getBoundingClientRect(), c = document.querySelector('[data-demo-clip]').getBoundingClientRect()
    return [c.right <= w.right, c.width > 40]
  }), [true, true])
  await t.browser.close()

  // Quick Paste has a hotkey: only the screen of Quick Clip Paste
  t = await open()
  await t.page.evaluate(() => { window.__commands.get_hotkeys = () => [{ action: 'toggleWindows', label: 'Ctrl+Alt+K', problem: null }, { action: 'quickPaste', label: 'Ctrl+Alt+P', problem: null }, { action: 'quickClipPaste', label: null, problem: null }] })
  await t.page.getByRole('button', { name: 'Start Tour' }).click(); await t.wait(2000)
  const one = [await t.title(), await t.page.getByText(`1/${STEPS.length}`).count()]
  await t.next(); await t.wait(2000)
  check('with a hotkey for Quick Paste, no screen for it', [one, await t.title(), await t.popover.getByText(`2/${STEPS.length}`).count()], [['intro:quickClipPaste', 1], 'Clips Show', 1])
  await t.browser.close()

  console.log(`${pass} of ${all} passed`)
  process.exit(pass === all ? 0 : 1)
})()

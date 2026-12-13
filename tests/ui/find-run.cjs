// "Find settings": goes to every setting in the list, and searches in English and other languages
// PICTURES=<folder> also saves pictures
const { start } = require('./clips.cjs')
let pass = 0, all = 0
const check = (name, got, want) => { all++; const ok = JSON.stringify(got) === JSON.stringify(want); if (ok) pass++; console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}: ${JSON.stringify(got)}${ok ? '' : `   expected: ${JSON.stringify(want)}`}`) }
const bool = valueBool => ({ valueBool })
const picture = async (page, name) => process.env.PICTURES && page.screenshot({ path: `${process.env.PICTURES}/find-${name}.png` })
const everything = { isHistoryDetectLanguageEnabled: bool(true), historyDetectLanguagesPrioritizedList: { valueText: 'sql,rust' } }

async function open(language, settings = {}, { mac = false, viewport } = {}) {
  const t = await start(false, { viewport, settings: { userSelectedLanguage: { valueText: language }, appToursSkippedList: { valueText: 'historyTour,settingsTour,menuTour,WHATS_NEW_0_8_1_TOUR' }, isAppToursCompletedList: { valueText: 'historyTour,settingsTour,menuTour' }, ...settings } })
  const { page } = t
  // The page only asks for the system when it starts
  if (mac) { await page.addInitScript(() => { window.__TAURI_OS_PLUGIN_INTERNALS__.os_type = 'macos' }); await page.reload(); await page.waitForTimeout(3000) }
  await page.evaluate(() => {
    Object.assign(window.__commands, { list_backups: () => ({ backups: [], total_size: 0, total_size_formatted: '0 B' }) })
    // A tour that the language starts again
    const style = document.createElement('style'); style.textContent = '[id^="boarding"] { display: none !important }'; document.head.append(style)
    history.pushState({}, '', '/app-settings/security'); dispatchEvent(new PopStateEvent('popstate', { state: {} }))
  })
  await page.waitForTimeout(800)
  const input = page.locator('#app-settings-find')
  const options = page.getByRole('option')
  const search = async text => { await input.click(); await input.fill(text); await page.waitForTimeout(150); return options.evaluateAll(list => list.map(o => o.innerText.split('\n').filter(Boolean))) }
  // Waits for the highlight, stops it where it is strongest, and lets it end
  const shown = async name => {
    await page.locator('.pulse-setting').waitFor({ timeout: 5000 }).catch(() => {})
    const result = await page.evaluate(() => {
      const found = document.querySelector('.pulse-setting')
      if (!found) return null
      const card = document.querySelector('.scale-setting')
      const animations = [...found.getAnimations(), ...card.getAnimations()]
      const at = time => animations.forEach(a => { a.pause(); a.currentTime = time })
      at(0)
      const a = found.getBoundingClientRect()
      const b = found.closest('.simplebar-content-wrapper').getBoundingClientRect()
      // Further down, a tall card can reach the edge, as with any scrolling
      const isAtTop = found.closest('.simplebar-content-wrapper').scrollTop === 0 && card.clientHeight < 400
      at(600)
      const c = card.getBoundingClientRect()
      return { scaled: card.contains(found) && card.matches('.rounded-lg.shadow-sm') && new DOMMatrix(getComputedStyle(card).transform).a === 1.05, color: getComputedStyle(found).backgroundColor, isCut: c.left < b.left || (isAtTop && c.top < b.top), id: found.dataset.setting, text: found.innerText, inputs: [...found.querySelectorAll('input, label')].map(i => i.innerText || i.placeholder).join('\n'), isVisible: a.top >= b.top - 1 && (a.bottom <= b.bottom + 1 || a.top <= b.top + 20), path: location.pathname.split('/').pop() }
    })
    if (name) await picture(page, name)
    await page.evaluate(() => document.getAnimations().filter(a => a.playState === 'paused').forEach(a => a.play()))
    return result
  }
  return { ...t, input, options, search, shown }
}

;(async () => {
  // Every setting on every page
  let t = await open('en', everything)
  const where = () => t.page.evaluate(() => ['#app-settings-find', '#app-settings-security_tour', '#navbar-panel_tour'].map(s => Math.round(document.querySelector(s).getBoundingClientRect().top)))
  const before = await where()
  const list = await t.search('')
  const ids = [], wrong = []
  for (let i = 0; i < list.length; i++) {
    await t.input.click()
    await t.options.nth(i).click()
    const got = await t.shown()
    const title = list[i][0].toLowerCase()
    if (!got || !got.isVisible || !got.scaled || got.isCut || got.color !== 'rgb(254, 240, 138)' || !(got.text + got.inputs).toLowerCase().includes(title)) wrong.push([list[i][0], got && got.id, got && [got.isVisible, got.scaled, got.isCut, got.color]])
    if (got) ids.push(`${got.path}/${got.id}`)
  }
  check('each of them is highlighted with its card and can be seen', wrong, [])
  check('each of them has its own place', ids.length - new Set(ids).size, 0)
  check('nothing else has moved', await where(), before)
  // Cards with a title that are not in the list
  const missing = []
  for (const path of ['history', 'collections', 'preferences', 'backup-restore', 'security']) {
    await t.page.evaluate(p => { history.pushState({}, '', `/app-settings/${p}`); dispatchEvent(new PopStateEvent('popstate', { state: {} })) }, path)
    await t.page.waitForTimeout(900)
    // Not the collections themselves, which have no name of a setting
    missing.push(...(await t.page.evaluate(([p, known]) => [...document.querySelectorAll('[data-setting], .simplebar-content h3')].filter(e => e.dataset.setting ? !known.includes(`${p}/${e.dataset.setting}`) : !e.closest('[data-setting]') && !(p === 'collections' && e.innerText.startsWith('Test'))).map(e => `${p}/${e.dataset.setting ?? e.innerText}`), [path, ids])))
  }
  check(`no card is missing in the list of ${list.length}`, missing, [])

  // The look
  const field = await t.page.locator('#app-settings-find').evaluate(e => { const a = e.parentElement.getBoundingClientRect(); return [Math.round(a.width), Math.round(document.querySelector('#app-settings-security_tour > *').getBoundingClientRect().right - 20 - a.right)] })
  check('the field is small and ends where the pages below it end', field, [230, 0])
  await t.search(''); await picture(t.page, 'list')
  await t.search('keep'); await picture(t.page, 'words')
  await t.page.keyboard.press('Enter'); await t.shown()
  await t.page.waitForTimeout(2000)
  check('nothing stays highlighted', await t.page.locator('.pulse-setting, .scale-setting').count(), 0)
  await t.page.emulateMedia({ reducedMotion: 'reduce' })
  await t.search('application auto start'); await t.page.keyboard.press('Enter')
  const still = await t.shown(); await t.page.waitForTimeout(2000)
  check('with reduced motion it is only yellow', [still.id, still.scaled, still.color, await t.page.locator('.pulse-setting, .scale-setting').count()], ['Application Auto Start', false, 'rgb(254, 240, 138)', 0])
  await t.page.emulateMedia({ reducedMotion: null })
  await t.search('application auto start'); await t.page.keyboard.press('Enter'); await t.shown('card')
  await t.search('starred items'); await t.page.keyboard.press('Enter'); await t.shown('row')

  // Searching
  const first = async text => (await t.search(text))[0]
  check('a title first', await first('hotkeys'), ['Global System OS Hotkeys'])
  check('part of a title, and the card it is in', await first('pinned items'), ['Keep Pinned Items', 'Keep Items on Clear'])
  check('a word from a description', (await first('joplin'))[0], 'Skip a Second Copy of the Same Text')
  check('another word for it', [(await first('telemetry'))[0], (await first('system theme'))[0], (await first('autostart'))[0]], ['Usage statistics', 'Application UI Color Theme', 'Application Auto Start'])
  check('signs do not matter', (await first('auto-start'))[0], 'Application Auto Start')
  check('a special copy operation', (await first('base64'))[0], 'Special Copy/Paste Operations')
  check('only for a Mac', (await t.search('dock icon')).length, 0)
  check('nothing found', [(await t.search('qwertz')).length, await t.page.getByText('No settings found').isVisible()], [0, true])

  // Keyboard
  await t.search('keep'); await t.page.keyboard.press('ArrowDown')
  const second = await t.page.locator('[role=option][aria-selected=true]').innerText()
  await t.page.keyboard.press('Enter')
  check('Down and Enter: the second one', second.split('\n')[0] === (await t.shown()).id, true)
  await t.page.keyboard.press('Tab')
  check('the next Tab goes to its switch', await t.page.evaluate(title => document.activeElement.getAttribute('role') === 'switch' && document.activeElement.closest('[data-setting]').dataset.setting === title, second.split('\n')[0]), true)
  await t.input.click(); await t.page.keyboard.press('Escape'); await t.page.waitForTimeout(300)
  check('Escape closes the list', [await t.options.count(), await t.input.inputValue()], [0, 'keep'])
  await t.page.keyboard.press('Escape')
  check('Escape again empties it', await t.input.inputValue(), '')
  await t.input.click(); await t.page.mouse.click(1000, 600); await t.page.waitForTimeout(300)
  check('a click next to it closes it', await t.options.count(), 0)
  await t.browser.close()

  // Settings that are hidden by another one
  t = await open('en', { isHistoryEnabled: bool(false) })
  check('off: says what to turn on first', (await t.search('trim spaces'))[0], ['Auto-Trim Spaces on Capture', 'Turn on “Capture History” first'])
  await t.page.keyboard.press('Enter')
  check('off: goes to that one', (await t.shown())?.id, 'Capture History')
  await t.browser.close()

  // Escape hides the window, but not while something is searched
  t = await open('en', { isEscapeHidesWindow: bool(true) })
  const hidden = () => t.page.evaluate(() => window.__calls.splice(0).filter(c => c.startsWith('hide_window:')).length)
  await t.search('keep'); await hidden()
  const hides = []
  for (let i = 0; i < 3; i++) { await t.page.keyboard.press('Escape'); await t.page.waitForTimeout(350); hides.push(await hidden()) }
  check('Escape: the list, the text, and then the window', hides, [0, 0, 1])
  await t.browser.close()

  // Other languages
  for (const [language, own, english] of [['ru', 'корзин|тема|горячие', 'theme'], ['de', 'farbschema|thema|design', 'theme'], ['tr', 'tema', 'theme'], ['zhCN', '主题', 'theme'], ['fr', 'theme', 'color theme']]) {
    t = await open(language)
    const want = 'Application UI Color Theme'
    const go = async text => { if (!(await t.search(text)).length) return null; await t.page.keyboard.press('Enter'); return (await t.shown())?.id }
    const results = []
    for (const word of own.split('|')) results.push(await go(word))
    check(`${language}: own language (${own})`, results.includes(want), true)
    check(`${language}: English`, await go(english), want)
    await t.browser.close()
  }

  t = await open('en', {}, { mac: true })
  check('Mac: the Dock icon, but not the tray of Windows', [(await t.search('dock icon')).map(o => o[0]), (await t.search('tray icon behavior')).length], [['Hide the App Dock Icon'], 0])
  await t.page.keyboard.press('Escape'); await t.search('dock icon'); await t.page.keyboard.press('Enter')
  check('Mac: goes to it', (await t.shown())?.id, 'Hide the App Dock Icon')
  await t.browser.close()

  console.log(`${pass} of ${all} passed`)
  process.exit(pass === all ? 0 : 1)
})().catch(e => { console.log('ERROR', String(e).slice(0, 900)); process.exit(1) })

// The regular tours, with what was added to them for 0.8.0
// PICTURES=<folder> also saves a picture of each step, and LANGUAGE=<code> goes through them in another language
const path = require('node:path')
const { start } = require('./clips.cjs')
let pass = 0, all = 0
const check = (name, got, want) => { all++; const ok = JSON.stringify(got) === JSON.stringify(want); if (ok) pass++; console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}: ${JSON.stringify(got)}${ok ? '' : `   expected: ${JSON.stringify(want)}`}`) }
const DONE = 'HISTORY_PANEL_TOUR,MENU_TOUR,DASHBOARD_CLIPS_TOUR,NAVBAR_TOUR,SETTINGS_TOUR,WHATS_NEW_0_8_1_TOUR'

// name, its place in the Help menu after "What's New", the number of its steps, and the ones that are new or say more
const TOURS = [
  ['history', 1, 6, { '#history-find_tour': /Ctrl\+F/, '#tabs-history_tour': /User Preferences/ }],
  ['navbar', 4, 9, { '#navbar-toggle-history-split': /until you join them/ }],
  // In a short window in German, the menu of the settings scrolls
  ['settings, short', 5, 7, {}, { width: 800, height: 620 }, 'de'],
  ['settings', 5, 7, { '#app-settings-find_tour': /find any setting/, '#app-settings-history_tour': /limit how many items/, '#app-settings-preferences_tour': /Compact Window.*date and time/s, '#app-settings-backup-restore_tour': /only your settings to a file/ }],
]

;(async () => {
  for (const [name, place, count, wanted, viewport = { width: 900, height: 680 }, ownLanguage] of TOURS) {
    const language = ownLanguage ?? process.env.LANGUAGE ?? 'en'
    // Also when the items of the navigation bar are only shown on hover
    const t = await start(false, { settings: { appToursSkippedList: { valueText: DONE }, userSelectedLanguage: { valueText: language }, isShowNavBarItemsOnHoverOnly: { valueBool: name === 'navbar' }, isBottomBarHidden: { valueBool: true } }, viewport })
    const { page } = t
    const help = page.locator('#navbar-help_tour')
    await help.hover(); await help.click(); await page.waitForTimeout(600)
    await page.locator('[role=menu] [aria-haspopup]').first().hover(); await page.waitForTimeout(700)
    await page.locator('[role=menu]').last().locator('[role=menuitem]').nth(place).focus()
    await page.keyboard.press('Enter'); await page.mouse.move(450, 400); await page.waitForTimeout(2200)
    if (name === 'settings') {
      const r = await page.locator('#app-settings-find').boundingBox()
      await page.mouse.click(r.x + r.width / 2, r.y + r.height / 2); await page.waitForTimeout(300)
      check('settings: a click on the search does not give it the focus', await page.evaluate(() => document.activeElement.id), '')
    }
    const seen = []
    for (let i = 0; i < count + 2; i++) {
      const now = await page.evaluate(() => {
        const p = document.querySelector('#boarding-popover-item'), e = document.querySelector('.boarding-highlighted-element:not(button.fixed)')
        if (!p || !e || getComputedStyle(p).display === 'none') return null
        const r = p.getBoundingClientRect(), b = e.getBoundingClientRect(); let o = 1
        // The handle between the panels is only visible under the mouse
        const isHandle = /resize|separator|gutter|sash/i.test(`${e.id} ${e.className} ${e.getAttribute('role')}`)
        for (let x = e; x; x = x.parentElement) o *= getComputedStyle(x).opacity
        // Not cut off by a part of the page that scrolls
        for (let x = e.parentElement; x; x = x.parentElement) {
          if (x.scrollHeight <= x.clientHeight + 1 || !/(auto|scroll|hidden)/.test(getComputedStyle(x).overflowY)) continue
          const c = x.getBoundingClientRect()
          if (b.top < c.top - 1 || b.bottom > c.bottom + 1) o = 0
        }
        return { id: `#${e.id}`, text: p.innerText, isShown: (o > 0.9 || isHandle) && b.width > 0 && b.height > 0 && b.left < innerWidth && b.right > 0 && b.top < innerHeight && b.bottom > 0 && r.left >= -1 && r.top >= -1 && r.right <= innerWidth + 1 && r.bottom <= innerHeight + 1 }
      })
      if (!now || seen.some(s => s.text === now.text)) break
      seen.push(now)
      if (process.env.PICTURES) await page.screenshot({ path: path.join(process.env.PICTURES, `tour-${name}-${language}-${i + 1}.png`) })
      await page.locator('.boarding-next-btn').click(); await page.waitForTimeout(1000)
    }
    check(`${name}: all steps are in the window`, seen.map(s => s.isShown), Array(count).fill(true))
    if (language === 'en' && !ownLanguage) for (const [id, text] of Object.entries(wanted)) check(`${name}: ${id}`, text.test(seen.find(s => s.id === id)?.text ?? ''), true)
    if (name === 'settings') {
      // Again, and Escape after a click on the search
      await page.locator('.boarding-next-btn').click({ timeout: 800 }).catch(() => {}); await page.waitForTimeout(800)
      await page.evaluate(() => { history.pushState({}, '', '/app-settings/history'); dispatchEvent(new PopStateEvent('popstate', { state: {} })) }); await page.waitForTimeout(1200)
      await help.click(); await page.waitForTimeout(600)
      await page.locator('[role=menu] [aria-haspopup]').first().hover(); await page.waitForTimeout(700)
      await page.locator('[role=menu]').last().locator('[role=menuitem]').nth(place).focus(); await page.keyboard.press('Enter'); await page.waitForTimeout(2200)
      const r = await page.locator('#app-settings-find').boundingBox()
      const isOpen = () => page.locator('#boarding-popover-item').isVisible()
      const before = await isOpen()
      await page.mouse.click(r.x + r.width / 2, r.y + r.height / 2); await page.keyboard.press('Escape'); await page.waitForTimeout(900)
      check('settings: Escape after that click ends the tour', [before, await isOpen()], [true, false])
      await page.locator('#app-settings-find').click(); await page.keyboard.type('date'); await page.waitForTimeout(500)
      check('settings: and then the search works', (await page.getByRole('option').count()) > 0, true)
    }
    await t.browser.close()
  }
  console.log(`${pass} of ${all} passed`)
  process.exit(pass === all ? 0 : 1)
})().catch(e => { console.log('ERROR', String(e).slice(0, 500)); process.exit(1) })

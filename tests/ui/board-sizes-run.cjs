// The sizes of the boards: a saved layout that does not fill the group is not used, the pinned board
// can be resized to any size, and User Preferences > Board Sizes Reset removes the saved sizes
const { chromium, fakeTauri } = require('./harness.cjs')
const { extraInit } = require('./clips.cjs')
const tauri2 = require('./tauri2.cjs')
const URL = process.env.QP_URL
let pass = 0, all = 0
const check = (name, got, want) => { all++; const ok = JSON.stringify(got) === JSON.stringify(want); if (ok) pass++; console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}: ${JSON.stringify(got)}${ok ? '' : `   expected: ${JSON.stringify(want)}`}`) }

async function open(saved, path = '/history', pinned = 1) {
  const browser = await chromium.launch({ channel: 'chrome', headless: true })
  const page = await (await browser.newContext({ viewport: { width: 1105, height: 710 } })).newPage()
  page.on('pageerror', e => console.log('   page error:', String(e).slice(0, 200)))
  await page.addInitScript(fakeTauri, { total: 20, pinned, autoUpdate: true })
  await page.addInitScript(() => { window.__TAURI_METADATA__ = { __windows: [{ label: 'main' }], __currentWindow: { label: 'main' } } })
  await page.addInitScript(extraInit, { multiple: false, noPinned: pinned === 0, settings: { appToursSkippedList: { valueText: 'all' }, appToursCompletedList: { valueText: 'WHATS_NEW_0_8_1_TOUR' } } })
  await page.addInitScript(tauri2.shim, tauri2.options())
  // Only before the first load, as the sizes a user had
  await page.addInitScript(saved => {
    if (sessionStorage.getItem('seeded')) return
    for (const [key, value] of Object.entries(saved)) localStorage.setItem(key, value)
    sessionStorage.setItem('seeded', '1')
  }, saved)
  await page.goto(URL + path)
  await page.waitForTimeout(3500)
  return { browser, page }
}

const pinnedHeight = page => page.evaluate(() => Math.round(document.querySelector('[data-panel-id="pinned-clips"]')?.getBoundingClientRect().height ?? -1))

// Down by `dy` on the handle below the pinned board, away from the messages on the right
async function dragHandle(page, dy) {
  const box = await page.locator('[data-panel-id="pinned-clips"] + [data-panel-resize-handle-id]').boundingBox()
  const x = box.x + 100, y = box.y + box.height / 2
  await page.mouse.move(x, y); await page.mouse.down()
  await page.mouse.move(x, y + dy, { steps: 5 }); await page.waitForTimeout(200)
  const height = await pinnedHeight(page)
  await page.mouse.up(); await page.waitForTimeout(400)
  return height
}

const layout = sizes => ({ 'PanelGroup:sizes:ClipsDashboard': JSON.stringify({ '1:4,2:10': sizes }) })

;(async () => {
  // Saved layouts: broken ones give the default (12 / 88), a valid one is kept
  for (const [sizes, want] of [[[4, 10], '12 / 88'], [[null, null], '12 / 88'], [[50, 60], '12 / 88'], [[2, 98], '4 / 96'], [[20, 80], '20 / 80']]) {
    const { browser, page } = await open(layout(sizes))
    const used = await page.evaluate(() => [...document.querySelectorAll('[data-panel-id="pinned-clips"], [data-panel-id="boards"]')].map(p => p.style.flex.split(' ')[0]).join(' / '))
    const before = await pinnedHeight(page)
    const after = await dragHandle(page, 30)
    const stored = await page.evaluate(() => Object.values(JSON.parse(localStorage.getItem('PanelGroup:sizes:ClipsDashboard'))).flat())
    check(`saved ${JSON.stringify(sizes)}: used, resized by a drag, and saved filling the group`, [used, after > before, Math.round(stored.reduce((a, b) => a + b, 0))], [want, true, 100])
    await browser.close()
  }

  // The pinned board takes any size between its smallest and largest, also without pinned clips
  for (const pinned of [0, 1]) {
    const { browser, page } = await open({}, '/history', pinned)
    const clips = await page.locator('[data-panel-id="pinned-clips"]').getByText(/^clip2[12]$/).count()
    check(`${pinned} pinned: the pinned board has ${pinned ? 'its clips' : 'no clips'}`, clips > 0, pinned > 0)
    const sizes = []
    for (const dy of [20, 20, -60]) sizes.push(await dragHandle(page, dy))
    check(`${pinned} pinned: the pinned board follows the mouse in small steps`, [sizes[0] > 95 && sizes[0] < 130, sizes[1] > sizes[0], sizes[2] < sizes[1] && sizes[2] > 0], [true, true, true])
    await browser.close()
  }

  // The button in User Preferences
  {
    const { browser, page } = await open({ ...layout([4, 10]), 'PanelGroup:sizes:t1-panel-group-0': JSON.stringify({ '1:6,2:6': [30, 70] }), 'app-main-panel': '350px' }, '/app-settings/preferences')
    const keys = () => page.evaluate(() => Object.keys(localStorage).filter(k => k.startsWith('PanelGroup:') || k === 'app-main-panel').sort())
    const button = page.getByRole('button', { name: 'Reset Board Sizes to Default' })
    await button.scrollIntoViewIfNeeded(); await button.click(); await page.waitForTimeout(500)
    check('reset: the sizes of the boards are removed, the width of the history stays', await keys(), ['app-main-panel'])
    check('reset: says so', await page.getByText('The boards have their default sizes again').count() > 0, true)
    await page.evaluate(() => { history.pushState({}, '', '/history'); dispatchEvent(new PopStateEvent('popstate')) })
    await page.waitForTimeout(2500)
    const before = await pinnedHeight(page)
    check('reset: back on the boards, the pinned board has its default size and can be resized', [before, (await dragHandle(page, 40)) > before], [95, true])
    await browser.close()
  }

  console.log(`${pass} of ${all} passed`)
  process.exit(pass === all ? 0 : 1)
})()

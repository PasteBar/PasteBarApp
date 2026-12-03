// The question before deleting: as it always was, without double clicks, and not at all for the history
const { start } = require('./clips.cjs')
let pass = 0, all = 0
const check = (name, got, want) => { all++; const ok = JSON.stringify(got) === JSON.stringify(want); if (ok) pass++; console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}: ${JSON.stringify(got)}${ok ? '' : `   expected: ${JSON.stringify(want)}`}`) }

const deleted = page => page.evaluate(() => {
  const ids = window.__calls.filter(c => /^delete_/.test(c)).map(c => { const a = JSON.parse(c.slice(c.indexOf(':') + 1)); return [a.historyIds ?? a.itemIds ?? a.itemId].flat().join('+') })
  window.__calls.length = 0
  return ids
})
const open = async (page, name) => {
  await page.keyboard.press('Escape')
  await page.waitForTimeout(150)
  const b = await page.getByText(name, { exact: true }).first().boundingBox()
  await page.mouse.move(b.x + 5, b.y + b.height / 2, { steps: 3 })
  await page.waitForTimeout(200)
  await page.mouse.click(b.x + 8, b.y + b.height / 2, { button: 'right' })
  await page.waitForTimeout(400)
}
// Clicks at the same place, where the question appears too
const clicks = async (page, item, pauses) => {
  const b = await page.getByRole('menuitem', { name: item }).first().boundingBox()
  await page.mouse.move(b.x + 20, b.y + b.height / 2, { steps: 3 })
  await page.mouse.click(b.x + 20, b.y + b.height / 2)
  for (const pause of pauses) { await page.waitForTimeout(pause); await page.mouse.click(b.x + 20, b.y + b.height / 2) }
  await page.waitForTimeout(500)
}
const asks = page => page.getByText('Click to Confirm').count()
const hold = async (page, key, repeats) => {
  await page.keyboard.down(key)
  await page.waitForTimeout(700)
  for (let i = 0; i < repeats; i++) { await page.keyboard.down(key); await page.waitForTimeout(60) }
  await page.keyboard.up(key)
  await page.waitForTimeout(400)
}

async function run(choice) {
  const t = await start(false, { settings: choice === null ? {} : { deleteConfirmation: { valueText: choice } } })
  const { page } = t
  const is = name => `${choice ?? 'nothing saved'}: ${name}`
  const safe = choice === 'askSafely' || choice === 'doNotAsk'
  const direct = choice === 'doNotAsk'
  await deleted(page)

  await open(page, 'item 1 text')
  await clicks(page, /^Delete/, [])
  check(is('history menu, one click'), [await deleted(page), direct ? 0 : await asks(page)], [direct ? ['h1'] : [], direct ? 0 : 1])
  if (!direct) {
    await page.waitForTimeout(700)
    await page.getByText('Click to Confirm').click()
    await page.waitForTimeout(400)
    check(is('history menu, second click later'), await deleted(page), ['h1'])
  }
  await page.waitForTimeout(3200)

  await open(page, 'item 2 text')
  await clicks(page, /^Delete/, [120])
  const double = await deleted(page)
  check(is('history menu, double click'), [...new Set(double)], choice === 'askSafely' ? [] : ['h2'])
  await page.waitForTimeout(3200)

  await open(page, 'clip11')
  await clicks(page, 'Delete Clip', [120])
  check(is('clip menu, double click'), await deleted(page), safe ? [] : ['clip11'])
  await page.waitForTimeout(3200)
  await open(page, 'clip11')
  await clicks(page, 'Delete Clip', [900])
  check(is('clip menu, second click later'), await deleted(page), ['clip11'])
  await page.waitForTimeout(3200)

  // The Delete key on the selected item of the history
  await page.keyboard.press('Escape')
  await page.mouse.move(700, 880)
  await page.keyboard.press('ArrowDown')
  await page.waitForTimeout(300)
  await hold(page, 'Delete', 4)
  const held = await deleted(page)
  check(is('holding the Delete key'), choice === null || choice === 'ask' ? held.length >= 1 : held.length, choice === null || choice === 'ask' ? true : direct ? 1 : 0)
  await page.waitForTimeout(3200)
  await page.keyboard.press('Delete')
  await page.waitForTimeout(900)
  await page.keyboard.press('Delete')
  await page.waitForTimeout(500)
  const twice = await deleted(page)
  check(is('Delete key, and again later'), [twice.length, new Set(twice).size], direct ? [2, 2] : [1, 1])

  if (direct) {
    for (const n of [6, 7]) await page.getByText(`item ${n} text`, { exact: true }).first().click({ modifiers: ['Control'] })
    await page.evaluate(() => { const d = document.createElement('div'); d.setAttribute('role', 'dialog'); d.id = 'made-up'; document.body.append(d) })
    await page.keyboard.press('Delete')
    await page.waitForTimeout(400)
    check(is('Delete key behind a dialog'), await deleted(page), [])
    await page.evaluate(() => document.getElementById('made-up').remove())
    await page.keyboard.press('Delete')
    await page.waitForTimeout(400)
    check(is('Delete key with two selected items'), await deleted(page), ['h6+h7'])
  }

  if (choice === 'askSafely') {
    await page.waitForTimeout(3200)
    for (const n of [4, 5]) await page.getByText(`item ${n} text`, { exact: true }).first().click({ modifiers: ['Control'] })
    await page.waitForTimeout(300)
    await page.keyboard.press('Delete'); await page.waitForTimeout(100); await page.keyboard.press('Delete'); await page.waitForTimeout(400)
    check(is('two selected items, Delete twice quickly'), await deleted(page), [])
    await page.waitForTimeout(700); await page.keyboard.press('Delete'); await page.waitForTimeout(500)
    check(is('and once more later'), await deleted(page), ['h4+h5'])
  }
  await t.browser.close()
}

async function settings() {
  const t = await start(false)
  const { page } = t
  const go = path => page.evaluate(to => { history.pushState({}, '', to); dispatchEvent(new PopStateEvent('popstate', { state: {} })) }, path)
  await go('/app-settings/preferences')
  await page.waitForTimeout(1200)
  const choice = page.getByRole('combobox', { name: 'Question before deleting' })
  check('settings: off by default', await choice.innerText(), 'Ask, and confirm with a second click')
  await choice.scrollIntoViewIfNeeded()
  if (process.env.SHOT) await page.screenshot({ path: process.env.SHOT })
  await choice.click()
  await page.getByRole('option', { name: 'Ask, and ignore double clicks' }).click()
  await page.waitForTimeout(400)
  check('settings: saved', await page.evaluate(() => window.__saved.deleteConfirmation), 'askSafely')
  await go('/history')
  await page.waitForTimeout(1200)
  await deleted(page)
  await open(page, 'item 1 text')
  await clicks(page, /^Delete/, [120])
  check('settings: works at once', await deleted(page), [])
  await page.evaluate(() => window.__emit('settings-store-sync', { setting: 'deleteConfirmation', value: 'doNotAsk' }, 'history'))
  await page.waitForTimeout(3300)
  await open(page, 'item 2 text')
  await clicks(page, /^Delete/, [])
  check('settings: changed in another window', await deleted(page), ['h2'])
  await t.browser.close()
}

;(async () => {
  for (const choice of [null, 'ask', 'askSafely', 'doNotAsk']) await run(choice)
  await settings()
  console.log(`${pass} of ${all} passed`)
  process.exit(pass === all ? 0 : 1)
})().catch(e => { console.log('ERROR', String(e).slice(0, 700)); process.exit(1) })

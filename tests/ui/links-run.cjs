// Links in Quick Paste: a click opens them, or only selects and pastes the item when the setting is on
const { open } = require('./harness.cjs')
let pass = 0, all = 0
const check = (name, got, want) => { all++; const ok = JSON.stringify(got) === JSON.stringify(want); if (ok) pass++; console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}: ${JSON.stringify(got)}${ok ? '' : `   expected: ${JSON.stringify(want)}`}`) }

const link = (value, more) => ({ value, valuePreview: value, links: JSON.stringify([value]), isLink: true, isText: false, ...more })
const first = [
  {},
  link('https://example.org/card', { linkMetadata: { historyId: 'h2', linkTitle: 'A card title', linkDescription: 'About it', linkUrl: 'https://example.org/card', linkDomain: 'example.org' } }),
  link('https://example.com/page'),
  link('anna@example.com'),
]
const links = { link: 'https://example.com/page', email: 'anna@example.com', 'card title': 'A card title', 'card address': 'example.org' }

// Without it, the page asks for link cards again and again, because the made-up backend has none
const noCards = { isAutoGenerateLinkCardsEnabled: { valueBool: false } }

const done = page => page.evaluate(() => {
  const calls = window.__calls.splice(0)
  return [
    ...window.__plugin.splice(0).filter(c => c.cmd === 'plugin:opener|open_url').map(() => 'opened'),
    ...calls.filter(c => /copy|paste/i.test(c.split(':')[0]) && /istoryId/.test(c)).map(() => 'pasted'),
  ]
})
const selected = page => page.evaluate(() => document.querySelector('.history-item[aria-selected=true]')?.textContent ?? '')

async function run(isOn, isSingleClick) {
  const saved = { ...noCards, isQuickPastePlainLinks: { valueBool: isOn }, isSingleClickToCopyPasteQuickWindow: { valueBool: isSingleClick } }
  for (const [name, text] of Object.entries(links)) {
    const is = what => `${isOn ? 'on' : 'off'}, ${isSingleClick ? 'single' : 'double'} click pastes: ${name}, ${what}`
    const { browser, page } = await open({ total: 30, first, saved: isOn ? saved : { ...saved, isQuickPastePlainLinks: undefined } })
    await done(page)
    let at = await page.getByText(text, { exact: true }).first().boundingBox()
    await page.mouse.click(at.x + 10, at.y + at.height / 2)
    await page.waitForTimeout(400)
    check(is('click'), await done(page), isSingleClick ? [...(isOn ? [] : ['opened']), 'pasted'] : [])
    if (!isSingleClick) {
      check(is('click selects the item'), (await selected(page)).includes(text), true)
      await page.waitForTimeout(600)
      at = await page.getByText(text, { exact: true }).first().boundingBox()
      await page.mouse.click(at.x + 10, at.y + at.height / 2)
      await page.waitForTimeout(400)
      check(is('click on the selected item'), await done(page), isOn ? [] : ['opened'])
    }
    await browser.close()
    if (!isOn) continue

    const again = await open({ total: 30, first, saved })
    await done(again.page)
    // Holding Ctrl shows the numbers of the items, and moves the texts
    await again.page.keyboard.down('Control')
    await again.page.waitForTimeout(300)
    let box = await again.page.getByText(text, { exact: true }).first().boundingBox()
    await again.page.mouse.click(box.x + 10, box.y + box.height / 2)
    await again.page.keyboard.up('Control')
    await again.page.waitForTimeout(600)
    check(is('Ctrl+click'), await done(again.page), ['opened'])
    if (!isSingleClick) {
      // Selects it, so that the list does not move between the two clicks
      box = await again.page.getByText(text, { exact: true }).first().boundingBox()
      await again.page.mouse.click(box.x + 10, box.y + box.height / 2)
      await again.page.waitForTimeout(800)
      box = await again.page.getByText(text, { exact: true }).first().boundingBox()
      await again.page.mouse.dblclick(box.x + 10, box.y + box.height / 2)
      await again.page.waitForTimeout(500)
      check(is('double click'), await done(again.page), ['pasted'])
    }
    await again.browser.close()
  }
}

async function look() {
  for (const isOn of [false, true]) {
    const { browser, page } = await open({ total: 30, first, saved: { ...noCards, ...(isOn ? { isQuickPastePlainLinks: { valueBool: true } } : {}) } })
    const style = await page.getByText('https://example.com/page', { exact: true }).first().evaluate(e => { const c = getComputedStyle(e); return [c.textDecorationLine, c.color === getComputedStyle(e.parentElement).color] })
    check(`${isOn ? 'on' : 'off'}: a link looks like ${isOn ? 'text' : 'a link'}`, style, isOn ? ['none', true] : ['underline', false])
    const looks = () => Promise.all(['https://example.com/page', 'anna@example.com', 'A card title', 'example.org'].map(text => page.getByText(text, { exact: true }).first().evaluate(e => { const c = getComputedStyle(e); return c.textDecorationLine === 'underline' && c.color === 'rgb(29, 78, 216)' })))
    const before = await looks()
    await page.keyboard.down('Control'); await page.waitForTimeout(300)
    check(`${isOn ? 'on' : 'off'}: holding Ctrl`, await looks(), isOn ? [true, true, true, true] : before)
    if (process.env.SHOT) await page.screenshot({ path: `${process.env.SHOT}-${isOn ? 'on' : 'off'}-ctrl.png` })
    await page.keyboard.up('Control'); await page.waitForTimeout(300)
    check(`${isOn ? 'on' : 'off'}: Ctrl released`, await looks(), before)
    await page.keyboard.down('Control'); await page.evaluate(() => window.dispatchEvent(new Event('blur'))); await page.waitForTimeout(300)
    check(`${isOn ? 'on' : 'off'}: another window while Ctrl is held`, await looks(), before)
    await page.keyboard.up('Control')
    if (process.env.SHOT) {
      await page.screenshot({ path: `${process.env.SHOT}-${isOn ? 'on' : 'off'}.png` })
      await page.evaluate(() => document.documentElement.classList.add('dark'))
      await page.waitForTimeout(400)
      await page.screenshot({ path: `${process.env.SHOT}-${isOn ? 'on' : 'off'}-dark.png` })
    }
    await browser.close()
  }
}

;(async () => {
  for (const isOn of [false, true]) for (const isSingleClick of [false, true]) await run(isOn, isSingleClick)
  await look()
  console.log(`${pass} of ${all} passed`)
  process.exit(pass === all ? 0 : 1)
})().catch(e => { console.log('ERROR', String(e).slice(0, 700)); process.exit(1) })

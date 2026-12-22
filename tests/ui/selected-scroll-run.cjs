// The selected item of the history follows the keys, and lets the mouse scroll away from it
const { start } = require('./clips.cjs')
let pass = 0, all = 0
const check = (name, ok, detail) => { all++; if (ok) pass++; console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}: ${JSON.stringify(detail)}`) }

async function open() {
  const t = await start(false, { history: { total: 300 }, viewport: { width: 1200, height: 700 } })
  const { page } = t
  const wait = ms => page.waitForTimeout(ms)
  const press = async (key, times = 1) => { for (let i = 0; i < times; i++) { await page.keyboard.press(key); await wait(60) } await wait(500) }
  const state = () => page.evaluate(() => {
    const list = [...document.querySelectorAll('#history-list_tour div')].find(e => /auto|scroll/.test(e.style.overflow) && e.scrollHeight > e.clientHeight)
    const row = list.querySelector('[role=option][aria-selected=true]')
    const b = list.getBoundingClientRect(), r = row?.getBoundingClientRect()
    return { top: Math.round(list.scrollTop), item: Number(row?.innerText.match(/item (\d+)/)?.[1]) || null, visible: Boolean(r) && r.top >= b.top - 2 && r.bottom <= b.bottom + 2 }
  })
  const box = await page.locator('#history-list_tour').boundingBox()
  const wheel = async (dy, times = 1) => { await page.mouse.move(box.x + 120, box.y + 250); for (let i = 0; i < times; i++) { await page.mouse.wheel(0, dy); await wait(40) } }
  // Drags the slider of the scrollbar, and holds it still for a moment before it lets go
  const drag = async dy => {
    await wheel(1); await wait(100)
    const s = await page.locator('#side-panel_tour .simplebar-vertical .simplebar-scrollbar').first().boundingBox()
    const x = s.x + s.width / 2, y = s.y + s.height / 2
    await page.mouse.move(x, y); await page.mouse.down()
    for (let i = 1; i <= 10; i++) { await page.mouse.move(x, y + (dy * i) / 10); await wait(30) }
    const moved = await state(); await wait(600); const held = await state()
    await page.mouse.up(); await wait(900)
    return [moved.top, held.top, (await state()).top]
  }
  const closing = () => new Promise(resolve => setTimeout(resolve, 5000))
  return { ...t, closing, wait, press, state, wheel, drag }
}
const near = (a, b) => Math.abs(a - b) <= 2

const scenarios = {
  async wheel() {
    const t = await open()
    await t.press('ArrowDown', 6)
    const from = await t.state()
    await t.wheel(60, 5); await t.wait(60); const small = await t.state(); await t.wait(1000); const later = await t.state()
    check('1 a short scroll with the wheel stays', small.top > from.top + 200 && near(small.top, later.top), { from, small, later })
    await t.wheel(400, 8); await t.wait(60); const far = await t.state(); await t.wait(1200); const rest = await t.state()
    check('2 a long one, which loads more items, stays', far.top > 2500 && near(far.top, rest.top), { far, rest })
    // The selected row is rendered again on the way
    const tops = []
    for (let i = 0; i < 16; i++) { await t.wheel(-250); await t.wait(180); tops.push((await t.state()).top) }
    check('3 slowly back past the selected item: each step moves by its own size', tops.at(-1) === 0 && tops.every((v, i) => !i || v === 0 || near(tops[i - 1] - v, 250)), tops)
    await t.wheel(400, 6); await t.wait(500)
    const before = await t.state(); await t.page.evaluate(() => window.__mask('h2', true)); await t.wait(900); const after = await t.state()
    check('4 a change in the list does not go back to the selected item', near(before.top, after.top), { before, after })
    await t.press('ArrowDown'); const next = await t.state()
    check('5 then Down shows the next item', next.item === from.item + 1 && next.visible, next)
    await t.wheel(400, 6); await t.wait(400); await t.press('ArrowDown'); await t.wheel(400, 6); await t.wait(400); await t.press('ArrowUp'); const up = await t.state()
    check('6 also for an item that was scrolled away from before', up.item === next.item && up.visible, up)
    await t.press('PageDown', 6); const pd = await t.state(); await t.press('PageUp', 3); const pu = await t.state()
    check('7 Page Down and Page Up are followed', pd.item === up.item + 30 && pd.visible && pu.item === pd.item - 15 && pu.visible, { pd, pu })
    await t.press('Home'); await t.wheel(400, 5); await t.wait(400); const away = await t.state(); await t.press('PageUp'); const top = await t.state()
    check('8 a key that cannot move further shows the selected item again', away.top > 1000 && top.item === 1 && top.visible, { away, top })
    // Chrome sometimes does not answer; it ends with this process
    await Promise.race([t.browser.close(), t.closing()])
  },
  async 'scrollbar'() {
    const t = await open()
    await t.press('ArrowDown', 6)
    const down = await t.drag(200)
    check('9 dragging the scrollbar: stays while it is held and after', down[0] > 500 && near(down[0], down[1]) && near(down[1], down[2]), down)
    const up = await t.drag(-80)
    check('10 also up', up[0] < down[2] - 50 && near(up[0], up[1]) && near(up[1], up[2]), up)
    await t.press('ArrowDown'); const s = await t.state()
    check('11 then Down shows the next item', s.item === 7 && s.visible, s)
    // Chrome sometimes does not answer; it ends with this process
    await Promise.race([t.browser.close(), t.closing()])
  },
}
;(async () => {
  // Each has its own browser
  await Promise.all(Object.entries(scenarios).map(([name, run]) => run().catch(e => check(name, false, String(e).slice(0, 300)))))
  console.log(`${pass}/${all}`)
  process.exit(pass === all ? 0 : 1)
})()

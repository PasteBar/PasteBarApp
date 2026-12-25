// The selected item of the history follows the keys, and lets the mouse scroll away from it
const { start } = require('./clips.cjs')
let pass = 0, all = 0
const check = (name, ok, detail) => { all++; if (ok) pass++; console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}: ${JSON.stringify(detail)}`) }

async function open({ first, settings, autoUpdate = true } = {}) {
  const t = await start(false, { settings, history: { total: 300, first, autoUpdate }, viewport: { width: 1200, height: 700 } })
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
  // Where the rows are in the list, by the minutes above them, and the labels over the list
  const places = () => page.evaluate(() => {
    const tour = document.querySelector('#history-list_tour')
    const top = tour.getBoundingClientRect().top
    const place = e => { const r = e.getBoundingClientRect(); return { top: Math.round(r.top - top), bottom: Math.round(r.bottom - top) } }
    const selected = tour.querySelector('[role=option] [aria-selected=true]')
    return {
      rows: Object.fromEntries([...tour.querySelectorAll('[role=option]')].filter(e => !e.parentElement.closest('[role=option]') && /\d+ minutes? ago/.test(e.innerText)).map(e => [e.innerText.match(/(\d+) minutes? ago/)[1], place(e)])),
      selected: selected && place(selected),
      labels: [...tour.querySelectorAll(':scope > .absolute .text-xs')].filter(e => e.innerText.trim()).map(e => ({ text: e.innerText.trim(), ...place(e) })),
    }
  })
  const closing = () => new Promise(resolve => setTimeout(resolve, 5000))
  return { ...t, closing, places, wait, press, state, wheel, drag }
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
    await t.wheel(400, 5); await t.wait(400); const awayAgain = await t.state(); await t.press('ArrowUp'); const first = await t.state()
    check('8b also Up on the first item, with nothing above it', awayAgain.top > 1000 && !awayAgain.visible && first.item === 1 && first.visible, { awayAgain, first })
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
  // Images are lower in a narrower history, also the ones above the visible rows
  async width() {
    const pixel = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg=='
    const image = { isImage: true, isText: false, value: null, valuePreview: null, imageDataUrl: pixel, imageWidth: 600, imageHeight: 300 }
    const t = await open({ first: Array.from({ length: 60 }, (_, i) => (i % 3 === 1 ? image : undefined)) })
    const resize = async dx => {
      const handle = await t.page.locator('[data-split-view-resize-handle]').first().boundingBox(), x = handle.x + handle.width / 2
      await t.page.mouse.move(x, 300); await t.page.mouse.down(); await t.page.mouse.move(x + dx, 300); await t.page.mouse.up(); await t.wait(700)
    }
    // Then narrower: higher images would push the selected item out, and the list follows it
    await resize(90)
    await t.press('ArrowDown', 26)
    const before = await t.places(); await resize(-90); const after = await t.places()
    const height = (rows, id) => rows[id].bottom - rows[id].top
    const row = Object.keys(before.rows).find(id => before.rows[id].bottom > 2)
    const lower = Object.keys(before.rows).filter(id => Number(id) < Number(row) && after.rows[id] && height(after.rows, id) < height(before.rows, id)).length
    check('12 another width of the history after the keys: the rows stay', lower > 1 && near(before.rows[row].top, after.rows[row]?.top), { row, lower, before: before.rows[row], after: after.rows[row] })
    await Promise.race([t.browser.close(), t.closing()])
  },
  // The preview of an item is cut after 160 characters, which can be many short lines
  async 'many lines'() {
    const many = Array.from({ length: 12 }, (_, i) => `l ${i}`).join('\n')
    const t = await open({ first: Array.from({ length: 300 }, (_, i) => (i % 2 ? { value: many, valuePreview: many } : undefined)) })
    await t.page.evaluate(() => { [...document.querySelectorAll('#history-list_tour div')].find(e => /auto|scroll/.test(e.style.overflow) && e.scrollHeight > e.clientHeight).scrollTop = 4000 }); await t.wait(900)
    const tops = [(await t.state()).top]
    for (let i = 0; i < 10; i++) { await t.wheel(-250); await t.wait(180); tops.push((await t.state()).top) }
    check('13 up through items that were never shown: each step moves by its own size', tops.at(-1) > 0 && tops.every((v, i) => !i || near(tops[i - 1] - v, 250)), tops)
    await Promise.race([t.browser.close(), t.closing()])
  },
  async labels() {
    const createdAt = Date.now() - 3 * 3600e3
    const t = await open({ first: Array.from({ length: 300 }, () => ({ createdAt, updatedAt: createdAt })), settings: { isHistoryEnabled: { valueBool: false } } })
    const covered = async () => { const { selected, labels } = await t.places(); return { labels: labels.length, selected, by: labels.filter(l => l.top < selected.bottom && l.bottom > selected.top) } }
    await t.press('ArrowDown', 40); const down = await covered()
    check('14 Down: the labels at the bottom do not cover the selected item', down.labels === 3 && !down.by.length, down)
    await t.press('ArrowUp', 25); const up = await covered()
    check('15 Up: nor does the label at the top', up.labels === 3 && !up.by.length, up)
    await Promise.race([t.browser.close(), t.closing()])
  },
  // Near the top of the list there is no label with the time, only the one of the new items
  async 'new items'() {
    const createdAt = Date.now() - 3 * 3600e3
    const t = await open({ autoUpdate: false, first: Array.from({ length: 300 }, () => ({ createdAt, updatedAt: createdAt })), settings: { isHistoryAutoUpdateOnCaputureEnabled: { valueBool: false } } })
    await t.press('ArrowDown', 30); await t.page.evaluate(() => window.__capture()); await t.wait(700); await t.press('ArrowUp', 24)
    const { selected, labels } = await t.places(), texts = labels.map(l => l.text)
    check('16 Up near the top: nor does the label of the new items', texts.length === 2 && texts[0].startsWith('+ 1') && !labels.some(l => l.top < selected.bottom && l.bottom > selected.top), { selected, labels })
    await Promise.race([t.browser.close(), t.closing()])
  },
}
;(async () => {
  // Each has its own browser
  await Promise.all(Object.entries(scenarios).map(([name, run]) => run().catch(e => check(name, false, String(e).slice(0, 300)))))
  console.log(`${pass}/${all}`)
  process.exit(pass === all ? 0 : 1)
})()

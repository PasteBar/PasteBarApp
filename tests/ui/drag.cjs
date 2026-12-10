// A board with many long clips, and a hand that drags one of them
const { chromium, fakeTauri } = require('./harness.cjs')
const { extraInit } = require('./clips.cjs')
const tauri2 = require('./tauri2.cjs')
const URL = process.env.QP_URL

// Two boards. The first one has many clips with many lines.
function bigBoard({ count, lines }) {
  const base = window.__TAURI_IPC__
  let clips, tabs
  window.__moves = []
  window.__TAURI_IPC__ = async m => {
    const callback = `_${m.callback}`
    if (m.cmd === 'get_active_collection_with_clips') {
      const real = window[callback]
      window[callback] = data => {
        if (!clips) {
          const find = id => data.clips.find(c => c.itemId === id)
          const value = i => Array.from({ length: lines }, (_, l) => `big${i} line ${l + 1} with some words in it`).join('\n')
          clips = [find('board1'), find('board2'), ...Array.from({ length: count }, (_, i) => ({ ...find('clip11'), itemId: `big${i}`, name: `big${i}`, orderNumber: i, value: value(i) })), find('clip21')]
        }
        tabs ||= data.tabs
        real({ ...data, tabs, clips: JSON.parse(JSON.stringify(clips)) })
      }
    }
    if (m.cmd === 'update_moved_clips_in_collection') {
      window.__moves.push(m.updatedMoveClips)
      for (const moved of m.updatedMoveClips) Object.assign(clips.find(c => c.itemId === moved.itemId), moved)
      return window[callback]('ok')
    }
    if (m.cmd === 'update_tabs') {
      tabs = m.updatedTabs
      return window[callback]('ok')
    }
    return base(m)
  }
}

async function start({ count, lines = 30, multiple = false, slow = 1 }) {
  const browser = await chromium.launch({ channel: 'chrome', headless: true })
  const page = await browser.newPage({ viewport: { width: 1500, height: 900 } })
  page.on('pageerror', e => console.log('   page error:', String(e).slice(0, 200)))
  await page.addInitScript(fakeTauri, { total: 20, pinned: 0, autoUpdate: true })
  await page.addInitScript(() => { window.__TAURI_METADATA__ = { __windows: [{ label: 'main' }], __currentWindow: { label: 'main' } } })
  await page.addInitScript(extraInit, { multiple })
  await page.addInitScript(bigBoard, { count, lines })
  await page.addInitScript(tauri2.shim, tauri2.options())
  await page.goto(URL + '/history')
  await page.waitForTimeout(3500)
  const skip = page.getByText('Skip All Tours')
  if (await skip.count()) await skip.first().click()
  await page.waitForTimeout(600)
  const cdp = await page.context().newCDPSession(page)
  if (slow > 1) await cdp.send('Emulation.setCPUThrottlingRate', { rate: slow })
  return { browser, page, cdp }
}

const rightClick = async (page, name, ...action) => {
  if (name.startsWith('big')) await centre(page, name)
  const box = await page.getByText(name, { exact: true }).first().boundingBox()
  // From outside: the pointer can already be on the target, such as after Skip All Tours, without an enter that React
  // saw (the button it left was removed). Clips and rows take the menu only after their mouseenter
  await page.mouse.move(0, 0)
  await page.mouse.move(box.x + 5, box.y + box.height / 2, { steps: 2 })
  await page.waitForTimeout(300)
  await page.mouse.click(box.x + 8, box.y + box.height / 2, { button: 'right' })
  for (const step of action) {
    const item = page.getByRole('menuitem', { name: step, exact: true }).first()
    await item.waitFor({ timeout: 20000 })
    if (step === action.at(-1)) await item.click()
    else { await item.hover(); await item.press('ArrowRight') }
  }
  await page.waitForTimeout(1500)
}

// The whole tab, or only the board of this clip
const organize = (page, what) => (what === 'tab' ? rightClick(page, 'Tab', 'Organize Layout') : rightClick(page, 'big0', 'Manage ...', 'Organize'))

const centre = (page, name) =>
  page.evaluate(name => {
    const card = [...document.querySelectorAll('.clip_tour')].find(c => c.innerText.trim().split('\n').some(line => line.trim() === name))
    card.scrollIntoView({ block: 'nearest' })
    const box = card.getBoundingClientRect()
    return [box.x + box.width / 2, box.y + 14]
  }, name)

// Moves like a hand: the events come at their time, also when the page is busy
async function drag({ page, cdp }, from, to, { hold = 120, move = 600, end = 1500 } = {}) {
  const [x1, y1] = Array.isArray(from) ? from : await centre(page, from)
  const [x2, y2] = Array.isArray(to) ? to : await centre(page, to)
  await page.mouse.move(x1, y1, { steps: 3 })
  await page.waitForTimeout(400)
  await page.evaluate(() => {
    const log = (window.__drag = { down: 0, started: 0, long: 0, longest: 0, worstFrame: 0 })
    addEventListener('pointerdown', e => (log.down = e.timeStamp), { capture: true, once: true })
    const seen = () => {
      if (!log.started && document.querySelector('.clip_tour.border-dashed')) log.started = performance.now()
    }
    window.__watch?.disconnect()
    window.__watch = new MutationObserver(seen)
    window.__watch.observe(document.body, { subtree: true, childList: true, attributes: true, attributeFilter: ['class'] })
    window.__tasks?.disconnect()
    window.__tasks = new PerformanceObserver(list => list.getEntries().forEach(e => { log.long += e.duration; log.longest = Math.max(log.longest, e.duration) }))
    window.__tasks.observe({ entryTypes: ['longtask'] })
  })
  const sent = []
  const mouse = (type, x, y, buttons) => sent.push(cdp.send('Input.dispatchMouseEvent', { type, x, y, button: 'left', buttons, clickCount: type === 'mouseMoved' ? 0 : 1 }))
  const wait = ms => new Promise(r => setTimeout(r, ms))
  mouse('mousePressed', x1, y1, 1)
  await wait(hold)
  const steps = Math.round(move / 16)
  for (let i = 1; i <= steps; i++) {
    mouse('mouseMoved', x1 + ((x2 - x1) * i) / steps, y1 + ((y2 - y1) * i) / steps, 1)
    await wait(16)
  }
  await wait(end)
  mouse('mouseReleased', x2, y2, 0)
  await Promise.all(sent)
  await page.waitForTimeout(1200)
  return page.evaluate(() => {
    const { down, started, long, longest } = window.__drag
    return { start: started ? Math.round(started - down) : null, busy: Math.round(long), longest: Math.round(longest) }
  })
}

// The names of the clips of a board, as they are on the page
const order = (page, prefix = 'big') =>
  page.evaluate(prefix => [...document.querySelectorAll('.clip_tour')].map(c => c.innerText.trim().split('\n')[0].trim()).filter(n => n.startsWith(prefix)), prefix)

module.exports = { start, organize, drag, order, rightClick, centre }

// node drag.cjs <slow down> <clips ...>: how long a drag takes to start
if (require.main === module) (async () => {
  const [slow = '1', ...counts] = process.argv.slice(2)
  for (const what of ['tab', 'board']) for (const count of counts.length ? counts : ['10', '40', '60', '120']) {
    const t = await start({ count: +count, slow: +slow })
    await organize(t.page, what)
    const result = await drag(t, 'big1', 'big7', { hold: what === 'tab' ? 120 : 700 })
    const moved = (await order(t.page)).indexOf('big1')
    console.log(`${what} ${count.padStart(3)} clips, slowed ${slow}x: starts after ${result.start ?? '(never)'} ms, page busy ${result.busy} ms, longest ${result.longest} ms, big1 is now at ${moved}`)
    await t.browser.close()
  }
})()

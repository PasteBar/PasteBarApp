const { open, state, press } = require('./harness.cjs')

const results = []
const check = (name, ok, detail) => {
  results.push(ok)
  console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}\n      ${JSON.stringify(detail)}`)
}
const same = (actual, expected) => JSON.stringify(actual) === JSON.stringify(expected)
const num = s => Number((s.selected || '').replace('item ', '')) || null

const scenarios = {
  async 'holding Down keeps the selection visible'() {
    const { browser, page } = await open()
    const bad = []
    for (let i = 2; i <= 40; i++) {
      await press(page, 'ArrowDown', 1, 25)
      if (i % 4 === 0) {
        await page.waitForTimeout(120)
        const s = await state(page)
        if (num(s) !== i || !s.visible) bad.push({ expected: i, ...s })
      }
    }
    check('1  Down x39, one by one', bad.length === 0, bad.slice(0, 3))
    await page.waitForTimeout(400)
    await press(page, 'ArrowUp', 5, 40)
    await page.waitForTimeout(300)
    const s = await state(page)
    check('2  then Up x5', num(s) === 35 && s.visible, s)
    await browser.close()
  },
  async 'a copy made elsewhere keeps the selection'() {
    const { browser, page } = await open()
    await press(page, 'ArrowDown', 11)
    await page.waitForTimeout(200)
    const before = await state(page)
    await page.evaluate(() => window.__capture())
    await page.waitForTimeout(500)
    const after = await state(page)
    await page.waitForTimeout(1500)
    const later = await state(page)
    check('3  new copy while item 12 is selected', num(before) === 12 && num(after) === 12 && num(later) === 12 && later.visible, { before, after, later })
    await press(page, 'ArrowDown')
    await page.waitForTimeout(200)
    const s = await state(page)
    check('4  then Down goes to item 13', num(s) === 13 && s.visible, s)
    await browser.close()
  },
  async 'a copy made elsewhere when far down the list'() {
    const { browser, page } = await open()
    await press(page, 'ArrowDown', 69, 45)
    await page.waitForTimeout(500)
    const before = await state(page)
    await page.evaluate(() => window.__capture())
    await page.waitForTimeout(2200)
    const later = await state(page)
    await press(page, 'ArrowUp')
    await page.waitForTimeout(300)
    const s = await state(page)
    check('5  item 70 selected, new copy, then Up goes to item 69', num(before) === 70 && num(s) === 69 && s.visible, { before, later, afterUp: s })
    await browser.close()
  },
  async 'moving right after typing a search'() {
    const { browser, page } = await open()
    await page.keyboard.type('text', { delay: 40 })
    await press(page, 'ArrowDown', 2, 40)
    await page.waitForTimeout(900)
    const s = await state(page)
    // 1, 2, 4: item 3 has several lines and does not contain "text"
    check('6  type a search, Down x2 at once: third result', num(s) === 4, s)
    await press(page, 'ArrowDown', 3, 60)
    await page.evaluate(() => window.__capture())
    await page.waitForTimeout(900)
    const t = await state(page)
    check('7  new copy while searching keeps the result', num(t) === 7 && t.visible, t)
    await browser.close()
  },
  async 'mouse wheel, then keyboard'() {
    const { browser, page } = await open()
    await press(page, 'ArrowDown', 4)
    await page.waitForTimeout(200)
    await page.mouse.move(150, 250)
    await page.mouse.wheel(0, 1500)
    await page.waitForTimeout(700)
    const scrolled = await state(page)
    await press(page, 'ArrowDown')
    await page.waitForTimeout(400)
    const s = await state(page)
    check('8  wheel down, then Down shows item 6', num(s) === 6 && s.visible, { scrolled, s })
    await browser.close()
  },
  async 'scrolling away from the selected item'() {
    const { browser, page } = await open()
    await press(page, 'ArrowDown', 5)
    await page.waitForTimeout(100)
    await page.mouse.move(150, 250)
    const tops = [(await state(page)).scroll]
    // Down, and back past the selected item, whose row is rendered again on the way
    for (const dy of [...Array(8).fill(200), ...Array(10).fill(-200)]) {
      await page.mouse.wheel(0, dy)
      await page.waitForTimeout(120)
      tops.push((await state(page)).scroll)
    }
    const isEven = tops.every((top, i) => !i || top === 0 || Math.abs(Math.abs(top - tops[i - 1]) - 200) <= 2)
    check('8b the wheel right after the keys: each step moves by its own size', isEven && Math.max(...tops) > 1500 && tops.at(-1) === 0, tops)
    await browser.close()
  },
  async 'pinned items'() {
    const { browser, page } = await open({ pinned: 3 })
    const seen = []
    const row = () => page.evaluate(() => (document.querySelector('.history-item[aria-selected=true]')?.textContent.match(/item \d+/) || [''])[0])
    for (const key of ['ArrowUp', 'ArrowUp', 'ArrowUp', 'ArrowUp', 'ArrowDown', 'ArrowDown', 'ArrowDown', 'ArrowDown', 'ArrowUp']) {
      await press(page, key, 1, 250)
      seen.push(await row())
    }
    const expected = ['item 9002', 'item 9001', 'item 9000', 'item 9000', 'item 9001', 'item 9002', 'item 1', 'item 2', 'item 1']
    check('9  Up into the pinned items and back down', JSON.stringify(seen) === JSON.stringify(expected), seen)
    await browser.close()
  },
  async 'a pinned item made Secret in another window'() {
    const { browser, page } = await open({ pinned: 2 })
    await page.waitForTimeout(500)
    await press(page, 'ArrowUp', 1, 300)
    const before = await page.evaluate(() => document.body.innerText.includes('item 9001 text'))
    // Its list is not fetched again yet, here not at all: it is masked at once anyway
    await page.evaluate(() => {
      window.__historyCommands.get_clipboard_history_pinned = () => { throw new Error('not now') }
      window.__emit('history://masked', { historyId: 'h9001', isMasked: true })
    })
    await page.waitForTimeout(500)
    const after = await page.evaluate(() => [document.body.innerText.includes('item 9001 text'), document.body.innerText.includes('item 9000 text')])
    check('14f a pinned item made Secret: masked in the pinned list at once, the other pinned item stays', same([before, ...after], [true, false, true]), [before, ...after])
    await browser.close()
  },
  async 'pinned items opened with the mouse'() {
    const { browser, page } = await open({ pinned: 3 })
    const row = () => page.evaluate(() => (document.querySelector('.history-item[aria-selected=true]')?.textContent.match(/item \d+/) || [''])[0])
    const isOpen = () => page.evaluate(() => document.body.innerText.includes('item 9002'))
    await page.getByTitle('View pinned history').click()
    await page.waitForTimeout(300)
    await page.evaluate(() => window.__capture())
    await page.waitForTimeout(700)
    check('25 stays open when something is copied', await isOpen(), await row())
    if (!(await isOpen())) await page.getByTitle('View pinned history').click()
    const seen = [await row()]
    for (const key of ['ArrowDown', 'ArrowDown', 'ArrowDown', 'ArrowDown', 'ArrowUp', 'ArrowUp']) {
      await press(page, key, 1, 250)
      seen.push(`${await row()}${(await isOpen()) ? ' open' : ''}`)
    }
    const expected = ['item 9000', 'item 9001 open', 'item 9002 open', 'item 301', 'item 1', 'item 301', 'item 9002 open']
    check('26 Down goes through the pinned items, then into the history', JSON.stringify(seen) === JSON.stringify(expected), seen)
    await browser.close()
  },
  async 'search while the first pinned item is selected'() {
    const pasted = page => page.evaluate(() => window.__calls.filter(c => c.startsWith('quick_paste') || c.includes('istoryId')).join(' '))
    for (const [name, open_] of [['27 with the search key', p => p.keyboard.press('Control+f')], ['28 by typing a letter', p => p.keyboard.type('t')]]) {
      const { browser, page } = await open({ pinned: 1 })
      await press(page, 'ArrowUp', 1, 250)
      await open_(page)
      await page.waitForTimeout(500)
      await page.keyboard.press('Enter')
      await page.waitForTimeout(500)
      const calls = await pasted(page)
      check(`${name}, Enter takes the item that is shown`, calls.includes('"h1"') && !calls.includes('h9000'), calls.slice(0, 200))
      await browser.close()
    }
  },
  async 'Enter right after typing a search'() {
    const pasted = page => page.evaluate(() => window.__calls.filter(c => c.includes('istoryId')).map(c => c.match(/"(h\d+)"/)?.[1]))
    const run = async (name, want, searchDelay, keys) => {
      const { browser, page } = await open()
      await page.evaluate(ms => { window.__searchDelay = ms }, searchDelay)
      await keys(page)
      await page.waitForTimeout(searchDelay + 1200)
      const got = await pasted(page)
      check(name, JSON.stringify(got) === JSON.stringify(want), got)
      await browser.close()
    }
    const type = (page, text) => page.keyboard.type(text, { delay: 15 })
    await run('34 Enter at once takes the first result, not the newest item', ['h23'], 15, async page => { await type(page, 'item 23'); await page.keyboard.press('Enter') })
    await run('35 also when the search is slow, and once for two Enters', ['h23'], 700, async page => { await type(page, 'item 23'); await press(page, 'Enter', 2, 60) })
    await run('36 also after another search', ['h45'], 15, async page => { await type(page, 'item 23'); await page.waitForTimeout(700); await press(page, 'Backspace', 2, 15); await type(page, '45'); await page.keyboard.press('Enter') })
    await run('37 Down and Enter at once: the second result', ['h230'], 15, async page => { await type(page, 'item 23'); await press(page, 'ArrowDown', 1, 10); await page.keyboard.press('Enter') })
    await run('38 nothing when nothing is found', [], 15, async page => { await type(page, 'zzz'); await page.keyboard.press('Enter') })
    // A result made Secret while the search ran: the results are masked, and Enter still takes the first one
    await run('38b after a result was made Secret during the search', ['h23'], 15, async page => {
      await page.evaluate(() => {
        const find = window.__historyCommands.find_clipboard_histories_by_value_or_filters
        window.__historyCommands.find_clipboard_histories_by_value_or_filters = args => {
          const found = JSON.parse(JSON.stringify(find(args)))
          if (args.query === 'item 23') window.__mask('h230', true)
          return found
        }
      })
      await type(page, 'item 23')
      await page.waitForTimeout(800)
      await page.keyboard.press('Enter')
    })
    await run('39 nothing when more is typed, or after Escape', [], 400, async page => { await type(page, 'item 2'); await page.keyboard.press('Enter'); await type(page, '3'); await page.waitForTimeout(900); await page.keyboard.press('Backspace'); await page.keyboard.press('Enter'); await page.keyboard.press('Escape') })
    await run('42 nothing after a click or in another program', [], 700, async page => { await type(page, 'item 23'); await page.keyboard.press('Enter'); await page.evaluate(() => window.dispatchEvent(new Event('blur'))) })
    await run('45 nothing when the cursor is moved to change the search', [], 700, async page => { await type(page, 'item 23'); await page.keyboard.press('Enter'); await page.keyboard.press('ArrowLeft') })
    await run('43 nothing when it takes very long', [], 3200, async page => { await type(page, 'item 23'); await page.keyboard.press('Enter') })
    await run('44 a search from before: what was copied since then', ['h301'], 300, async page => {
      await type(page, 'text')
      await page.waitForTimeout(900)
      await page.evaluate(() => { const i = document.querySelector('input'); i.select() })
      await type(page, 'item 23')
      await page.waitForTimeout(900)
      await page.evaluate(() => window.__capture())
      await page.waitForTimeout(900)
      await page.evaluate(() => { const i = document.querySelector('input'); i.select() })
      await type(page, 'text')
      await page.keyboard.press('Enter')
    })
    await run('40 one letter does not search: the first item', ['h1'], 15, async page => { await type(page, 't'); await page.keyboard.press('Enter') })
    await run('41 after the results are there: at once', ['h23'], 15, async page => { await type(page, 'item 23'); await page.waitForTimeout(800); await page.keyboard.press('Enter') })
  },
  async 'pinned items, far down in the history'() {
    const { browser, page } = await open({ pinned: 3 })
    await page.mouse.move(150, 250)
    await page.mouse.wheel(0, 3000)
    await page.waitForTimeout(700)
    await page.getByTitle('View pinned history').click()
    await page.waitForTimeout(300)
    await page.keyboard.type('t')
    await page.waitForTimeout(700)
    const s = await state(page)
    check('30 typing a letter then selects the first item, and shows it', num(s) === 1 && s.visible, s)
    await browser.close()
  },
  async 'pinned items stay out of results'() {
    const { browser, page } = await open({ pinned: 3 })
    await page.keyboard.type('text', { delay: 40 })
    await page.waitForTimeout(700)
    // The results stay when the search field is closed with its key
    await page.evaluate(() => document.activeElement.blur())
    await page.keyboard.press('Control+f')
    await page.waitForTimeout(400)
    await press(page, 'ArrowUp', 2, 200)
    const s = await state(page)
    check('31 Up on the first result does not select a hidden pinned item', num(s) === 1 && s.visible, s)
    await browser.close()
  },
  async 'pinned items in another order than they are stored'() {
    const { browser, page } = await open({ pinned: 3, pinnedStoredInReverse: true })
    const row = () => page.evaluate(() => (document.querySelector('.history-item[aria-selected=true]')?.textContent.match(/item \d+/) || [''])[0])
    await press(page, 'ArrowUp', 1, 400)
    check('29 the first Up selects the last pinned item', (await row()) === 'item 9002', await row())
    await browser.close()
  },
  async 'page keys and Home'() {
    const { browser, page } = await open()
    await press(page, 'PageDown', 6, 120)
    await page.waitForTimeout(300)
    const a = await state(page)
    await press(page, 'PageUp', 2, 120)
    await page.waitForTimeout(300)
    const b = await state(page)
    await press(page, 'Home')
    await page.waitForTimeout(400)
    const c = await state(page)
    check('10 PageDown x6, PageUp x2, Home', num(a) === 31 && a.visible && num(b) === 21 && b.visible && num(c) === 1 && c.visible, { a, b, c })
    await browser.close()
  },
  async 'deletes in another window'() {
    const { browser, page } = await open()
    await press(page, 'ArrowDown', 9)
    await page.evaluate(() => window.__delete(['h2', 'h3']))
    await page.waitForTimeout(800)
    const a = await state(page)
    await page.evaluate(() => window.__delete(['h10']))
    await page.waitForTimeout(800)
    const b = await state(page)
    check('11 delete above the selection, then the selected item', num(a) === 10 && num(b) === 11, { a, b })
    await browser.close()
  },
  async 'first item follows new copies until the user moves'() {
    const { browser, page } = await open({ total: 60 })
    await page.evaluate(() => window.__capture())
    await page.waitForTimeout(1600)
    const s = await state(page)
    check('12 nothing selected by the user: the new copy is selected', num(s) === 61 && s.visible, s)
    await browser.close()
  },
  async 'a copy made elsewhere after scrolling with the mouse'() {
    const { browser, page } = await open()
    // The visible rows from the top: the item, and where it is
    const visible = () => page.evaluate(() => {
      const list = document.querySelector('#quick-paste-history-list div[style*="overflow"]')
      const from = list.getBoundingClientRect().top
      return [...list.querySelectorAll('.history-item')]
        .map(e => ({ item: e.textContent.match(/item (\d+)/)[1], box: e.getBoundingClientRect() }))
        .filter(({ box }) => box.bottom > from + 1)
        .sort((a, b) => a.box.top - b.box.top)
        .map(({ item, box }) => [item, Math.round(box.top)])
    })
    await page.mouse.move(150, 250)
    const seen = []
    // Near the top, the first visible item itself copied again, and far down after more pages are loaded
    for (const [copy, turns] of [['new', 4], ['again', 8], ['new', 60]]) {
      for (let i = 0; i < turns; i++) { await page.mouse.wheel(0, 120); await page.waitForTimeout(25) }
      await page.waitForTimeout(700)
      const [[first], [item, before]] = await visible()
      await page.evaluate(id => id ? window.__recapture(id) : window.__capture(), copy === 'again' ? `h${first}` : null)
      const at = async ms => { await page.waitForTimeout(ms); return (await visible()).find(row => row[0] === item)?.[1] ?? null }
      seen.push([copy, item, before, await at(300), await at(1400)])
    }
    check('12b scrolled with the mouse, then new copies: the visible items stay', seen.every(([, , before, soon, later]) => Math.abs(before - soon) < 2 && Math.abs(before - later) < 2 && later !== null), seen)
    await browser.close()
  },
  async 'auto-update off'() {
    const { browser, page } = await open({ autoUpdate: false })
    await press(page, 'ArrowDown', 69, 45)
    await page.waitForTimeout(500)
    const s = await state(page)
    check('13 auto-update off: the list still loads more items', num(s) === 70 && s.visible, s)
    await browser.close()
  },
  async 'paused list, last item copied again'() {
    const { browser, page } = await open({ autoUpdate: false })
    await page.evaluate(() => window.__recapture('h50'))
    await page.waitForTimeout(1500)
    await press(page, 'ArrowDown', 69, 45)
    await page.waitForTimeout(500)
    const s = await state(page)
    check('14 auto-update off, last shown item copied again: no duplicates', num(s) === 70 && s.visible, s)
    await browser.close()
  },
  async 'paused list, an item made Secret'() {
    const { browser, page } = await open({ autoUpdate: false })
    await page.evaluate(() => { window.__capture(); window.__mask('h2') })
    await page.waitForTimeout(1500)
    const text = await page.evaluate(() => document.body.innerText)
    const masked = [text.includes('item 2 text'), text.includes('********'), /item 301 text/.test(text)]
    check('14b auto-update off, an item made Secret: masked at once, the new copy still held back', same(masked, [false, true, false]), masked)
    await page.evaluate(() => window.__unmask('h2'))
    await page.waitForTimeout(800)
    const shown = await page.evaluate(() => document.body.innerText)
    const unmasked = [shown.includes('item 2 text'), shown.includes('********'), /item 301 text/.test(shown)]
    check('14c and not Secret again in another window: its text again, the new copy still held back', same(unmasked, [true, false, false]), unmasked)
    await browser.close()
  },
  async 'a search that ends after its item was made Secret'() {
    const { browser, page } = await open({})
    // The search reads the item with its text; it is made Secret before the answer comes back
    await page.evaluate(() => {
      const find = window.__historyCommands.find_clipboard_histories_by_value_or_filters
      window.__historyCommands.find_clipboard_histories_by_value_or_filters = args => {
        const found = JSON.parse(JSON.stringify(find(args)))
        if (args.query === 'item 2 text') window.__mask('h2', true)
        return found
      }
    })
    await page.keyboard.type('item 2 text', { delay: 15 })
    await page.waitForTimeout(1500)
    const text = await page.evaluate(() => document.body.innerText)
    const found = [text.includes('item 2 text'), text.includes('•')]
    check('14d a search read before its item was made Secret: shown masked', same(found, [false, true]), found)
    await browser.close()
  },
  async 'unmasked, its text not read'() {
    const { browser, page } = await open()
    await page.waitForTimeout(500)
    await page.evaluate(() => window.__mask('h2', true))
    await page.waitForTimeout(500)
    const masked = await page.evaluate(() => document.body.innerText.includes('item 2 text'))
    // Its own text cannot be read: the history fetched again shows it
    await page.evaluate(() => {
      window.__historyCommands.get_shown_clipboard_history_by_id = () => { throw new Error('not now') }
      window.__unmask('h2')
    })
    await page.waitForTimeout(800)
    const shown = await page.evaluate(() => document.body.innerText.includes('item 2 text'))
    check('14g unmasked while its text cannot be read: shown from the history fetched again', same([masked, shown], [false, true]), [masked, shown])
    await browser.close()
  },
  async 'the mode given when the window opens'() {
    // Given: the page starts with it, without asking first, so that a key pressed at once is not lost
    const asked = async options => {
      const { browser, page } = await open(options)
      // Asked or not; in development StrictMode asks twice
      const calls = await page.evaluate(() => window.__calls.some(c => c.startsWith('get_quickpaste_mode')))
      const shown = await page.locator('[role=option]').count() > 0
      await browser.close()
      return [calls, shown]
    }
    const got = [await asked({ mode: 'history' }), await asked()]
    check('14h the mode given: the history at once, not asked; not given: asked', same(got, [[false, true], [true, true]]), got)
  },
  async 'a late unmask event'() {
    const { browser, page } = await open()
    await page.waitForTimeout(500)
    // In found rows: the lists that are fetched again do not reach them
    await page.keyboard.type('item 2 text', { delay: 15 })
    await page.waitForTimeout(1500)
    // Masked, unmasked and masked again in another window; the event of the unmask comes last
    // The rows marked Secret
    const secret = () => page.evaluate(() => [...document.querySelectorAll('[role=option]')].filter(row => /\bSecret\b/.test(row.innerText)).length)
    await page.evaluate(() => window.__mask('h2', true))
    await page.waitForTimeout(400)
    const masked = await secret()
    await page.evaluate(() => window.__emit('history://masked', { historyId: 'h2', isMasked: false }))
    await page.waitForTimeout(800)
    const got = [masked, await secret()]
    check('14i an unmask event that comes after the item was masked again: it stays masked', got[0] > 0 && got[1] === got[0], got)
    await browser.close()
  },
  async 'a Secret link to an image'() {
    const { browser, page } = await open({ first: [
      { value: 'h••••••••••••••••png', valuePreview: 'h••••••••••••••••png', isLink: true, isImage: true, isMasked: true, isText: false },
      { value: 'd••••••••••••••••••••=', valuePreview: 'd••••••••••••••••••••=', isImageData: true, isMasked: true, isText: false },
      { value: 'h•••••••••••••••••••••••Q', valuePreview: 'h•••••••••••••••••••••••Q', isLink: true, isVideo: true, isMasked: true, isText: false },
    ] })
    await page.waitForTimeout(800)
    const shown = await page.evaluate(() => [document.querySelectorAll('img, iframe').length, document.body.innerText.includes('h••••••••••••••••png'), document.body.innerText.includes('d••••••••••••••••••••='), document.body.innerText.includes('h•••••••••••••••••••••••Q')])
    check('14e a Secret link to an image, a Secret image as text, and a Secret video link: their masked text, no image or video loaded', same(shown, [0, true, true, true]), shown)
    await browser.close()
  },
  async 'paused list, last item deleted'() {
    const { browser, page } = await open({ autoUpdate: false })
    await page.evaluate(() => window.__deleteSilently('h50'))
    await page.waitForTimeout(1500)
    await press(page, 'ArrowDown', 69, 45)
    await page.waitForTimeout(500)
    const s = await state(page)
    check('15 auto-update off, last shown item deleted: still loads more', num(s) === 70 && s.visible, s)
    await browser.close()
  },
  async 'key press right after a copy'() {
    const { browser, page } = await open()
    const bad = []
    for (const delay of [0, 30, 60, 90, 120]) {
      await press(page, 'Home')
      await page.reload()
      await page.waitForSelector('[role=option]')
      await page.waitForTimeout(800)
      await page.evaluate(() => window.__capture())
      await page.waitForTimeout(delay)
      await press(page, 'PageDown', 2, 20)
      await page.waitForTimeout(1500)
      const s = await state(page)
      if (!s.visible) bad.push({ delay, ...s })
    }
    check('16 PageDown within 0.1 s of a copy stays visible', bad.length === 0, bad)
    await browser.close()
  },
  async 'paused list after a copy, scrolled by wheel'() {
    const { browser, page } = await open({ autoUpdate: false })
    const list = '#quick-paste-history-list div[style*="overflow"]'
    const bottom = async times => { for (let i = 0; i < times; i++) { await page.evaluate(q => { const l = document.querySelector(q); l.scrollTop = l.scrollHeight }, list); await page.waitForTimeout(250) } }
    await bottom(2)
    await page.evaluate(() => window.__capture())
    await page.waitForTimeout(1600)
    await bottom(8)
    const last = await page.evaluate(() => Math.max(...[...document.querySelectorAll('.history-item')].map(r => Number((r.textContent.match(/item (\d+)/) || [0, 0])[1]))))
    check('17 auto-update off, new copy after loading 100+: loads to the end', last >= 290, { last })
    await browser.close()
  },
  async 'Page Down before the first results'() {
    const { browser, page } = await open()
    await page.keyboard.type('zzz', { delay: 20 })
    await page.waitForTimeout(700)
    await page.evaluate(() => { window.__searchDelay = 600 })
    await press(page, 'Backspace', 3, 10)
    await page.keyboard.type('text', { delay: 20 })
    await press(page, 'PageDown')
    await page.waitForTimeout(1600)
    const s = await state(page)
    check('18 Page Down while a search has no results yet: one is selected', !!s.selected, s)
    await browser.close()
  },
  async 'wheel right after a key'() {
    const { browser, page } = await open()
    await page.mouse.move(150, 250)
    await press(page, 'ArrowDown', 4)
    await page.mouse.wheel(0, 1500)
    await page.waitForTimeout(400)
    const a = await state(page)
    await page.evaluate(() => window.__capture())
    await page.waitForTimeout(1500)
    const b = await state(page)
    check('19 wheel right after a key, then a copy: stays where the user scrolled', a.scroll > 1000 && Math.abs(b.scroll - a.scroll) < 200, { a, b })
    await browser.close()
  },
  async 'paused list after 60 copies'() {
    const { browser, page } = await open({ autoUpdate: false })
    await page.evaluate(async () => { for (let i = 0; i < 60; i++) { window.__capture(); await new Promise(r => setTimeout(r, 10)) } })
    await page.waitForTimeout(2000)
    await press(page, 'ArrowDown', 79, 45)
    await page.waitForTimeout(500)
    const s = await state(page)
    check('20 auto-update off, 60 copies before scrolling: older items load', num(s) === 80 && s.visible, s)
    await browser.close()
  },
  async 'one letter'() {
    const { browser, page } = await open()
    await press(page, 'ArrowDown', 29)
    await page.keyboard.type('t')
    await page.waitForTimeout(800)
    const s = await state(page)
    check('21 one letter does not search, so the selection stays', num(s) === 30 && s.visible, s)
    await browser.close()
  },
  async 'bulk delete while paused'() {
    const { browser, page } = await open({ autoUpdate: false })
    await press(page, 'ArrowDown', 134, 40)
    await page.waitForTimeout(400)
    await page.evaluate(() => { const ids = Array.from({ length: 120 }, (_, i) => `h${i + 1}`); window.__deleteManySilently(ids) })
    await page.waitForTimeout(1500)
    await press(page, 'ArrowDown', 30, 45)
    await page.waitForTimeout(500)
    const s = await state(page)
    check('22 auto-update off, 120 items deleted: nothing is skipped', num(s) === 165 && s.visible, s)
    await browser.close()
  },
  async 'unrelated delete while paused'() {
    const { browser, page } = await open({ autoUpdate: false })
    await press(page, 'ArrowDown', 74, 45)
    await page.waitForTimeout(400)
    await page.evaluate(() => window.__delete(['h3']))
    await page.waitForTimeout(1200)
    const s = await state(page)
    check('23 auto-update off, item 75 selected, item 3 deleted elsewhere', num(s) === 75 && s.visible, s)
    await browser.close()
  },
  async 'search after scrolling by mouse'() {
    const { browser, page } = await open({ autoUpdate: false })
    await page.mouse.move(150, 250)
    await page.mouse.wheel(0, 2500)
    await page.waitForTimeout(700)
    await page.keyboard.type('text', { delay: 40 })
    await page.waitForTimeout(1200)
    const s = await state(page)
    check('24 auto-update off, scroll by mouse, then search: first result is visible', num(s) === 1 && s.visible, s)
    await browser.close()
  },
  async 'compact window'() {
    const first = [{ valueMorePreviewLines: 7, value: 'a\nb\nc', valuePreview: 'a\nb\nc' }]
    const on = { isHistoryTimeHidden: { valueBool: true }, isMoreLinesOnRight: { valueBool: true } }
    for (const [number, name, saved, want] of [
      [32, 'off: times, and the number of hidden lines on the left', {}, [true, true]],
      [33, 'on: no times, and the number of hidden lines on the right', on, [false, false]],
    ]) {
      const { browser, page } = await open({ first, saved })
      const label = await page.getByText('+7 lines').boundingBox()
      const got = [(await page.getByText(/ago$/).count()) > 0, label.x < 100]
      check(`${number} compact window ${name}`, String(got) === String(want), got)
      if (process.env.PICTURES) await page.screenshot({ path: `${process.env.PICTURES}/quick-${number}.png` })
      await browser.close()
    }
  },
  async 'paste with and without auto close'() {
    // Pasted into the app before, also without auto close: then the window comes back for the next paste. Open, it
    // would get the paste itself.
    for (const [number, name, saved, want] of [
      [60, 'auto close on: pasted, and closed', {}, [['h1', false], 0]],
      [61, 'auto close off: pasted, and back for the next one', { isQuickPasteAutoClose: { valueBool: false } }, [['h1', true], 0]],
    ]) {
      const { browser, page } = await open({ saved })
      await page.keyboard.press('Enter')
      await page.waitForTimeout(500)
      const got = await page.evaluate(() => [
        window.__calls.filter(c => c.startsWith('quickpaste_hide_paste_close:')).map(c => JSON.parse(c.slice(28))).map(a => [a.historyId, a.keepOpen])[0],
        window.__calls.filter(c => c.startsWith('copy_paste_history_item')).length,
      ])
      check(`${number} ${name}`, JSON.stringify(got) === JSON.stringify(want), got)
      await browser.close()
    }
  },
  async 'Ctrl+P closes it, and never prints'() {
    for (const [number, name, keys, want] of [
      [46, 'closes it', ['Control+p'], [1, true]],
      [47, 'also while searching', ['Control+f', 'a', 'Control+p'], [1, true]],
      [48, 'Alt+P, as in the main window', ['Alt+p'], [1, true]],
      [49, 'Ctrl+Shift+P: only not printed', ['Control+Shift+P'], [0, true]],
    ]) {
      const { browser, page } = await open()
      await page.evaluate(() => {
        window.__closed = 0
        const invoke = window.__TAURI_INTERNALS__.invoke
        window.__TAURI_INTERNALS__.invoke = (cmd, ...rest) => cmd === 'plugin:window|destroy' ? (window.__closed++, Promise.resolve()) : invoke(cmd, ...rest)
        window.addEventListener('keydown', e => setTimeout(() => { window.__prevented = e.defaultPrevented }))
      })
      for (const key of keys) { await page.keyboard.press(key); await page.waitForTimeout(250) }
      const got = await page.evaluate(() => [window.__closed, window.__prevented])
      check(`${number} Ctrl+P ${name}`, String(got) === String(want), got)
      await browser.close()
    }
    const { browser, page } = await open()
    const got = await page.evaluate(() => {
      window.__closed = 0
      const invoke = window.__TAURI_INTERNALS__.invoke
      window.__TAURI_INTERNALS__.invoke = (cmd, ...rest) => cmd === 'plugin:window|destroy' ? (window.__closed++, Promise.resolve()) : invoke(cmd, ...rest)
      const e = new KeyboardEvent('keydown', { key: 'p', code: 'KeyP', ctrlKey: true, repeat: true, bubbles: true, cancelable: true })
      document.body.dispatchEvent(e)
      return [window.__closed, e.defaultPrevented]
    })
    check('50 Ctrl+P still held from opening it: stays open', String(got) === '0,true', got)
    await browser.close()
  },
}

;(async () => {
  const only = process.argv[2]
  for (const [name, run] of Object.entries(scenarios)) {
    if (only && !name.includes(only)) continue
    try { await run() } catch (e) { check(name, false, String(e).slice(0, 300)) }
  }
  console.log(`\n${results.filter(Boolean).length} of ${results.length} passed`)
  process.exit(results.every(Boolean) ? 0 : 1)
})()

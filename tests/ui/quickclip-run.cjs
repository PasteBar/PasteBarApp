// Quick Clip Paste: the Quick Paste window in its clips mode. Tabs, boards and clips in three columns, moved
// through with the keys, and a search of all clips. The backend is the fake one: the paste is checked in
// window.__calls.
const { chromium, fakeTauri } = require('./harness.cjs')
const { extraInit } = require('./clips.cjs')
const tauri2 = require('./tauri2.cjs')

const URL = process.env.QP_URL
let pass = 0, all = 0
const check = (name, got, want) => { all++; const ok = JSON.stringify(got) === JSON.stringify(want); if (ok) pass++; console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}: ${JSON.stringify(got)}${ok ? '' : `   expected: ${JSON.stringify(want)}`}`) }

// isNotRead: the clips are not read (no collection, or the database fails) until window.__isNotRead is false
// borders: the border width of clips, by their name
async function open(storage = {}, settings = {}, boardOptions = {}, extraItems = [], { isNotRead = false, borders = {} } = {}) {
  const browser = await chromium.launch({ channel: 'chrome', headless: true })
  const page = await browser.newPage({ viewport: { width: 780, height: 460 } })
  page.on('pageerror', e => console.log('   page error:', String(e).slice(0, 200)))
  await page.addInitScript(fakeTauri, { total: 5, pinned: 0, autoUpdate: true, saved: settings })
  await page.addInitScript(() => { window.__TAURI_METADATA__ = { __windows: [{ label: 'quickpaste' }], __currentWindow: { label: 'quickpaste' } } })
  await page.addInitScript(extraInit, { multiple: false, settings, items: [{ id: 'secret1', name: 'secret1', value: 'hunter2', isMasked: true, orderNumber: 5 }, ...extraItems] })
  await page.addInitScript(([storage, boardOptions, isNotRead, borders]) => {
    window.__isNotRead = isNotRead
    window.__commands.get_quickpaste_mode = () => 'clips'
    for (const [key, value] of Object.entries(storage)) localStorage.setItem(key, value)
    // Clips Show of the boards
    const get = window.__commands.get_active_collection_with_clips
    window.__commands.get_active_collection_with_clips = args => {
      if (window.__isNotRead) return null
      // Read once, then failing: the clips shown are from before
      if (window.__isClipsReadFailing) throw new Error("database is locked")
      const data = get(args)
      for (const [boardId, clipsShow] of Object.entries(boardOptions)) {
        data.clips.find(item => item.itemId === boardId).itemOptions = JSON.stringify({ clipsShow })
      }
      for (const [name, borderWidth] of Object.entries(borders)) data.clips.find(item => item.name === name).borderWidth = borderWidth
      return data
    }
  }, [storage, boardOptions, isNotRead, borders])
  await page.addInitScript(tauri2.shim, tauri2.options())
  await page.goto(URL + '/quickpaste-index.html')
  await page.waitForSelector(isNotRead ? 'text=Try Again' : '[data-selected]', { timeout: 60000 })
  await page.waitForTimeout(500)
  return { browser, page }
}

// The selected row of each column, the first line of its text, and the column that has the keys
const state = page => page.evaluate(() => {
  const rows = [...document.querySelectorAll('[data-selected="true"]')]
  // The name as it is saved: the page shows the first letter of a board in upper case
  const name = r => (r.querySelector('span.truncate') ?? r).textContent.trim()
  return {
    selected: rows.map(name),
    focused: rows.filter(r => /bg-blue-500|ring-blue-400/.test(r.className)).map(name),
  }
})
const pasted = page => page.evaluate(() => window.__calls.filter(c => c.startsWith('quickpaste_hide_paste_close:')).map(c => JSON.parse(c.slice(28)).itemId))
const press = async (page, ...keys) => { for (const key of keys) { await page.keyboard.press(key); await page.waitForTimeout(60) } }

;(async () => {
  let { browser, page } = await open()
  check('opens on the first tab, its first board chosen', await state(page), { selected: ['Tab', 'board1', 'clip11'], focused: ['board1'] })
  const chips = () => page.evaluate(() => [...document.querySelectorAll('[data-selected]')].filter(r => r.textContent.startsWith('clip') || r.textContent.startsWith('value')).map(r => r.innerText.replace(/\n/g, ' | ')))
  const ringed = () => page.evaluate(() => [...document.querySelectorAll('[data-selected]')].filter(r => /ring-/.test(r.className)).map(r => r.innerText.split('\n')[0]))
  check('the clips of the board, by their titles: the chosen one looks as the others', [(await chips()).slice(0, 2), await ringed()], [['clip11', 'clip12'], ['Tab', 'Board1']])
  await press(page, 'ArrowRight')
  check('in the clips: the one with the keys has its content too', [(await chips()).slice(0, 2), await ringed()], [['clip11 | value of clip11', 'clip12'], ['Tab', 'Board1', 'clip11']])
  await press(page, 'ArrowLeft')
  check('the search is hidden until something is typed', await page.locator('input[type=search]').count(), 0)
  await press(page, 'ArrowUp')
  check('Up: the pinned board first, with the pinned clips of all boards', [await state(page), await page.evaluate(() => [...document.querySelectorAll('[data-selected="true"]')].length)], [{ selected: ['Tab', 'Pinned', 'clip21'], focused: ['Pinned'] }, 3])
  await press(page, 'ArrowDown')
  await press(page, 'ArrowDown')
  check('Down: the next board, and its clips', await state(page), { selected: ['Tab', 'board2', 'clip21'], focused: ['board2'] })
  await press(page, 'ArrowUp', 'ArrowRight', 'ArrowDown')
  check('Right: to the clips, Down: the next clip', await state(page), { selected: ['Tab', 'board1', 'clip12'], focused: ['clip12'] })
  await press(page, 'End')
  check('End: the last clip', (await state(page)).focused, ['secret1'])
  check('a secret clip is not shown', await page.evaluate(() => document.body.innerText.includes('hunter2')), false)
  await press(page, 'ArrowLeft', 'ArrowLeft')
  check('Left twice: the tabs', (await state(page)).focused, ['Tab'])
  await press(page, 'ArrowDown')
  check('Down in the tabs: the other tab and its board', await state(page), { selected: ['Other', 'board3', 'clip31'], focused: ['Other'] })
  await press(page, 'Tab')
  check('Tab: back to the first tab (no more after the last)', (await state(page)).selected[0], 'Other')
  await press(page, 'Shift+Tab')
  check('Shift+Tab: the tab before', (await state(page)).selected[0], 'Tab')
  await press(page, 'Enter', 'Enter', 'ArrowDown', 'Enter')
  await page.waitForTimeout(300)
  check('Enter, Enter, Down, Enter: pastes the second clip', await pasted(page), ['clip12'])

  // Typing searches all tabs
  await page.evaluate(() => { window.__calls.length = 0 })
  await page.keyboard.type('clip31', { delay: 40 })
  await page.waitForTimeout(300)
  check('typing searches, with the path of each clip', await page.evaluate(() => [document.querySelector('input[type=search]').value, [...document.querySelectorAll('[data-selected]')].map(r => r.innerText.replace(/\s+/g, ' ').trim())]), ['clip31', ['clip31 Other › board3 value of clip31']])
  await press(page, 'Enter')
  await page.waitForTimeout(300)
  check('Enter pastes the found clip', await pasted(page), ['clip31'])
  check('the words found are highlighted, in the title and in the content', await page.evaluate(() => [...document.querySelectorAll('[data-selected] span.bg-yellow-300')].map(e => e.textContent)), ['clip31', 'clip31'])
  await page.keyboard.press('Control+a'); await page.keyboard.type('UE OF', { delay: 30 })
  await page.waitForTimeout(300)
  check('found in the content: every result shows that line, highlighted', await page.evaluate(() => [...document.querySelectorAll('[data-selected]')].slice(0, 2).map(r => [r.innerText.split('\n').pop(), [...r.querySelectorAll('span.bg-yellow-300')].map(e => e.textContent)])), [['value of clip11', ['ue of']], ['value of clip12', ['ue of']]])
  await page.keyboard.press('Control+a'); await page.keyboard.type('hunter', { delay: 30 })
  await page.waitForTimeout(200)
  check('the text of a secret clip is not searched', await page.evaluate(() => document.querySelectorAll('[data-selected]').length), 0)
  await press(page, 'Escape')
  check('Esc clears the search, and the columns come back', [await page.evaluate(() => document.querySelector('input[type=search]').value), (await state(page)).selected.length], ['', 3])
  await press(page, 'Escape')
  check('Esc again hides the search', await page.locator('input[type=search]').count(), 0)
  await press(page, 'Control+f')
  check('Ctrl+F shows it', await page.locator('input[type=search]').count(), 1)
  await press(page, 'Escape', 'Escape')
  await page.waitForTimeout(200)
  check('Esc on no search closes the window, which may do so', await page.evaluate(() => [window.__plugin.some(p => p.cmd === 'plugin:window|destroy'), window.__denied]), [true, []])
  await browser.close()

  // The current tab of the main window, and the last paste
  ;({ browser, page } = await open({ currentTabs: 'c1:::t2' }))
  check('opens on the current tab of the main window', await state(page), { selected: ['Other', 'board3', 'clip31'], focused: ['board3'] })
  await browser.close()
  ;({ browser, page } = await open({ currentTabs: 'c1:::t1', 'quickClipPaste:last': JSON.stringify({ collectionId: 'c1', tabId: 't1', boardId: 'board2', clipId: 'clip22' }) }))
  check('opens on the clip of the last paste', await state(page), { selected: ['Tab', 'board2', 'clip22'], focused: ['clip22'] })
  await browser.close()

  // A clip of the pinned board: the next time, it opens on the pinned board
  ;({ browser, page } = await open())
  await press(page, 'ArrowUp', 'ArrowRight', 'ArrowDown', 'Enter')
  await page.waitForTimeout(300)
  check('Enter on the second pinned clip pastes it', await pasted(page), ['clip22'])
  check('it is remembered with the pinned board', await page.evaluate(() => JSON.parse(localStorage.getItem('quickClipPaste:last')).boardId), 'pinned')
  await browser.close()
  ;({ browser, page } = await open({ 'quickClipPaste:last': JSON.stringify({ collectionId: 'c1', tabId: 't1', boardId: 'pinned', clipId: 'clip22' }) }))
  check('opens on the pinned clip of the last paste', await state(page), { selected: ['Tab', 'Pinned', 'clip22'], focused: ['clip22'] })
  await browser.close()

  // Clips Show of the board
  ;({ browser, page } = await open({}, {}, { board1: 'titleAndContent' }))
  check('Title and Content: every clip has its content line', (await chips()).slice(0, 2), ['clip11 | value of clip11', 'clip12 | value of clip12'])
  await browser.close()
  ;({ browser, page } = await open({}, {}, { board1: 'content' }))
  check('Content Only: the content of each clip', (await chips()).slice(0, 2), ['value of clip11', 'value of clip12'])
  await press(page, 'ArrowRight')
  check('Content Only: the one with the keys has its title too', (await chips()).slice(0, 1), ['value of clip11 | clip11'])
  await browser.close()

  // Arrows show where a list has more, also after the window is resized
  ;({ browser, page } = await open())
  const arrows = () => page.evaluate(() => [...document.querySelectorAll('[data-scroll-arrow]')].map(a => a.dataset.scrollArrow))
  check('a tall window: no arrows', await arrows(), [])
  await page.setViewportSize({ width: 780, height: 220 })
  await page.waitForTimeout(300)
  check('a short window: the clips can scroll down', await arrows(), ['down'])
  await press(page, 'ArrowRight', 'End')
  await page.waitForTimeout(400)
  check('at the last clip: they can scroll up', await arrows(), ['up'])
  await page.click('[data-scroll-arrow="up"]')
  await page.waitForTimeout(700)
  check('the up arrow scrolls to the top', await arrows(), ['down'])
  await page.click('[data-scroll-arrow="down"]')
  await page.waitForTimeout(700)
  check('the down arrow scrolls down', (await arrows()).includes('up'), true)
  await page.setViewportSize({ width: 780, height: 460 })
  await page.waitForTimeout(300)
  check('taller again: the arrows go away', await arrows(), [])
  await browser.close()

  // A click chooses, a double click pastes
  ;({ browser, page } = await open())
  await page.getByText('board2', { exact: true }).click()
  await page.getByText('clip23', { exact: true }).dblclick()
  await page.waitForTimeout(300)
  check('click a board, double click a clip: pastes it', await pasted(page), ['clip23'])
  await browser.close()

  // A clip deleted in the main window while this one is open: gone when this window is in front
  // again, and the chosen clip stays chosen
  ;({ browser, page } = await open())
  await press(page, 'ArrowRight', 'ArrowDown')
  const chosen = (await state(page)).selected[2]
  await page.evaluate(() => window.__deleteClip('clip11', true))
  await page.waitForTimeout(400)
  const notYet = await page.getByText('clip11', { exact: true }).count()
  await page.evaluate(() => window.__emit('tauri://focus', null))
  await page.waitForTimeout(800)
  check('a clip deleted in another window: shown until this window is in front again', notYet, 1)
  check('a clip deleted meanwhile: gone, the chosen one still chosen', [chosen, (await state(page)).selected[2], await page.getByText('clip11', { exact: true }).count()], ['clip12', 'clip12', 0])
  await browser.close()

  // Copy only turned on in the main window while this one is open: in front again, Enter only copies
  ;({ browser, page } = await open())
  await press(page, 'ArrowRight')
  // Enter at once, before the options are read again
  await page.evaluate(() => { window.__settings.isQuickPasteCopyOnly = { valueBool: true }; window.__emit('tauri://focus', null) })
  await page.keyboard.press('Enter')
  await page.waitForTimeout(400)
  check('copy only turned on in another window: Enter only copies', [await page.evaluate(() => window.__calls.filter(c => c.startsWith('quickclip_copy_only:')).length), await pasted(page)], [1, []])
  await browser.close()

  // The storage is full: the clip is not remembered, it is still pasted, and the window still answers
  ;({ browser, page } = await open())
  await press(page, 'ArrowRight')
  await page.evaluate(() => { Storage.prototype.setItem = () => { throw new DOMException('full', 'QuotaExceededError') } })
  await page.keyboard.press('Enter')
  await page.waitForTimeout(400)
  await page.keyboard.press('Enter')
  await page.waitForTimeout(400)
  check('a full storage: Enter still pastes, also the next time', await pasted(page), ['clip11', 'clip11'])
  await browser.close()

  // The options cannot be read when this window comes in front: Enter does nothing, then they are read again
  ;({ browser, page } = await open())
  await press(page, 'ArrowRight')
  await page.evaluate(() => {
    const read = window.__historyCommands.get_app_settings
    window.__historyCommands.get_app_settings = args => { if (window.__isReadFailing) throw new Error('not now'); return read(args) }
    window.__isReadFailing = true
    window.__emit('tauri://focus', null)
  })
  await page.waitForTimeout(300)
  await page.keyboard.press('Enter')
  await page.waitForTimeout(400)
  const notPasted = await pasted(page)
  await page.evaluate(() => { window.__isReadFailing = false })
  await page.keyboard.press('Enter')
  await page.waitForTimeout(400)
  const readAgain = await pasted(page)
  check('options not read: Enter pastes nothing; when they can be read again, Enter pastes', [notPasted, readAgain], [[], ['clip11']])
  await browser.close()

  // A found clip before the chosen one deleted in the main window: the chosen one is pasted
  ;({ browser, page } = await open())
  await page.keyboard.type('value of clip1', { delay: 20 })
  await page.waitForTimeout(300)
  await press(page, 'ArrowDown')
  await page.evaluate(() => { window.__deleteClip('clip11', true); window.__emit('tauri://focus', null) })
  await page.waitForTimeout(800)
  await press(page, 'Enter')
  await page.waitForTimeout(400)
  check('a found clip before the chosen one deleted: the chosen one is pasted', await pasted(page), ['clip12'])
  await browser.close()

  // A board added before the chosen one in the main window: the chosen clip is pasted
  ;({ browser, page } = await open())
  await page.getByText('board1', { exact: true }).first().click()
  await page.getByText('clip12', { exact: true }).click()
  await page.waitForTimeout(200)
  await page.evaluate(() => { window.__addBoard('board0', 0); window.__emit('tauri://focus', null) })
  await page.waitForTimeout(800)
  await press(page, 'Enter')
  await page.waitForTimeout(400)
  check('a board added before the chosen one: the chosen clip is pasted', [(await page.getByText('board0', { exact: true }).count()) > 0, await pasted(page)], [true, ['clip12']])
  await browser.close()

  // The board chosen here deleted in the main window, its third clip chosen: a clip of the board in its place is chosen
  ;({ browser, page } = await open())
  await page.getByText('board1', { exact: true }).first().click()
  await page.getByText('clip13', { exact: true }).click()
  await page.waitForTimeout(200)
  await page.evaluate(() => { window.__addBoard('board0', 0, 1); window.__deleteBoard('board1'); window.__emit('tauri://focus', null) })
  await page.waitForTimeout(800)
  check('its board deleted: the clip of the board in its place is chosen', (await state(page)).selected.slice(1), ['board0', 'board0c1'])
  await browser.close()

  // An input method begins on a board: the search opens for its words, and its Enter does not paste
  ;({ browser, page } = await open())
  await page.evaluate(() => window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Process', isComposing: true, bubbles: true })))
  await page.waitForTimeout(300)
  const searchFocused = await page.evaluate(() => document.activeElement?.tagName === 'INPUT')
  await page.evaluate(() => window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', isComposing: true, bubbles: true })))
  await page.waitForTimeout(300)
  check('an input method begins: the search opens, and its Enter pastes nothing', [searchFocused, await pasted(page)], [true, []])
  await browser.close()

  // The tab chosen here deleted in the main window: the first tab is chosen with its boards
  ;({ browser, page } = await open())
  await page.getByText('Other', { exact: true }).click()
  await page.waitForTimeout(300)
  const onOther = (await state(page)).selected[0]
  await page.evaluate(() => { window.__deleteTab('t2'); window.__emit('tauri://focus', null) })
  await page.waitForTimeout(800)
  check('its tab deleted in another window: the tab left is chosen, with its boards', [onOther, (await state(page)).selected.slice(0, 2)], ['Other', ['Tab', 'board1']])
  await browser.close()

  // Single click: a double click is one paste, not three
  ;({ browser, page } = await open({}, { isSingleClickToCopyPasteQuickWindow: { valueBool: true } }))
  await page.getByText('board2', { exact: true }).click()
  await page.getByText('clip23', { exact: true }).dblclick()
  await page.waitForTimeout(400)
  check('single click: a double click pastes once', await pasted(page), ['clip23'])
  await browser.close()

  // Single click turned off in the main window: the click that brings this window in front only chooses the clip
  ;({ browser, page } = await open({}, { isSingleClickToCopyPasteQuickWindow: { valueBool: true } }))
  await page.getByText('board2', { exact: true }).click()
  await page.waitForTimeout(300)
  await page.evaluate(() => {
    window.__settings.isSingleClickToCopyPasteQuickWindow = { valueBool: false }
    window.__emit('tauri://focus', null)
    // At once, before the options are read again
    const clip = [...document.querySelectorAll('*')].find(e => e.childElementCount === 0 && e.textContent === 'clip23')
    clip.dispatchEvent(new MouseEvent('click', { bubbles: true, detail: 1 }))
  })
  await page.waitForTimeout(400)
  check('single click turned off meanwhile: the click only chooses the clip', [await pasted(page), (await state(page)).focused], [[], ['clip23']])
  await browser.close()

  // A clip deleted in the main window while this one was behind it: double-clicked as this window comes in
  // front, before its clips are read again, it is not run
  ;({ browser, page } = await open())
  await page.getByText('board2', { exact: true }).click()
  await page.waitForTimeout(300)
  await page.evaluate(() => {
    window.__deleteClip('clip23', true)
    window.__emit('tauri://focus', null)
    const clip = [...document.querySelectorAll('*')].find(e => e.childElementCount === 0 && e.textContent === 'clip23')
    clip.dispatchEvent(new MouseEvent('dblclick', { bubbles: true, detail: 2 }))
  })
  await page.waitForTimeout(500)
  check('a clip deleted meanwhile: not run when double-clicked as the window comes in front', await pasted(page), [])
  await browser.close()

  // The clips cannot be read again when this window comes in front: they may be from before, Enter runs nothing
  ;({ browser, page } = await open())
  await press(page, 'ArrowRight')
  await page.evaluate(() => {
    window.__commands.get_active_collection_with_clips = () => { throw new Error('not now') }
    window.__emit('tauri://focus', null)
  })
  await page.waitForTimeout(300)
  await page.keyboard.press('Enter')
  await page.waitForTimeout(400)
  check('clips not read again: Enter runs nothing', await pasted(page), [])
  await browser.close()

  // A narrow screen: the window can be narrower than the columns, which scroll then. The last one can be reached.
  ;({ browser, page } = await open())
  await page.setViewportSize({ width: 360, height: 460 })
  await page.waitForTimeout(300)
  const narrow = await page.evaluate(() => {
    const grid = [...document.querySelectorAll('div')].find(e => getComputedStyle(e).display === 'grid' && getComputedStyle(e).gridTemplateColumns.split(' ').length === 3)
    if (!grid) return 'no grid'
    grid.scrollLeft = grid.scrollWidth
    const last = grid.children[2].getBoundingClientRect()
    return [grid.scrollWidth > grid.clientWidth, Math.round(last.right) <= innerWidth + 1]
  })
  check('a narrow window: the columns scroll, and the clips can be reached', narrow, [true, true])
  await browser.close()

  // Another app comes in front while the clips and options are read again: the paste would go there, it is not done
  ;({ browser, page } = await open())
  await page.getByText('board2', { exact: true }).click()
  await page.waitForTimeout(300)
  await page.evaluate(() => {
    window.__emit('tauri://focus', null)
    const clip = [...document.querySelectorAll('*')].find(e => e.childElementCount === 0 && e.textContent === 'clip23')
    clip.dispatchEvent(new MouseEvent('dblclick', { bubbles: true, detail: 2 }))
    window.__emit('tauri://blur', null)
  })
  await page.waitForTimeout(500)
  const afterBlur = await pasted(page)
  // In front again: a double click pastes
  await page.evaluate(() => window.__emit('tauri://focus', null))
  await page.waitForTimeout(300)
  await page.getByText('clip23', { exact: true }).dblclick()
  await page.waitForTimeout(400)
  check('another app in front while the paste waited: not pasted; in front again, pasted', [afterBlur, await pasted(page)], [[], ['clip23']])
  await browser.close()

  // The clips not read, or no collection: said so, not an empty window; Try Again reads them
  ;({ browser, page } = await open({}, {}, {}, [], { isNotRead: true }))
  const notRead = await page.evaluate(() => [document.body.innerText.includes('The clips cannot be shown'), document.querySelectorAll('[data-selected]').length])
  await page.evaluate(() => { window.__isNotRead = false })
  // With the keyboard: the button has the focus, Enter reaches it
  await page.keyboard.press('Enter')
  await page.waitForTimeout(600)
  const read = await page.evaluate(() => [document.body.innerText.includes('The clips cannot be shown'), document.querySelectorAll('[data-selected]').length > 0])
  check('clips not read: said so with Try Again; read again, shown', [notRead, read], [[true, 0], [false, true]])
  await browser.close()

  // Read once, then not again: the clips shown from before are not run, said so with Try Again. Enter reads them
  // again; read, they run.
  ;({ browser, page } = await open())
  await press(page, 'ArrowRight')
  await press(page, 'ArrowRight')
  await page.evaluate(() => { window.__isClipsReadFailing = true; window.__emit("tauri://focus", null) })
  await page.getByText('The clips could not be read again').waitFor({ timeout: 15000 })
  await press(page, 'Enter')
  await page.waitForTimeout(600)
  const notRun = await pasted(page)
  // The refused Enter read them again: it succeeds now, and the line goes
  await page.evaluate(() => { window.__isClipsReadFailing = false })
  await page.getByText('The clips could not be read again').waitFor({ state: 'detached', timeout: 30000 })
  await press(page, 'Enter')
  await page.waitForTimeout(600)
  check('not read again: the clips from before not run, said so; Enter read them again, then run', [notRun.length, (await pasted(page)).length], [0, 1])
  await browser.close()

  // Made Secret while the clips are read the first time: the clips that come were read before, masked anyway
  ;({ browser, page } = await open({}, {}, {}, [], { isNotRead: true }))
  await page.evaluate(() => window.__emit('clips://masked', { itemId: 'clip12', isMasked: true }))
  await page.evaluate(() => { window.__isNotRead = false })
  await page.getByText('Try Again', { exact: true }).click()
  await page.waitForTimeout(600)
  await page.keyboard.type('value of clip12', { delay: 10 })
  await page.waitForTimeout(400)
  check('made Secret while the clips are read: masked when they come', await page.evaluate(() => /^FOUND 0\n/i.test(document.body.innerText) || document.body.innerText.includes('Nothing found')), true)
  await browser.close()

  // Not read again, on the tabs where no clip runs: Enter reads them again, as Try Again
  ;({ browser, page } = await open())
  await press(page, 'ArrowLeft')
  await page.evaluate(() => { window.__isClipsReadFailing = true; window.__emit('tauri://focus', null) })
  await page.getByText('The clips could not be read again').waitFor({ timeout: 15000 })
  await page.evaluate(() => { window.__isClipsReadFailing = false })
  await press(page, 'Enter')
  const readAgainByEnter = await page.getByText('The clips could not be read again').waitFor({ state: 'detached', timeout: 20000 }).then(() => true, () => false)
  check('not read again, on the tabs: Enter reads them again', readAgainByEnter, true)
  await browser.close()

  // Made Secret in the main window while the clips cannot be read again: masked here at once, not found by its text
  ;({ browser, page } = await open())
  const foundBefore = async () => { await page.keyboard.type('value of clip12', { delay: 10 }); await page.waitForTimeout(400); const found = await page.evaluate(() => /^FOUND 1\n/i.test(document.body.innerText)); await press(page, 'Escape'); await press(page, 'Escape'); return found }
  const visibleBefore = await foundBefore()
  await page.evaluate(() => {
    window.__isClipsReadFailing = true
    window.__emit('clips://masked', { itemId: 'clip12', isMasked: true })
    window.__emit('clips://clips-monitor/update', 'update')
  })
  await page.waitForTimeout(600)
  check('made Secret meanwhile: masked at once, its text not found, also when not read again', [visibleBefore, await foundBefore()], [true, false])
  await page.evaluate(() => { window.__isClipsReadFailing = false })
  await browser.close()

  // For a screen reader: three lists of options, the selected one marked, and its name read out
  ;({ browser, page } = await open())
  await press(page, 'ArrowRight')
  await press(page, 'ArrowRight')
  await press(page, 'ArrowDown')
  check('lists for a screen reader: roles, the selected option, its name read out', await page.evaluate(() => [
    document.querySelectorAll('[role="listbox"]').length,
    [...document.querySelectorAll('[role="option"][aria-selected="true"]')].length,
    document.querySelectorAll('[role="listbox"]')[2].querySelector('[role="option"][aria-selected="true"]').textContent.includes('clip12'),
    document.querySelector('[aria-live="polite"]').textContent,
  ]), [3, 3, true, 'clip12'])
  await browser.close()

  // Enter held down on a board: the first press moves to the clips, its repeats do not run a clip
  ;({ browser, page } = await open())
  const startColumn = await page.evaluate(() => document.querySelectorAll('[data-selected="true"]').length)
  await page.evaluate(() => {
    for (const repeat of [false, true, true]) window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', repeat, bubbles: true, cancelable: true }))
  })
  await page.waitForTimeout(400)
  const heldPasted = await pasted(page)
  await page.keyboard.press('Enter')
  await page.waitForTimeout(400)
  check('Enter held down: the repeats do not run a clip; pressed again, it does', [startColumn > 0, heldPasted.length, (await pasted(page)).length], [true, 0, 1])
  await browser.close()

  // Typed while the clips are read: the search has every letter, and finds them when they are there
  ;({ browser, page } = await open({}, {}, {}, [], { isNotRead: true }))
  await page.keyboard.type('clip23', { delay: 20 })
  await page.evaluate(() => { window.__isNotRead = false })
  await page.getByText('Try Again', { exact: true }).click()
  await page.waitForTimeout(600)
  check('typed while the clips are read: the whole word searched', [await page.locator('input[type=search]').inputValue(), await page.evaluate(() => /^FOUND 1\nclip23\n/i.test(document.body.innerText))], ['clip23', true])
  await browser.close()

  // A clip changed into a command in the main window while this one was behind it: double-clicked as this window
  // comes in front, it is not run; chosen again, it is
  ;({ browser, page } = await open())
  await page.getByText('board2', { exact: true }).click()
  await page.waitForTimeout(300)
  await page.evaluate(() => {
    window.__changeClip('clip23', { isCommand: true, value: 'echo changed' })
    window.__emit('tauri://focus', null)
    const clip = [...document.querySelectorAll('*')].find(e => e.childElementCount === 0 && e.textContent === 'clip23')
    clip.dispatchEvent(new MouseEvent('dblclick', { bubbles: true, detail: 2 }))
  })
  await page.waitForTimeout(500)
  const staleRun = await pasted(page)
  await page.getByText('clip23', { exact: true }).dblclick()
  await page.waitForTimeout(400)
  check('a clip changed meanwhile: not run from the old row; chosen again, run', [staleRun, await pasted(page)], [[], ['clip23']])
  await browser.close()

  // Auto close off: a paste still goes to the app before, this window would get it. Then the window comes back.
  const keepOpen = page => page.evaluate(() => window.__calls.filter(c => c.startsWith('quickpaste_hide_paste_close:')).map(c => JSON.parse(c.slice(28)).keepOpen))
  ;({ browser, page } = await open({}, { isQuickPasteAutoClose: { valueBool: false } }))
  await press(page, 'ArrowRight', 'Enter')
  await page.waitForTimeout(300)
  check('auto close off: pasted into the app before, and back for the next one', [await pasted(page), await keepOpen(page), await page.evaluate(() => window.__calls.filter(c => c.startsWith('copy_paste_clip_item')).length)], [['clip11'], [true], 0])
  // What the paste did, on the clip: pasted, only copied, or nothing (a form stopped)
  const badgeAfter = async result => {
    await page.evaluate(r => { window.__commands.quickpaste_hide_paste_close = () => r }, result)
    await page.waitForTimeout(1700)
    await press(page, 'Enter')
    await page.waitForTimeout(300)
    return page.evaluate(() => [...document.querySelectorAll('[role=option]')].find(row => row.innerText.startsWith('clip11'))?.innerText.match(/pasted|copied/i)?.[0].toLowerCase() ?? null)
  }
  check('auto close off: the clip shows Pasted, Copied, or nothing', [await badgeAfter('ok'), await badgeAfter('copied_only'), await badgeAfter('form_stopped')], ['pasted', 'copied', null])
  await browser.close()
  ;({ browser, page } = await open())
  await press(page, 'ArrowRight', 'Enter')
  await page.waitForTimeout(300)
  check('auto close on: pasted, and closed', [await pasted(page), await keepOpen(page)], [['clip11'], [false]])
  check('auto close on: no Pasted on the clip', await page.evaluate(() => /pasted/i.test(document.body.innerText)), false)
  await browser.close()

  // Auto close off and copy only: copied, and the window stays
  ;({ browser, page } = await open({}, { isQuickPasteAutoClose: { valueBool: false }, isQuickPasteCopyOnly: { valueBool: true } }))
  await press(page, 'ArrowRight', 'Enter')
  await page.waitForTimeout(300)
  check('auto close off, copy only: copied, the window stays', await page.evaluate(() => [window.__calls.filter(c => c.startsWith('quickclip_copy_only:')).length, window.__plugin.some(p => p.cmd === 'plugin:window|destroy')]), [1, false])
  await page.waitForTimeout(1700)
  check('auto close off, copy only: Copied goes after a moment', await page.evaluate(() => /copied/i.test(document.body.innerText)), false)
  await browser.close()

  // The single click setting of the main window counts too, as in Quick Paste
  ;({ browser, page } = await open({}, { isSingleClickToCopyPaste: { valueBool: true } }))
  await page.getByText('board2', { exact: true }).click()
  await page.getByText('clip23', { exact: true }).click()
  await page.waitForTimeout(400)
  check('single click of the main window: a click pastes', await pasted(page), ['clip23'])
  await browser.close()

  // Copy only: a form is not run, it would fill this window
  ;({ browser, page } = await open({}, { isQuickPasteCopyOnly: { valueBool: true } }, {}, [{ id: 'form1', name: 'form1', value: '{}', isForm: true, orderNumber: 0 }]))
  await press(page, 'ArrowRight', 'Enter')
  await page.waitForTimeout(300)
  const hint = () => page.evaluate(() => document.body.innerText.includes('a form is not copied'))
  check('copy only: a form is not run, and the help says so', [(await state(page)).selected[2], await page.evaluate(() => window.__calls.filter(c => /^copy_|quickpaste_hide/.test(c)).length), await hint()], ['form1', 0, true])
  // On the form itself too, for a moment
  const rowText = name => page.evaluate(n => [...document.querySelectorAll('[role=option]')].find(row => row.innerText.startsWith(n))?.innerText ?? '', name)
  check('copy only: the form shows that it is not copied', /a form is not copied/.test(await rowText('form1')), true)
  await press(page, 'ArrowDown', 'Enter')
  await page.waitForTimeout(300)
  check('copy only: a copied clip shows Copied, as on a board', [/copied/i.test(await rowText('clip11')), /a form is not copied/.test(await rowText('form1'))], [true, false])
  // Auto close on: seen for a moment, then it closes
  await page.waitForTimeout(600)
  check('copy only, auto close on: it closes after Copied was seen', await page.evaluate(() => window.__plugin.some(p => p.cmd === 'plugin:window|destroy')), true)
  // With the clip as it is shown: the backend runs it only when it is saved so still
  const copied = await page.evaluate(() => window.__calls.filter(c => c.startsWith('quickclip_copy_only:')).map(c => JSON.parse(c.slice(20))))
  check('copy only: a clip is copied, with its fields as shown; the help says copy', [copied.map(c => c.itemId), copied[0]?.shown?.value, copied[0]?.shown?.isForm, Object.keys(copied[0]?.shown ?? {}).length, await hint()], [['clip11'], 'value of clip11\nsecond line\nthird line', null, 16, false])
  await browser.close()

  // The search looks in the text as it is shown, and shows the line found
  ;({ browser, page } = await open({}, {}, {}, [
    { id: 'inline1', name: 'inline1', value: 'public [mask]hiddenword[/mask] text', orderNumber: 6 },
    { id: 'long1', name: 'long1', value: 'l1\nl2\nl3\nl4\nl5 needle here', orderNumber: 7 },
    { id: 'huge1', name: 'huge1', value: 'x'.repeat(30000) + '\nfarword at the end', orderNumber: 8 },
    { id: 'code1', name: 'code1', value: 'selected = rows[mask]\nprint(codeword)', isCode: true, orderNumber: 9 },
  ]))
  await page.keyboard.type('hiddenword', { delay: 20 })
  await page.waitForTimeout(300)
  check('a word hidden with [mask] is not found', await page.evaluate(() => document.querySelectorAll('[data-selected]').length), 0)
  await page.keyboard.press('Control+a'); await page.keyboard.type('public', { delay: 20 })
  await page.waitForTimeout(300)
  check('its other words are, and the hidden one is not shown', await page.evaluate(() => [document.querySelectorAll('[data-selected]').length, document.body.innerText.includes('hiddenword')]), [1, false])
  await page.keyboard.press('Control+a'); await page.keyboard.type('farword', { delay: 20 })
  await page.waitForTimeout(300)
  check('a word after 30,000 characters is found, its line shown', await page.evaluate(() => [...document.querySelectorAll('[data-selected]')].map(r => r.innerText.split('\n').pop())), ['farword at the end'])
  await page.keyboard.press('Control+a'); await page.keyboard.type('xx', { delay: 20 })
  await page.waitForTimeout(300)
  check('a found line of 30,000 characters: only a part of it is shown', await page.evaluate(() => { const r = [...document.querySelectorAll('[data-selected]')].find(e => e.innerText.startsWith('huge1')); return !!r && r.innerText.length < 400 && r.querySelectorAll('span').length < 400 }), true)
  await page.keyboard.press('Control+a'); await page.keyboard.type('needle', { delay: 20 })
  await page.waitForTimeout(300)
  check('found on its fifth line: that line is shown, highlighted', await page.evaluate(() => { const r = document.querySelector('[data-selected]'); return [r.innerText.split('\n').pop(), [...r.querySelectorAll('span.bg-yellow-300')].map(e => e.textContent)] }), ['l5 needle here', ['needle']])
  await page.keyboard.press('Control+a'); await page.keyboard.type('codeword', { delay: 20 })
  await page.waitForTimeout(300)
  check('code with [mask] in it is searched as written', await page.evaluate(() => [...document.querySelectorAll('[data-selected]')].map(r => r.innerText.split('\n').pop())), ['print(codeword)'])
  await browser.close()

  // The line of keys at the bottom: shown by default, its X hides it and saves the option, which User Preferences
  // turns on again
  const keyHelp = page => page.evaluate(() => {
    const x = document.querySelector('[data-key-help-hide]')
    return [document.body.innerText.includes('type to find'), x?.title ?? null, x?.getAttribute('aria-label') ?? null]
  })
  ;({ browser, page } = await open())
  check('key help: shown by default, with its X', await keyHelp(page), [true, 'Hide help panel', 'Hide help panel'])
  check('key help: shown, no (?) in the corner', await page.locator('[data-key-help-show]').count(), 0)
  await press(page, 'ArrowRight')
  await page.click('[data-key-help-hide]')
  await page.waitForTimeout(300)
  check('key help: the X hides it and saves the option off', [(await keyHelp(page))[0], await page.evaluate(() => window.__saved.isQuickClipPasteKeyHelpShown)], [false, false])
  check('key help: the keys still work after the X', [await press(page, 'ArrowDown'), (await state(page)).selected[2]][1], 'clip12')
  const showButton = page => page.evaluate(() => { const b = document.querySelector('[data-key-help-show]'); return b && [b.title, b.getAttribute('aria-label'), !!b.parentElement.querySelector('[aria-label="Clips"]')] })
  check('key help: hidden, a (?) in the corner of the clips shows it again', await showButton(page), ['Show help panel', 'Show help panel', true])
  check('key help: the (?) is in the bottom right corner of the clips', await page.evaluate(() => { const b = document.querySelector('[data-key-help-show]').getBoundingClientRect(), list = document.querySelector('[aria-label="Clips"]').getBoundingClientRect(); return [list.right - b.right < 12, list.bottom - b.bottom < 12] }), [true, true])
  await page.setViewportSize({ width: 780, height: 220 })
  await page.waitForTimeout(400)
  check('key help: the clips scroll, so no (?) over the arrows', [await page.evaluate(() => document.querySelectorAll('[data-scroll-arrow]').length > 0), await showButton(page)], [true, null])
  await page.setViewportSize({ width: 780, height: 460 })
  await page.waitForTimeout(400)
  check('key help: no arrows again, the (?) is back', (await showButton(page))?.[2], true)
  await page.click('[data-key-help-show]')
  await page.waitForTimeout(300)
  check('key help: the (?) shows it, saves the option on, and is gone', [(await keyHelp(page))[0], await page.evaluate(() => window.__saved.isQuickClipPasteKeyHelpShown), await showButton(page)], [true, true, null])
  await page.click('[data-key-help-hide]')
  await page.waitForTimeout(300)
  await page.evaluate(() => { window.__settings.isQuickClipPasteKeyHelpShown = { valueBool: true }; window.__emit('tauri://focus', null) })
  await page.waitForTimeout(400)
  check('key help: turned on in User Preferences, shown again when the window is in front', (await keyHelp(page))[0], true)
  await browser.close()
  ;({ browser, page } = await open({}, { isQuickClipPasteKeyHelpShown: { valueBool: false } }))
  check('key help: off in the settings, not shown', await keyHelp(page), [false, null, null])
  await browser.close()

  // The border of a clip, as on its board: the width chosen for it, none without one
  ;({ browser, page } = await open({}, {}, {}, [], { borders: { clip11: 1, clip12: 5 } }))
  check('the border width of each clip, as on the board', await page.evaluate(() => Object.fromEntries([...document.querySelectorAll('[role=option]')].filter(row => /^clip1[123]/.test(row.innerText)).map(row => [row.innerText.slice(0, 6), [getComputedStyle(row).borderLeftWidth, getComputedStyle(row).borderTopWidth]]))), { clip11: ['1px', '1px'], clip12: ['5px', '1px'], clip13: ['0px', '0px'] })
  await browser.close()

  console.log(`${pass} of ${all} passed`)
  process.exit(pass === all ? 0 : 1)
})()

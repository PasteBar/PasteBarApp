// The switches of the card "Compact Window", the bar below the history and the search above it: each one off and on
// PICTURES=<folder> also saves pictures
const { start } = require('./clips.cjs')
let pass = 0, all = 0
const check = (name, got, want) => { all++; const ok = JSON.stringify(got) === JSON.stringify(want); if (ok) pass++; console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}: ${JSON.stringify(got)}${ok ? '' : `   expected: ${JSON.stringify(want)}`}`) }
const on = (...names) => Object.fromEntries(names.map(n => [n, { valueBool: true }]))
const picture = async (page, name) => process.env.PICTURES && page.screenshot({ path: `${process.env.PICTURES}/compact-${name}.png` })
const small = { width: 300, height: 400 }
const long = { itemId: 'x', value: Array.from({ length: 12 }, (_, i) => `line ${i + 1}`).join('\n'), valuePreview: 'line 1\nline 2\nline 3\nline 4\nline 5', valueMorePreviewLines: 7 }

async function open(settings, options = {}) {
  const t = await start(false, { settings, history: { first: [long] }, ...options })
  const { page } = t
  // Where an element is, or null when it cannot be seen
  const box = async locator => (await locator.count()) && (await locator.first().isVisible()) ? locator.first().boundingBox() : null
  const list = page.locator('#history-list_tour')
  const hidden = () => page.evaluate(() => window.__calls.splice(0).filter(c => c.startsWith('hide_window:')).length)
  const escape = async () => { await page.keyboard.press('Escape'); await page.waitForTimeout(350); return hidden() }
  const bar = async () => { const b = await page.locator('#navbar-panel_tour').boundingBox(); return b.y >= 0 }
  await hidden()
  return { ...t, box, list, escape, bar, hidden }
}

;(async () => {
  const times = page => page.locator('#history-list_tour').getByText(/ago$/).count()
  const more = page => page.locator('#history-list_tour').getByText(/^\+\d+ lines/).first()
  const tabs = page => page.locator('#tabs-history_tour')

  // All off
  let t = await open({})
  const listHeight = (await t.box(t.list.locator('> div').first())).height
  check('off: times, label on the left, both bars', {
    times: (await times(t.page)) > 0,
    left: (await t.box(more(t.page))).x < 60,
    bottom: Boolean(await t.box(tabs(t.page))),
    title: await t.bar(),
  }, { times: true, left: true, bottom: true, title: true })
  check('off: Escape does not hide the window', await t.escape(), 0)
  await t.page.mouse.move(700, 8); await t.page.waitForTimeout(500)
  check('off: the title bar does not move', await t.bar(), true)
  await picture(t.page, 'off')
  await t.browser.close()

  // Looks
  t = await open(on('isHistoryTimeHidden', 'isMoreLinesOnRight', 'isBottomBarHidden'))
  const row = await t.box(t.list.locator('.history-item'))
  const label = await t.box(more(t.page))
  check('on: no times, label on the right, no bottom bar', {
    times: await times(t.page),
    right: label.x > row.x + row.width / 2 && label.x + label.width <= row.x + row.width,
    bottom: Boolean(await t.box(tabs(t.page))),
  }, { times: 0, right: true, bottom: false })
  check('on: the list is as much higher without the bar', (await t.box(t.list.locator('> div').first())).height - listHeight, 45)
  await picture(t.page, 'on')
  await more(t.page).click(); await t.page.waitForTimeout(400)
  check('the label still opens the item', await t.list.getByText('line 12').count() > 0, true)
  await t.page.keyboard.press('Alt+s'); await t.page.waitForTimeout(400)
  const boxes = t.list.getByRole('checkbox')
  const select = async () => { if (!await boxes.count()) { await t.page.keyboard.press('Alt+s'); await t.page.waitForTimeout(400) } for (const i of [1, 2]) { await boxes.nth(i).click(); await t.page.waitForTimeout(200) } return Boolean(await t.box(tabs(t.page))) }
  const menuItem = async name => { await t.page.locator('#history-menu-button_tour').click(); await t.page.waitForTimeout(400); await t.page.getByRole('menuitem', { name }).click(); await t.page.waitForTimeout(900); return Boolean(await t.box(tabs(t.page))) }
  check('selecting, and nothing is selected yet: hidden', [await boxes.count() > 0, Boolean(await t.box(tabs(t.page)))], [true, false])
  check('items are selected: the bottom bar is back', await select(), true)
  await picture(t.page, 'selecting')
  check('Deselect All: hidden at once, and selecting goes on', [await menuItem('Deselect All'), await boxes.count() > 0], [false, true])
  await select(); for (const i of [1, 2]) { await boxes.nth(i).click(); await t.page.waitForTimeout(200) }
  check('each one is deselected: hidden', Boolean(await t.box(tabs(t.page))), false)
  check('Add to Board: hidden at once, and selecting is over', [await select(), await menuItem('Add to Board'), await boxes.count()], [true, false, 0])
  await t.page.keyboard.press('Escape'); await t.page.waitForTimeout(500)
  const item = await t.box(t.list.locator('.history-item').nth(2))
  await t.page.mouse.move(item.x + 60, item.y + 12); await t.page.waitForTimeout(300)
  await t.page.mouse.down(); await t.page.waitForTimeout(500)
  for (let i = 1; i < 8; i++) { await t.page.mouse.move(item.x + 60 + i * 6, item.y + 12 + i * 10); await t.page.waitForTimeout(40) }
  check('dragging: the trash is there', Boolean(await t.box(tabs(t.page))), true)
  await picture(t.page, 'dragging')
  await t.page.keyboard.press('Escape'); await t.page.mouse.up(); await t.page.waitForTimeout(600)
  check('dragging ended: it is hidden again', Boolean(await t.box(tabs(t.page))), false)
  await t.page.keyboard.press('Alt+m'); await t.page.waitForTimeout(800)
  check('Paste Menu: its tabs stay', await t.page.getByRole('tab', { name: 'Clipboard History' }).isVisible(), true)
  await t.browser.close()

  // The bar below the history, as it is in a new installation
  t = await open({ isBottomBarHidden: {} })
  const end = async () => { const b = await t.box(t.page.locator('#side-panel_tour')); return b.y + b.height }
  const point = async (above, ms = 400, x = 150) => { await t.page.mouse.move(x, (await end()) - above); await t.page.waitForTimeout(ms) }
  const seen = async () => t.page.evaluate(() => { const e = document.querySelector('#tabs-history_tour'), r = e.getBoundingClientRect(); return getComputedStyle(e).visibility === 'visible' && r.bottom <= innerHeight })
  const scroller = () => t.box(t.list.locator('> div').first())
  check('by default: hidden, and the list is higher', [await seen(), (await scroller()).height - listHeight], [false, 45])
  await point(200); await point(2, 50); await point(200)
  check('the mouse only passes: stays hidden', await seen(), false)
  await point(60)
  check('the mouse is on the last items: stays hidden', await seen(), false)
  await point(2, 400, 900)
  check('the mouse is at the bottom of the boards: stays hidden', await seen(), false)
  await point(2)
  check('the mouse stays at the bottom: shown, and the list does not move', [await seen(), (await scroller()).height - listHeight], [true, 45])
  await picture(t.page, 'bar-shown')
  await point(30)
  check('the mouse is on it: stays', await seen(), true)
  await t.page.locator('#history-menu-button_tour').click(); await t.page.waitForTimeout(400); await point(300)
  check('its menu is open: stays', [await t.page.locator('[role=menu]').count(), await seen()], [1, true])
  await picture(t.page, 'bar-menu')
  await t.page.keyboard.press('Escape'); await t.page.waitForTimeout(500)
  check('the menu is closed, and the mouse does not move: hidden', await seen(), false)
  await point(2); await point(30)
  await t.page.getByRole('tab', { name: 'Paste Menu' }).click(); await t.page.waitForTimeout(800)
  check('its tab opens the Paste Menu', await t.page.evaluate(() => location.pathname), '/menu')
  await t.page.getByRole('tab', { name: 'Clipboard History' }).click(); await t.page.waitForTimeout(800)
  check('back: it stays under the mouse', [await t.page.evaluate(() => location.pathname), await seen()], ['/history', true])
  await point(200)
  check('the mouse leaves it: hidden', await seen(), false)
  const tap = async above => { const y = (await end()) - above; await t.page.evaluate(y => { for (const type of ['pointerdown', 'pointerup', 'pointerleave']) (type === 'pointerleave' ? document.documentElement : document.elementFromPoint(150, y)).dispatchEvent(new PointerEvent(type, { pointerType: 'touch', bubbles: type !== 'pointerleave', clientX: 150, clientY: y })) }, y); await t.page.waitForTimeout(900); return seen() }
  check('a finger: a tap at the bottom shows it, and one on the list hides it, each time', [await tap(2), await tap(200), await tap(2), await tap(200)], [true, false, true, false])
  await t.browser.close()

  // The search above the history
  for (const isTitleBarHidden of [false, true]) {
    const name = isTitleBarHidden ? 'search, no title bar' : 'search'
    t = await open({ ...on('isHistorySearchHidden', 'isEscapeHidesWindow'), isTitleBarHidden: { valueBool: isTitleBarHidden } })
    const find = t.page.getByPlaceholder('Find in history...')
    const top = (await t.box(t.page.locator('#side-panel_tour'))).y
    const mouse = async (y, ms = 400, x = 150) => { await t.page.mouse.move(x, y); await t.page.waitForTimeout(ms) }
    // Where it is: hidden, over the list or above it
    const state = async () => { const f = await find.evaluate(e => getComputedStyle(e).visibility === 'visible' && e.getBoundingClientRect().top >= 0); return !f ? 'hidden' : Math.round((await scrollerBox()).y - top) >= 50 ? 'above' : 'over' }
    const scrollerBox = () => t.box(t.list.locator('> div').first())
    const hiddenList = await scrollerBox()
    check(`${name}: hidden, and the list begins at the top`, [await state(), Math.round(hiddenList.y - top)], ['hidden', 0])
    await mouse(300, 100); await mouse(top - 8, 50); await mouse(300)
    check(`${name}: the mouse only passes: hidden`, await state(), 'hidden')
    await mouse(top + 25)
    check(`${name}: on the first item: hidden`, await state(), 'hidden')
    await mouse(top - 8, 400, 900)
    check(`${name}: at the top of the boards: hidden`, await state(), 'hidden')
    await mouse(top - 8)
    check(`${name}: at the top: over the list`, await state(), 'over')
    await picture(t.page, `${name.replace(/\W+/g, '-')}-over`)
    const input = await t.box(find)
    await mouse(input.y + 20)
    check(`${name}: the mouse is on it: stays`, await state(), 'over')
    await find.click(); await t.page.waitForTimeout(300)
    check(`${name}: clicked: above the list, and the list ends where it did`, [await state(), Math.round((await scrollerBox()).y + (await scrollerBox()).height - hiddenList.y - hiddenList.height)], ['above', 0])
    await mouse(500, 900)
    check(`${name}: the mouse leaves it: stays`, await state(), 'above')
    await t.page.keyboard.type('item', { delay: 30 }); await t.page.waitForTimeout(700)
    await picture(t.page, `${name.replace(/\W+/g, '-')}-typed`)
    for (let i = 0; i < 4; i++) await t.page.keyboard.press('Backspace')
    await t.page.waitForTimeout(1200)
    check(`${name}: emptied by typing: stays, for the next word`, [await state(), await find.evaluate(e => e === document.activeElement)], ['above', true])
    check(`${name}: then Escape hides it, and not the window`, [await t.escape(), (await t.page.waitForTimeout(900), await state())], [0, 'hidden'])
    await mouse(top - 8); await find.click(); await mouse(500, 200)
    await t.page.keyboard.type('item', { delay: 30 }); await t.page.waitForTimeout(700); await t.hidden()
    check(`${name}: emptied with Escape: hidden, the window is not`, [await t.escape(), (await t.page.waitForTimeout(1100), await state()), await find.inputValue()], [0, 'hidden', ''])
    // Its button, with the mouse on it
    await mouse(top - 8); await find.click(); await t.page.keyboard.type('item', { delay: 30 }); await t.page.waitForTimeout(700)
    const typed = await t.box(find); await t.page.mouse.click(typed.x + typed.width - 8, typed.y + typed.height / 2); await t.page.waitForTimeout(1200)
    check(`${name}: emptied with its button: ${isTitleBarHidden ? 'empty' : 'over the list while the mouse is there'}`, [await find.inputValue(), await state() !== 'above'], ['', true])
    await mouse(500)
    check(`${name}: and hidden when it leaves`, await state(), 'hidden')
    // The click that ends the search
    await mouse(top - 8); await find.click(); await t.page.waitForTimeout(300)
    const row = await t.box(t.list.locator('.history-item').nth(3)); await t.page.mouse.move(row.x + 60, row.y + 12)
    await t.page.mouse.down(); await t.page.waitForTimeout(80); await t.page.mouse.up(); await t.page.waitForTimeout(350)
    check(`${name}: an item is clicked: the list waits for a second click`, (await t.box(t.list.locator('.history-item').nth(3))).y, row.y)
    await t.page.waitForTimeout(900)
    check(`${name}: then it is hidden`, await state(), 'hidden')
    // Filters
    await mouse(top - 8); await t.page.locator('#history-find_tour button').click(); await t.page.waitForTimeout(400); await mouse(500)
    check(`${name}: the filters are open: stays`, [await t.page.locator('[role=menu]').count(), await state()], [1, 'over'])
    await t.page.locator('[role=menu]').getByText('Text', { exact: true }).first().click(); await t.page.waitForTimeout(500); await t.page.keyboard.press('Escape'); await t.page.waitForTimeout(1200)
    check(`${name}: with a filter: above the list`, await state(), 'above')
    await picture(t.page, `${name.replace(/\W+/g, '-')}-filter`)
    await t.page.locator('#side-panel_tour').getByText(/found$/i).first().click(); await mouse(500, 1200)
    check(`${name}: the filter is cleared: hidden`, await state(), 'hidden')
    // Pinning by dragging
    const item = await t.box(t.list.locator('.history-item').nth(4)), listY = (await scrollerBox()).y
    await t.page.mouse.move(item.x + 60, item.y + 12); await t.page.waitForTimeout(300); await t.page.mouse.down(); await t.page.waitForTimeout(500)
    for (let i = 1; i <= 8; i++) { await t.page.mouse.move(item.x + 60, item.y + 12 - i * 10); await t.page.waitForTimeout(40) }
    const zone = await t.box(t.page.locator('#history-find_tour'))
    check(`${name}: dragging: the place to pin is there, and the list does not move`, [Boolean(zone), (await scrollerBox()).y - listY], [true, 0])
    await t.page.mouse.move(item.x + 60, zone.y + 20, { steps: 8 }); await t.page.waitForTimeout(400)
    await picture(t.page, `${name.replace(/\W+/g, '-')}-pin`)
    check(`${name}: an item can be dropped there`, await t.page.locator('#history-find_tour').getByText('Drop to Pin').count(), 1)
    await t.page.keyboard.press('Escape'); await t.page.mouse.up(); await mouse(500, 900)
    check(`${name}: dragging ended: hidden`, await state(), 'hidden')
    await t.browser.close()
  }

  // The title bar
  t = await open(on('isTitleBarHidden'))
  const move = async (y, ms = 400) => { await t.page.mouse.move(700, y); await t.page.waitForTimeout(ms) }
  const panel = t.page.locator('#side-panel_tour')
  check('title bar hidden, and the page begins at the top', [await t.bar(), (await t.box(panel)).y < 25], [false, true])
  await picture(t.page, 'no-title')
  await move(8, 50); await move(200)
  check('the mouse only passes: stays hidden', await t.bar(), false)
  await move(8)
  check('the mouse stays at the edge: shown', await t.bar(), true)
  await picture(t.page, 'title-shown')
  await move(30)
  check('the mouse is on it: stays', await t.bar(), true)
  await t.page.locator('#navbar-view_tour').click(); await t.page.waitForTimeout(300); await move(300)
  const menu = t.page.getByRole('menuitem', { name: 'Paste Menu' })
  check('a menu is open: stays, and the menu is below it', [await t.bar(), (await t.box(menu)).y > 40], [true, true])
  await picture(t.page, 'title-menu')
  await t.page.keyboard.press('Escape'); await t.page.waitForTimeout(300); await move(310)
  check('the menu is closed: hidden', await t.bar(), false)
  await t.page.locator('body').press('/'); await t.page.waitForTimeout(500)
  const found = t.page.locator('#global-search')
  check('the key for the global search shows it', [await t.bar(), await found.evaluate(e => e === document.activeElement)], [true, true])
  await picture(t.page, 'title-search')
  await t.page.keyboard.press('Escape'); await t.page.waitForTimeout(400); await move(320)
  check('the search is closed: hidden', await t.bar(), false)
  await t.page.keyboard.press('Alt+m'); await t.page.waitForTimeout(700)
  check('shortcuts in it still work', await t.page.evaluate(() => location.pathname), '/menu')
  await t.browser.close()

  // Moving the window by an empty place
  const drags = () => t.page.evaluate(() => window.__plugin.splice(0).filter(c => c.cmd === 'plugin:window|start_dragging').length)
  const drag = async (x, y, distance = 12) => { await drags(); await t.page.mouse.move(x, y); await t.page.mouse.down(); await t.page.mouse.move(x + 2, y + 1); const early = await drags(); await t.page.mouse.move(x + distance, y + 12, { steps: 3 }); await t.page.mouse.up(); await t.page.waitForTimeout(250); return early ? 'too early' : await drags() }
  const places = async () => {
    const handle = await t.box(t.page.locator('[data-split-view-resize-handle]'))
    const x = handle.x + handle.width / 2
    const item = await t.box(t.list.locator('.history-item').nth(1))
    const width = async () => Math.round((await t.box(t.page.locator('[data-split-pane=primary]'))).width)
    const before = await width()
    const result = { between: await drag(x, 120, 40) }
    result.resized = (await width()) !== before
    const after = await width()
    const now = await t.box(t.page.locator('[data-split-view-resize-handle]'))
    result.grip = await drag(now.x + now.width / 2, now.y + now.height / 2, 40)
    result.gripResized = (await width()) !== after
    result.panel = await drag(item.x + 100, (await t.box(t.page.locator('#side-panel_tour'))).y - 8)
    result.below = await drag(1200, 840)
    result.item = await drag(item.x + 60, item.y + 12)
    const clip = await t.box(t.page.getByText('clip11', { exact: true }))
    result.clip = await drag(clip.x + 20, clip.y + 5)
    result.search = await drag((await t.box(t.page.getByPlaceholder('Find in history...'))).x + 40, (await t.box(t.page.getByPlaceholder('Find in history...'))).y + 8)
    // The body of a board moves the window, and its header does not
    const board = await t.box(t.page.locator('#data-panel-id-board1'))
    result.boardBody = await drag(board.x + board.width / 2, board.y + board.height - 10)
    result.boardHeader = await drag(board.x + board.width / 2, board.y + 12)
    // The scrollbar does not get the mouse itself: SimpleBar finds it by the position
    const history = t.page.locator('[data-simplebar]:has(#history-list_tour)').last()
    // The list scrolls its own element
    const scrollTop = () => t.list.evaluate(list => Math.max(...[...list.querySelectorAll('*')].map(e => e.scrollTop)))
    await t.page.mouse.move(item.x + 60, item.y + 12); await t.page.waitForTimeout(300)
    const top = await scrollTop()
    const thumb = await t.box(history.locator('.simplebar-vertical .simplebar-scrollbar').last())
    result.scrollbar = await drag(thumb.x + thumb.width / 2, thumb.y + 6, 0)
    result.scrolled = (await scrollTop()) > top
    return result
  }
  t = await open({})
  check('off: the panels are resized, and nothing moves the window', await places(), { between: 0, resized: true, grip: 0, gripResized: true, panel: 0, below: 0, item: 0, clip: 0, search: 0, boardBody: 0, boardHeader: 0, scrollbar: 0, scrolled: true })
  await t.browser.close()
  t = await open(on('isTitleBarHidden', 'isEscapeHidesWindow'))
  check('hidden: empty places move the window, and the grip resizes the panels', await places(), { between: 1, resized: false, grip: 0, gripResized: true, panel: 1, below: 1, item: 0, clip: 0, search: 0, boardBody: 1, boardHeader: 0, scrollbar: 0, scrolled: true })
  // Windows takes over, and the page does not see the release
  await t.page.mouse.move(1100, 700); await t.page.mouse.down(); await t.page.mouse.move(1120, 700, { steps: 3 }); await t.hidden()
  check('Escape right after moving the window hides it', await t.escape(), 1)
  await t.page.mouse.up()
  await t.page.mouse.move(1100, 700); await picture(t.page, 'no-title-space')
  const b = await t.box(t.page.locator('[data-split-view-resize-handle]')); await t.page.mouse.move(b.x + 7, 300); await t.page.waitForTimeout(600); await picture(t.page, 'no-title-grip')
  await t.browser.close()

  t = await open({ ...on('isTitleBarHidden', 'isAppLocked') })
  await t.page.mouse.move(700, 8); await t.page.waitForTimeout(500)
  check('the lock screen: the title bar stays hidden', await t.bar(), false)
  await t.browser.close()

  // View > Options > Hide Title Bar, the same switch as in the settings
  t = await open({})
  const hideTitleBar = async () => {
    await t.page.getByRole('menuitem', { name: 'View', exact: true }).first().click(); await t.page.waitForTimeout(300)
    await t.page.getByRole('menuitem', { name: /^Options/ }).first().hover(); await t.page.waitForTimeout(400)
    return t.page.getByRole('menuitemcheckbox', { name: 'Hide Title Bar' })
  }
  const savedTitleBar = () => t.page.evaluate(() => window.__saved.isTitleBarHidden ?? null)
  let titleBarItem = await hideTitleBar()
  check('View > Options > Hide Title Bar: not checked', await titleBarItem.getAttribute('aria-checked'), 'false')
  await titleBarItem.click(); await t.page.mouse.move(700, 400); await t.page.waitForTimeout(800)
  check('a click hides the title bar, and it is saved', [await t.bar(), await savedTitleBar()], [false, true])
  // The bar comes at the top edge, and stays while its menu is open
  await t.page.mouse.move(700, 8); await t.page.waitForTimeout(600)
  titleBarItem = await hideTitleBar()
  check('then it is checked', await titleBarItem.getAttribute('aria-checked'), 'true')
  await titleBarItem.click(); await t.page.mouse.move(700, 400); await t.page.waitForTimeout(800)
  check('another click shows it again', [await t.bar(), await savedTitleBar()], [true, false])
  await t.browser.close()

  // macOS: the page moves the window by as much as the mouse has moved since the press. The drag of
  // Tauri there starts with the event that macOS handled last, and sometimes did nothing or jumped.
  const macDrag = async (settings, at) => {
    t = await open(settings, { system: 'Macintosh; Intel Mac OS X 10_15_7' })
    await t.page.evaluate(() => Object.assign(window.__answers, { 'plugin:window|outer_position': { x: 400, y: 200 }, 'plugin:window|scale_factor': 2 }))
    const point = await t.page.evaluate(at)
    await t.page.evaluate(() => window.__plugin.splice(0))
    await t.page.mouse.move(point.x, point.y); await t.page.mouse.down(); await t.page.waitForTimeout(200)
    await t.page.mouse.move(point.x + 30, point.y + 20, { steps: 5 }); await t.page.waitForTimeout(300)
    await t.page.mouse.up(); await t.page.mouse.move(point.x + 60, point.y + 60, { steps: 3 }); await t.page.waitForTimeout(300)
    const calls = await t.page.evaluate(() => window.__plugin.splice(0))
    const moves = calls.filter(c => c.cmd === 'plugin:window|set_position').map(c => JSON.stringify(c.args.value))
    const result = [moves.length > 0, moves.pop(), calls.filter(c => c.cmd === 'plugin:window|start_dragging').length]
    await t.browser.close()
    return result
  }
  // An empty place of the title bar: an element that is a drag region itself
  const onTitleBar = () => {
    const bar = document.querySelector('#navbar-panel_tour').getBoundingClientRect()
    for (let x = bar.left + 150; x < bar.right; x += 10) {
      if (document.elementFromPoint(x, bar.top + bar.height / 2)?.hasAttribute('data-tauri-drag-region')) return { x, y: bar.top + bar.height / 2 }
    }
  }
  check('Mac: the title bar moves the window by the distance of the mouse, without the drag of Tauri', await macDrag({}, onTitleBar), [true, JSON.stringify({ Logical: { x: 230, y: 120 } }), 0])
  check('and so does an empty place with the title bar hidden, and not after the release', await macDrag(on('isTitleBarHidden'), () => { const h = document.querySelector('[data-split-view-resize-handle]').getBoundingClientRect(); return { x: h.left + h.width / 2, y: 120 } }), [true, JSON.stringify({ Logical: { x: 230, y: 120 } }), 0])


  // Escape
  t = await open(on('isEscapeHidesWindow'))
  check('Escape hides the window', await t.escape(), 1)
  const search = t.page.getByPlaceholder('Find in history...')
  await search.click()
  check('in the empty search', await t.escape(), 1)
  await search.fill('abc'); await t.page.waitForTimeout(500)
  check('with a search: empties it first', [await t.escape(), await search.inputValue()], [0, ''])
  await search.evaluate(e => e.blur())
  await t.page.locator('#navbar-view_tour').click(); await t.page.waitForTimeout(300)
  check('a menu: closes it first', [await t.escape(), await t.page.locator('[role=menu]').count()], [0, 0])
  check('then it hides', await t.escape(), 1)
  await t.page.keyboard.press('Alt+s'); await t.page.waitForTimeout(300)
  check('selecting: ends it first', [await t.escape(), await t.list.getByRole('checkbox').count()], [0, 0])
  check('and then it hides', await t.escape(), 1)
  await t.page.keyboard.press('Alt+s'); await t.page.waitForTimeout(300)
  await t.page.locator('#history-menu-button_tour').click(); await t.page.waitForTimeout(400)
  const open1 = await t.page.locator('[role=menu]').count()
  check('a menu while selecting: closes only the menu', [open1, await t.escape(), await t.page.locator('[role=menu]').count(), await t.list.getByRole('checkbox').count() > 0], [1, 0, 0, true])
  check('then it ends selecting, then it hides', [await t.escape(), await t.list.getByRole('checkbox').count(), await t.escape()], [0, 0, 1])
  await t.page.keyboard.press('ArrowDown'); await t.page.waitForTimeout(300)
  check('an item selected with the keys: ends it first', [await t.escape(), await t.escape()], [0, 1])
  const first = await t.box(t.list.locator('.history-item').nth(2))
  await t.page.mouse.click(first.x + 60, first.y + 12, { button: 'right' }); await t.page.waitForTimeout(400)
  check('a context menu: closes it first', [await t.escape(), await t.page.locator('[role=menu]').count()], [0, 0])
  await t.page.keyboard.press('Shift+Escape')
  check('not with Shift', await t.hidden(), 0)
  await t.browser.close()

  t = await open(on('isEscapeHidesWindow', 'isAppLocked'))
  check('the lock screen: Escape does not hide it', await t.escape(), 0)
  await t.browser.close()

  // Everything, in the smallest window
  t = await open(on('isHistoryTimeHidden', 'isMoreLinesOnRight', 'isBottomBarHidden', 'isTitleBarHidden', 'isEscapeHidesWindow', 'isSmallWindowAllowed', 'isHistoryPanelVisibleOnly'), { viewport: small })
  await picture(t.page, 'smallest')
  const rows = await t.list.locator('.history-item').evaluateAll(e => e.map(x => x.getBoundingClientRect()).filter(r => r.top < 400 && r.bottom > 0).map(r => [r.left, r.right]))
  check('smallest window: all rows fit', rows.length > 3 && rows.every(([l, r]) => l >= 0 && r <= 300), true)
  await t.page.mouse.move(150, 8); await t.page.waitForTimeout(400)
  const close = await t.box(t.page.locator('#navbar-close-window_tour'))
  check('smallest window: the close button fits', close && close.x + close.width <= 300, true)
  await picture(t.page, 'smallest-title')
  await t.browser.close()

  // The card
  t = await open({ isBottomBarHidden: {} })
  await t.page.evaluate(() => { history.pushState({}, '', '/app-settings/preferences'); dispatchEvent(new PopStateEvent('popstate', { state: {} })) }); await t.page.waitForTimeout(1200)
  const names = { isHistoryTimeHidden: 'Hide the times between history items', isMoreLinesOnRight: 'Show the number of hidden lines on the right', isBottomBarHidden: 'Hide the bar below the clipboard history', isHistorySearchHidden: 'Hide the search above the clipboard history', isTitleBarHidden: 'Hide the title bar', isEscapeHidesWindow: 'Hide the window with Escape', isSmallWindowAllowed: 'Allow a smaller window' }
  const before = [], after = []
  for (const [name, text] of Object.entries(names)) {
    const s = t.page.getByRole('switch', { name: text }); await s.scrollIntoViewIfNeeded()
    before.push(await s.getAttribute('aria-checked')); await s.click(); await t.page.waitForTimeout(250)
    after.push(await t.page.evaluate(n => window.__saved[n], name))
  }
  check('settings: only the bar below the history is hidden by default', before, ['false', 'false', 'true', 'false', 'false', 'false', 'false'])
  check('settings: each one is saved', after, [true, true, false, true, true, true, true])
  check('settings: the title bar is hidden at once', await t.bar(), false)
  await t.page.getByRole('switch', { name: names.isTitleBarHidden }).click(); await t.page.waitForTimeout(300)
  check('settings: and is back at once', await t.bar(), true)
  await t.browser.close()

  // The smallest width with the boards, and a long name
  const inside = async width => { const b = await t.box(t.page.locator('#navbar-close-window_tour')); return Boolean(b) && b.x + b.width <= width }
  const name = () => t.page.locator('#navbar-collections_tour').evaluate(e => { const n = e.querySelector('.text-ellipsis'); return n.scrollWidth > n.clientWidth ? 'cut' : 'whole' })
  t = await open({}, { viewport: { width: 720, height: 620 }, collectionTitle: 'The collection of my whole team' })
  check('narrow window: the close button is inside, and the name of the collection gets shorter', [await inside(720), await name()], [true, 'cut'])
  await picture(t.page, 'narrow')
  await t.page.setViewportSize({ width: 1200, height: 700 }); await t.page.waitForTimeout(500)
  check('wide window: the whole name', [await inside(1200), await name()], [true, 'whole'])
  await t.browser.close()

  console.log(`${pass} of ${all} passed`)
  process.exit(pass === all ? 0 : 1)
})().catch(e => { console.log('ERROR', String(e).slice(0, 900)); process.exit(1) })

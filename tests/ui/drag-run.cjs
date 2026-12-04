// Dragging clips on a board with many long clips
const { start, organize, drag, order, rightClick, centre } = require('./drag.cjs')
let pass = 0, all = 0
const check = (name, ok, got) => { all++; if (ok) pass++; console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${got === undefined ? '' : `: ${got}`}`) }
const first = async (page, n = 4) => (await order(page)).slice(0, n).join(' ')
const saved = page => page.evaluate(() => { const last = window.__moves.at(-1); return last ? [...last].sort((a, b) => a.orderNumber - b.orderNumber).map(m => m.itemId).filter(i => i.startsWith('big')).slice(0, 4).join(' ') : '(nothing)' })
;(async () => {
  // Organize Layout: the whole tab
  let t = await start({ count: 60 })
  await organize(t.page, 'tab')
  let r = await drag(t, 'big1', 'big3', { hold: 0, move: 250 })
  check('tab: a hand that moves at once', (await first(t.page)) === 'big0 big2 big3 big1', await first(t.page))
  check('tab: the new order is saved', (await saved(t.page)) === 'big0 big2 big3 big1', await saved(t.page))
  r = await drag(t, 'big2', 'big0', { hold: 300 })
  check('tab: a hand that waits first, and moves up', (await first(t.page)) === 'big2 big0 big3 big1', await first(t.page))

  let before = await t.page.evaluate(() => window.__moves.length)
  let [x, y] = await centre(t.page, 'big3')
  await t.page.mouse.move(x, y); await t.page.mouse.down(); await t.page.waitForTimeout(1300); await t.page.mouse.up(); await t.page.waitForTimeout(400)
  check('tab: holding a clip for a second saves nothing', (await t.page.evaluate(() => window.__moves.length)) === before)

  const board2 = await t.page.getByText('clip21', { exact: true }).last().boundingBox()
  await drag(t, 'big3', [board2.x + 200, board2.y + 12], { move: 800 })
  const boards = await t.page.evaluate(() => Object.fromEntries((window.__moves.at(-1) || []).map(m => [m.itemId, m.parentId])))
  check('tab: to another board', boards.big3 === 'board2', JSON.stringify(boards))

  before = await first(t.page)
  let count = await t.page.evaluate(() => window.__moves.length)
  ;[x, y] = await centre(t.page, 'big0')
  await t.page.mouse.move(x, y); await t.page.mouse.down(); await t.page.mouse.move(x, y + 90, { steps: 12 }); await t.page.waitForTimeout(600)
  const during = await first(t.page)
  await t.page.keyboard.press('Escape'); await t.page.mouse.up(); await t.page.waitForTimeout(1200)
  check('tab: Escape cancels, saves nothing and restores the order', during !== before && (await first(t.page)) === before && (await t.page.evaluate(() => window.__moves.length)) === count, `${before} -> ${during} -> ${await first(t.page)}`)

  // The menu of a clip still opens while organizing, with the right button and with its icon
  const box = await centre(t.page, 'big0')
  await t.page.mouse.move(...box, { steps: 2 }); await t.page.waitForTimeout(200)
  await t.page.mouse.click(...box, { button: 'right' }); await t.page.waitForTimeout(500)
  const items = await t.page.getByRole('menuitem').allInnerTexts()
  check('tab: right click opens the menu of the clip', items.some(i => i.includes('Rename')), items.length)
  await t.page.keyboard.press('Escape'); await t.page.waitForTimeout(300)
  await t.page.getByText('Done Organize').click(); await t.page.waitForTimeout(500)
  // Also after the second on one clip above: it must not have switched on the organizing of one board
  check('tab: done, and no clip can be moved any more', (await t.page.getByText('Done Organize').count()) === 0 && (await t.page.locator('.clip_tour .cursor-grab').count()) === 0)
  await rightClick(t.page, 'big0', 'Rename')
  check('afterwards: rename with the menu', (await t.page.evaluate(() => document.activeElement?.value)) === 'big0', await t.page.evaluate(() => document.activeElement?.value))
  await t.browser.close()

  // Boards, tabs and names use the same start of a drag
  t = await start({ count: 5 })
  await organize(t.page, 'tab')
  const handle = name => t.page.evaluate(name => {
    const header = [...document.querySelectorAll('.board-panel-header_tour')].find(h => h.innerText.trim().toLowerCase().startsWith(name))
    const grip = header.querySelector('.cursor-grab, .cursor-move, [class*=grab]') || header.querySelector('svg')
    const box = grip.getBoundingClientRect()
    return [box.x + box.width / 2, box.y + box.height / 2]
  }, name)
  const boardOrder = () => t.page.evaluate(() => [...document.querySelectorAll('.board-panel-header_tour')].map(h => h.innerText.trim().toLowerCase().split(/\s/)[0]).join(' '))
  const start1 = await boardOrder()
  const down = await t.page.getByText('clip21', { exact: true }).last().boundingBox()
  await drag(t, await handle('board1'), [(await handle('board2'))[0], down.y + 12], { hold: 0 })
  check('tab: move a board', start1 === 'board1 board2' && (await boardOrder()) === 'board2 board1', `${start1} -> ${await boardOrder()}`)
  const tabs = () => t.page.evaluate(() => [...document.querySelectorAll('[role=tab]')].map(e => e.innerText.trim()).filter(n => ['Tab', 'Other'].includes(n)).join(' '))
  const grip = async name => { const box = await t.page.getByRole('tab', { name, exact: true }).locator('.cursor-grab').boundingBox(); return [box.x + box.width / 2, box.y + box.height / 2] }
  const start2 = await tabs()
  const [ox, oy] = await grip('Other')
  await drag(t, await grip('Tab'), [ox + 12, oy], { hold: 0 })
  check('tab: move a tab', start2 === 'Tab Other' && (await tabs()) === 'Other Tab', `${start2} -> ${await tabs()}`)
  if (process.env.SHOT) await t.page.screenshot({ path: process.env.SHOT })
  await rightClick(t.page, 'big1', 'Rename')
  const input = await t.page.locator('input:focus').boundingBox()
  await t.page.keyboard.press('End')
  await t.page.mouse.move(input.x + 12, input.y + input.height / 2); await t.page.mouse.down(); await t.page.mouse.move(input.x + 60, input.y + input.height / 2, { steps: 8 }); await t.page.mouse.up()
  const selected = await t.page.evaluate(() => { const i = document.activeElement; return i.value?.slice(i.selectionStart, i.selectionEnd) })
  check('tab: dragging in the name selects text', Boolean(selected) && 'big1'.includes(selected), selected)
  await t.browser.close()

  // Organize: one board
  t = await start({ count: 60 })
  ;[x, y] = await centre(t.page, 'big2')
  await t.page.mouse.move(x, y, { steps: 2 }); await t.page.waitForTimeout(200)
  await t.page.mouse.down(); await t.page.waitForTimeout(1200); await t.page.mouse.up(); await t.page.waitForTimeout(500)
  check('board: a long press starts organizing', (await t.page.evaluate(() => document.querySelectorAll('[data-drag-handle]').length)) >= 60 || (await t.page.locator('.cursor-grab').count()) >= 60)
  await drag(t, 'big1', 'big3', { hold: 700 })
  check('board: drag after a press of 0.6 seconds', (await first(t.page)) === 'big0 big2 big3 big1', await first(t.page))
  check('board: the new order is saved', (await saved(t.page)) === 'big0 big2 big3 big1', await saved(t.page))
  await t.browser.close()

  // Without organizing, a clip does not move
  t = await start({ count: 10 })
  await drag(t, 'big1', 'big3', { hold: 120 })
  check('normal: a clip is not dragged', (await first(t.page)) === 'big0 big1 big2 big3' && (await saved(t.page)) === '(nothing)')
  await t.browser.close()

  // A slow computer
  t = await start({ count: 120, slow: 4 })
  await organize(t.page, 'tab')
  // With React 19 in development, it starts after more than 3 seconds. In a build, it is as fast as with React 18.
  r = await drag(t, 'big1', 'big7', { end: 5000 })
  check('120 clips on a slow computer: the drag starts', r.start !== null && (await order(t.page)).indexOf('big1') === 7, `${r.start} ms`)
  const menus = await t.page.evaluate(() => {
    // The menu of a clip is in the tree of React, also while it is closed
    const root = document.getElementById('root')
    const found = { clips: 0, menus: 0 }
    const walk = fiber => { for (let f = fiber; f; f = f.sibling) { const p = f.memoizedProps; if (p?.itemId?.startsWith?.('big') && 'setIsShowDetails' in p) found.menus++; if (p?.clip?.id?.startsWith?.('big') && 'isShowOrganizeLayoutValue' in p) found.clips++; walk(f.child) } }
    walk(root[Object.keys(root).find(k => k.startsWith('__reactContainer'))].stateNode.current)
    return found
  })
  check('120 clips: not a menu for each clip', menus.clips >= 120 && menus.menus <= 2, JSON.stringify(menus))
  await t.browser.close()
  console.log(`${pass} of ${all} passed`); process.exit(pass === all ? 0 : 1)
})().catch(e => { console.log('ERROR', String(e).slice(0, 700)); process.exit(1) })

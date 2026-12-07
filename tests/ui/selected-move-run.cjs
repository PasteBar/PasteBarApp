// Selected clips: Copy To and Move To in the menu of the selection (#290). The clips keep the order in which
// they were selected, at the top of the target board. Copies are made one by one, in that order.
const { start } = require('./clips.cjs')
const { rightClick } = require('./drag.cjs')
const fs = require('node:fs')
const path = require('node:path')
let pass = 0, all = 0
const check = (name, got, want) => { all++; const ok = JSON.stringify(got) === JSON.stringify(want); if (ok) pass++; console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}: ${JSON.stringify(got)}${ok ? '' : `   expected: ${JSON.stringify(want)}`}`) }
const PICTURES = process.env.PICTURES

// The tab "Tab" has board1 (clip11-14) and board2 (clip21-23), the tab "Other" has board3 with clip31
async function open() {
  const t = await start(false)
  await t.page.evaluate(() => {
    // As the database: copies get new ids, a new board gets one, and saved moves come back
    const added = []
    window.__commands.duplicate_item = ({ itemId, boardId, tabId }) => { added.push({ from: itemId, itemId: `copy-${itemId}`, name: `Copy of ${itemId}`, parentId: boardId, tabId, orderNumber: 0 }); return `copy-${itemId}` }
    window.__commands.create_item = ({ item }) => { added.push({ from: 'board3', itemId: 'newboard', name: item.name, parentId: null, tabId: item.tabId, orderNumber: 0, isBoard: true, isClip: false }); return 'newboard' }
    const get = window.__commands.get_active_collection_with_clips
    window.__commands.get_active_collection_with_clips = args => {
      const data = JSON.parse(JSON.stringify(get(args)))
      for (const { from, ...row } of added) data.clips.push({ ...data.clips.find(c => c.itemId === from), ...row })
      const moves = window.__calls.filter(s => s.startsWith('update_moved_clips_in_collection')).map(s => JSON.parse(s.slice(s.indexOf(':') + 1)).updatedMoveClips).flat()
      for (const m of moves) Object.assign(data.clips.find(c => c.itemId === m.itemId) || {}, { parentId: m.parentId, tabId: m.tabId, orderNumber: m.orderNumber })
      return data
    }
    window.__ipc = []
    const ipc = window.__TAURI_IPC__
    window.__TAURI_IPC__ = m => { if (['duplicate_item', 'create_item', 'update_moved_clips_in_collection'].includes(m.cmd)) window.__ipc.push({ cmd: m.cmd, ...JSON.parse(JSON.stringify(m)) }); return ipc(m) }
  })
  return t
}

const select = async (page, names) => { for (const name of names) await rightClick(page, name, 'Select') }
const selectionMenu = async (page, count, ...steps) => {
  await page.locator('button', { has: page.locator('.absolute', { hasText: new RegExp(`^${count}$`) }) }).first().click()
  await page.waitForTimeout(400)
  for (const step of steps) {
    const item = page.getByRole('menuitem', { name: step, exact: true }).first()
    await item.waitFor({ timeout: 10000 })
    if (step === steps.at(-1)) await item.click()
    // By keyboard: a mouse on its way to a submenu can open the item it passes over
    else { await item.focus(); await item.press('ArrowRight'); await page.waitForTimeout(300) }
  }
  await page.waitForTimeout(1500)
}
// The last order saved for each clip of a board
const saved = page => page.evaluate(() => {
  const last = {}
  for (const c of window.__ipc.filter(c => c.cmd === 'update_moved_clips_in_collection')) for (const m of c.updatedMoveClips) last[m.itemId] = m
  return last
})
const onBoard = (moves, board) => Object.values(moves).filter(m => m.parentId === board).sort((a, b) => a.orderNumber - b.orderNumber).map(m => `${m.tabId}/${m.itemId}`)
// The clips on the page, in their order, and whether these come one after the other
const shown = page => page.evaluate(() => [...document.querySelectorAll('.clip_tour')].map(c => c.innerText.trim().split('\n')[0].trim()))
const inRow = async (page, names) => (await shown(page)).join('|').includes(names.join('|'))
const activeTab = page => page.evaluate(() => [...document.querySelectorAll('[role=tab][data-state=active]')].map(e => e.innerText.trim()).find(n => ['Tab', 'Other'].includes(n)))

;(async () => {
  // The menu, with the texts of the menu of one clip
  let t = await open()
  await select(t.page, ['clip12', 'clip11'])
  await t.page.locator('button', { has: t.page.locator('.absolute', { hasText: /^2$/ }) }).first().click()
  await t.page.waitForTimeout(400)
  const items = await t.page.getByRole('menuitem').allInnerTexts()
  const star = items.findIndex(s => s.trim() === 'Star Selected')
  check('Copy To and Move To come after Star Selected', items.slice(star + 1, star + 3).map(s => s.trim()), ['Copy To ...', 'Move To ...'])
  const copyTo = t.page.getByRole('menuitem', { name: 'Copy To ...', exact: true })
  await copyTo.hover(); await copyTo.press('ArrowRight'); await t.page.waitForTimeout(400)
  check('Copy To has Tab... and Board...', ['Tab...', 'Board...'].map(n => n), (await t.page.getByRole('menuitem').allInnerTexts()).map(s => s.trim()).filter(s => ['Tab...', 'Board...'].includes(s)))
  if (PICTURES) { fs.mkdirSync(PICTURES, { recursive: true }); await t.page.screenshot({ path: path.join(PICTURES, 'selected-copy-to.png') }) }
  await t.page.keyboard.press('Escape'); await t.page.keyboard.press('Escape')
  await t.page.waitForTimeout(300)

  // Move To > Tab > Other > board3: in the order of the selection, before clip31, and the tab opens
  await selectionMenu(t.page, 2, 'Move To ...', 'Tab...', 'Other', 'board3')
  let moves = await saved(t.page)
  check('Move To > Tab > Other > board3: in the order of the selection, at the top', onBoard(moves, 'board3'), ['t2/clip12', 't2/clip11', 't2/clip31'])
  check('Move To: on the page in that order, in the other tab', await inRow(t.page, ['clip12', 'clip11', 'clip31']), true)
  check('Move To: no copies and no new board', await t.page.evaluate(() => window.__ipc.filter(c => c.cmd !== 'update_moved_clips_in_collection').length), 0)
  check('Move To: the other tab is open, and nothing is selected any more', [await activeTab(t.page), await t.page.locator('button', { has: t.page.locator('.absolute', { hasText: /^2$/ }) }).count()], ['Other', 0])
  await t.browser.close()

  // Copy To > Board > board2: one copy after the other, in the order of the selection, at the top
  t = await open()
  await select(t.page, ['clip13', 'clip11'])
  await selectionMenu(t.page, 2, 'Copy To ...', 'Board...', 'board2')
  await t.page.waitForTimeout(600)
  const copies = await t.page.evaluate(() => window.__ipc.filter(c => c.cmd === 'duplicate_item').map(c => `${c.itemId}>${c.tabId}/${c.boardId}`))
  check('Copy To > Board > board2: copies in the order of the selection', copies, ['clip13>t1/board2', 'clip11>t1/board2'])
  moves = await saved(t.page)
  check('Copy To: the copies at the top of board2, the clips of board2 after them', onBoard(moves, 'board2'), ['t1/copy-clip13', 't1/copy-clip11', 't1/clip21', 't1/clip22', 't1/clip23'])
  check('Copy To: on the page, the copies at the top of board2', await inRow(t.page, ['Copy of clip13', 'Copy of clip11', 'clip21', 'clip22', 'clip23']), true)
  check('Copy To: the originals stay where they are', [moves.clip13, moves.clip11], [undefined, undefined])
  await t.browser.close()

  // Copy To > Tab > Other: the tab has no board for moved clips, so one is made, first, with the copies on it
  t = await open()
  await select(t.page, ['clip21', 'clip14'])
  await selectionMenu(t.page, 2, 'Copy To ...', 'Tab...', 'Other')
  await t.page.waitForTimeout(600)
  const created = await t.page.evaluate(() => window.__ipc.filter(c => c.cmd === 'create_item').map(c => `${c.item.name}/${c.item.tabId}`))
  check('Copy To > Tab > Other: a board for moved clips is made in that tab', created, ['Moved Clips Panel/t2'])
  moves = await saved(t.page)
  check('Copy To > Tab: the new board comes first in the tab', [moves.newboard?.orderNumber, moves.board3?.orderNumber], [0, 1])
  check('Copy To > Tab: the copies on it, in the order of the selection', onBoard(moves, 'newboard'), ['t2/copy-clip21', 't2/copy-clip14'])
  check('Copy To > Tab: on the page, the new board first with the copies, then board3', await inRow(t.page, ['Copy of clip21', 'Copy of clip14', 'clip31']), true)
  check('Copy To > Tab: the other tab is open', await activeTab(t.page), 'Other')
  await t.browser.close()

  // Move To > Board > board2, in the same tab, from both boards
  t = await open()
  await select(t.page, ['clip11', 'clip22'])
  await selectionMenu(t.page, 2, 'Move To ...', 'Board...', 'board2')
  moves = await saved(t.page)
  check('Move To > Board > board2: the selection at the top, the others keep their order', onBoard(moves, 'board2'), ['t1/clip11', 't1/clip22', 't1/clip21', 't1/clip23'])
  check('Move To > Board: on the page in that order', await inRow(t.page, ['clip11', 'clip22', 'clip21', 'clip23']), true)
  check('Move To > Board: the tab stays', await activeTab(t.page), 'Tab')
  await t.browser.close()

  console.log(`${pass} of ${all} passed`)
  process.exit(pass === all ? 0 : 1)
})()

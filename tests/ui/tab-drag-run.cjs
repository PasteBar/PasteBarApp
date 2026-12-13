// A clip dragged to another tab: held over the tab, the tab opens with the clip in its first board,
// and the clip can be dropped on any board there. No board for moved clips is made.
const { start, extraInit } = require('./clips.cjs')
const { chromium, fakeTauri } = require('./harness.cjs')
const tauri2 = require('./tauri2.cjs')
const { rightClick } = require('./drag.cjs')
let pass = 0, all = 0
const check = (name, got, want) => { all++; const ok = JSON.stringify(got) === JSON.stringify(want); if (ok) pass++; console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}: ${JSON.stringify(got)}${ok ? '' : `   expected: ${JSON.stringify(want)}`}`) }

// The tab "Tab" has board1 and board2, the tab "Other" has board3 with clip31
const CASES = [
  ['whole tab organized: held over the tab, then dropped on a board', 'clip12', 'board', 'tab'],
  ['one board organized: held over the tab, then dropped on a board', 'clip12', 'board', 'board'],
  ['one board organized: dropped on the tab at once', 'clip13', 'quick', 'board'],
  ['one board organized: held over the tab, then released on it', 'clip11', 'tab', 'board'],
  ['one board organized: Escape after the tab opened', 'clip12', 'escape', 'board'],
  ['one board organized: only passing over the tab', 'clip12', 'pass', 'board'],
]

;(async () => {
  for (const [name, clip, how, mode] of CASES) {
    const t = await start(false)
    const { page } = t
    // As the database: the clips come back with the moves that were saved
    await page.evaluate(() => {
      const get = window.__commands.get_active_collection_with_clips
      window.__commands.get_active_collection_with_clips = args => {
        const data = JSON.parse(JSON.stringify(get(args)))
        const moves = window.__calls.filter(s => s.startsWith('update_moved_clips_in_collection')).map(s => JSON.parse(s.slice(s.indexOf(':') + 1)).updatedMoveClips).flat()
        for (const m of moves) Object.assign(data.clips.find(c => c.itemId === m.itemId) || {}, { parentId: m.parentId, tabId: m.tabId, orderNumber: m.orderNumber })
        return data
      }
    })
    if (mode === 'tab') await rightClick(page, 'Tab', 'Organize Layout')
    else await rightClick(page, clip, 'Manage ...', 'Organize')

    // Mouse events as from a hand, which the drag of the boards takes
    const cdp = await page.context().newCDPSession(page)
    let at = [0, 0], isDown = false
    const send = (type, x, y) => cdp.send('Input.dispatchMouseEvent', { type, x, y, button: 'left', buttons: type === 'mouseReleased' ? 0 : isDown ? 1 : 0, clickCount: type === 'mouseMoved' ? 0 : 1 })
    const move = async (x, y, steps = 1) => { const [x0, y0] = at; for (let i = 1; i <= steps; i++) { await send('mouseMoved', x0 + ((x - x0) * i) / steps, y0 + ((y - y0) * i) / steps); await page.waitForTimeout(16) } at = [x, y] }
    const down = async () => { isDown = true; await send('mousePressed', ...at) }
    const up = async () => { isDown = false; await send('mouseReleased', ...at) }

    const card = name => page.evaluate(name => {
      const c = [...document.querySelectorAll('.clip_tour')].find(c => c.innerText.trim().split('\n').some(l => l.trim() === name))
      if (!c) return null
      const b = c.getBoundingClientRect()
      return [b.x + b.width / 2, b.y + 14]
    }, name)
    const tabBox = await page.getByRole('tab', { name: 'Other' }).boundingBox()
    const [tx, ty] = [tabBox.x + tabBox.width / 2, tabBox.y + tabBox.height / 2]
    const openTab = () => page.evaluate(() => [...document.querySelectorAll('[role=tab][data-state=active]')].map(e => e.innerText.trim()).find(n => ['Tab', 'Other'].includes(n)))
    const isShown = () => page.evaluate(c => [...document.querySelectorAll('.clip_tour')].some(e => e.innerText.trim().split('\n').some(l => l.trim() === c)), clip)

    const [x, y] = await card(clip)
    await page.evaluate(() => { window.__calls.length = 0 })
    await move(x, y); await down(); await page.waitForTimeout(750)
    await move(x + 10, y + 5, 3); await move(tx, ty, 15)

    if (how === 'quick') {
      await page.waitForTimeout(200)
      check(`${name}: the tab is not open yet`, await openTab(), 'Tab')
      await up()
    } else if (how === 'pass') {
      await page.waitForTimeout(250)
      await move(x, y, 10); await page.waitForTimeout(900)
      check(`${name}: the tab stays closed`, [await openTab(), await isShown()], ['Tab', true])
      await up()
    } else {
      await page.waitForTimeout(1100)
      check(`${name}: the tab opens while the clip is held over it, with the clip`, [await openTab(), await isShown()], ['Other', true])
      if (how === 'board') {
        const [bx, by] = await card('clip31')
        await move(bx, by + 6, 12); await page.waitForTimeout(500)
      }
      if (how === 'escape') await page.keyboard.press('Escape')
      await up()
    }
    await page.waitForTimeout(1600)

    const saved = await page.evaluate(c => {
      const moves = window.__calls.filter(s => s.startsWith('update_moved_clips_in_collection')).map(s => JSON.parse(s.slice(s.indexOf(':') + 1)).updatedMoveClips).flat()
      const mine = moves.filter(m => m.itemId === c).at(-1)
      return { tab: mine?.tabId ?? null, board: mine?.parentId ?? null, newBoards: window.__calls.filter(s => s.startsWith('create_item')).length }
    }, clip)
    if (how === 'escape') {
      check(`${name}: nothing is saved`, saved, { tab: null, board: null, newBoards: 0 })
      await page.getByRole('tab', { name: 'Tab' }).click(); await page.waitForTimeout(800)
      check(`${name}: the clip is back where it was`, await isShown(), true)
    } else if (how === 'pass') {
      check(`${name}: nothing goes to the other tab`, [saved.tab !== 't2', saved.newBoards], [true, 0])
    } else {
      check(`${name}: saved in the other tab, on its board, without a new board`, saved, { tab: 't2', board: 'board3', newBoards: 0 })
      check(`${name}: the other tab is open with the clip`, [await openTab(), await isShown()], ['Other', true])
    }
    await t.browser.close()
  }
  // Onto a sub-board: an empty one in this tab, and one in another tab after holding the clip over it
  for (const [name, target, overTab, want] of [['empty sub-board in this tab', 'Sub2', false, 't1/sub2'], ['sub-board in another tab', 'Sub3', true, 't2/sub3']]) {
    const browser = await chromium.launch({ channel: 'chrome', headless: true })
    const page = await browser.newPage({ viewport: { width: 1500, height: 900 } })
    page.on('pageerror', e => console.log('   page error:', String(e).slice(0, 200)))
    await page.addInitScript(fakeTauri, { total: 20, pinned: 0, autoUpdate: true })
    await page.addInitScript(() => { window.__TAURI_METADATA__ = { __windows: [{ label: 'main' }], __currentWindow: { label: 'main' } } })
    await page.addInitScript(extraInit, { multiple: false, settings: { appToursSkippedList: { valueText: 'all' }, appToursCompletedList: { valueText: 'WHATS_NEW_0_8_1_TOUR' } }, items: [] })
    await page.addInitScript(() => {
      const get = window.__commands.get_active_collection_with_clips
      window.__commands.get_active_collection_with_clips = args => {
        const data = JSON.parse(JSON.stringify(get(args)))
        const board = data.clips.find(c => c.itemId === 'board2')
        data.clips.push({ ...board, itemId: 'sub2', name: 'sub2', parentId: 'board2', tabId: 't1', orderNumber: 5 })
        data.clips.push({ ...board, itemId: 'sub3', name: 'sub3', parentId: 'board3', tabId: 't2', orderNumber: 5 })
        const moves = window.__calls.filter(s => s.startsWith('update_moved_clips_in_collection')).map(s => JSON.parse(s.slice(s.indexOf(':') + 1)).updatedMoveClips).flat()
        for (const m of moves) Object.assign(data.clips.find(c => c.itemId === m.itemId) || {}, { parentId: m.parentId, tabId: m.tabId, orderNumber: m.orderNumber })
        return data
      }
    })
    await page.addInitScript(tauri2.shim, tauri2.options())
    await page.goto(process.env.QP_URL + '/history')
    await page.waitForTimeout(4000)
    const skip = page.getByText('Skip All Tours')
    if (await skip.count()) await skip.first().click()
    await rightClick(page, 'Tab', 'Organize Layout')
    const cdp = await page.context().newCDPSession(page)
    let at = [0, 0], isDown = false
    const send = (type, x, y) => cdp.send('Input.dispatchMouseEvent', { type, x, y, button: 'left', buttons: type === 'mouseReleased' ? 0 : isDown ? 1 : 0, clickCount: type === 'mouseMoved' ? 0 : 1 })
    const move = async (x, y, steps = 1) => { const [x0, y0] = at; for (let i = 1; i <= steps; i++) { await send('mouseMoved', x0 + ((x - x0) * i) / steps, y0 + ((y - y0) * i) / steps); await page.waitForTimeout(16) } at = [x, y] }
    // The middle of the empty part of the sub-board, below its name
    const subBoard = name => page.evaluate(name => {
      const title = [...document.querySelectorAll('*')].find(e => e.childElementCount === 0 && e.textContent.trim().toLowerCase() === name.toLowerCase())
      let box = title.parentElement
      while (box && box.getBoundingClientRect().height < 50) box = box.parentElement
      const b = box.getBoundingClientRect()
      return [b.x + b.width / 2, b.y + b.height - 15]
    }, name)
    const clipBox = await page.evaluate(() => { const c = [...document.querySelectorAll('.clip_tour')].find(c => c.innerText.trim().split('\n')[0].trim() === 'clip12'); const b = c.getBoundingClientRect(); return [b.x + b.width / 2, b.y + 14] })
    await page.evaluate(() => { window.__calls.length = 0 })
    await move(...clipBox); isDown = true; await send('mousePressed', ...at); await page.waitForTimeout(200)
    await move(clipBox[0] + 10, clipBox[1] + 5, 3)
    if (overTab) {
      const tab = await page.getByRole('tab', { name: 'Other' }).boundingBox()
      await move(tab.x + tab.width / 2, tab.y + tab.height / 2, 15); await page.waitForTimeout(1100)
    }
    const [sx, sy] = await subBoard(target)
    await move(sx, sy, 20); await page.waitForTimeout(700)
    isDown = false; await send('mouseReleased', ...at); await page.waitForTimeout(1600)
    const saved = await page.evaluate(() => {
      const moves = window.__calls.filter(s => s.startsWith('update_moved_clips_in_collection')).map(s => JSON.parse(s.slice(s.indexOf(':') + 1)).updatedMoveClips).flat()
      const mine = moves.filter(m => m.itemId === 'clip12').at(-1)
      return mine ? `${mine.tabId}/${mine.parentId}` : null
    })
    check(`sub-board: ${name}`, saved, want)
    await browser.close()
  }

  // The menu of a clip: Move To > Tab > a tab > one of its boards, or a tab without boards
  for (const [tab, board] of [['Other', 'board3'], ['Empty', null]]) {
    const browser = await chromium.launch({ channel: 'chrome', headless: true })
    const page = await browser.newPage({ viewport: { width: 1500, height: 900 } })
    page.on('pageerror', e => console.log('   page error:', String(e).slice(0, 200)))
    await page.addInitScript(fakeTauri, { total: 20, pinned: 0, autoUpdate: true })
    await page.addInitScript(() => { window.__TAURI_METADATA__ = { __windows: [{ label: 'main' }], __currentWindow: { label: 'main' } } })
    await page.addInitScript(extraInit, { multiple: false, settings: { appToursSkippedList: { valueText: 'all' }, appToursCompletedList: { valueText: 'WHATS_NEW_0_8_1_TOUR' } }, items: [] })
    // A third tab, without boards
    await page.addInitScript(() => {
      const get = window.__commands.get_active_collection_with_clips
      window.__commands.get_active_collection_with_clips = args => {
        const data = JSON.parse(JSON.stringify(get(args)))
        data.tabs.push({ ...data.tabs[1], tabId: 't3', tabName: 'Empty', tabOrderNumber: 3 })
        return data
      }
    })
    await page.addInitScript(tauri2.shim, tauri2.options())
    await page.goto(process.env.QP_URL + '/history')
    await page.waitForTimeout(4000)
    await page.evaluate(() => { window.__calls.length = 0 })
    await rightClick(page, 'clip12', 'Manage ...', 'Move To ...', 'Tab...', tab, ...(board ? [board] : []))
    const saved = await page.evaluate(() => {
      const moves = window.__calls.filter(s => s.startsWith('update_moved_clips_in_collection')).map(s => JSON.parse(s.slice(s.indexOf(':') + 1)).updatedMoveClips).flat()
      const mine = moves.filter(m => m.itemId === 'clip12').at(-1)
      const created = window.__calls.filter(s => s.startsWith('create_item')).map(s => JSON.parse(s.slice(s.indexOf(':') + 1)).item?.name)
      return { tab: mine?.tabId ?? null, board: mine?.parentId ?? null, created }
    })
    if (board) check(`menu: Move To > Tab > ${tab} > ${board}`, saved, { tab: 't2', board: 'board3', created: [] })
    else check(`menu: Move To > Tab > ${tab} (no boards): a board for moved clips is made, the clip goes on it`, [saved.tab, saved.created], ['t3', ['Moved Clips Panel']])
    await browser.close()
  }

  console.log(`${pass} of ${all} passed`)
  process.exit(pass === all ? 0 : 1)
})()

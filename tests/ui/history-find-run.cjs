// Ctrl+F goes to the search of the page, the arrow keys go through the found items, and a copy ends the search
const { start, openClips } = require('./clips.cjs')
let pass = 0, all = 0
const check = (name, got, want) => { all++; const ok = JSON.stringify(got) === JSON.stringify(want); if (ok) pass++; console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}: ${JSON.stringify(got)}${ok ? '' : `   expected: ${JSON.stringify(want)}`}`) }
const bool = valueBool => ({ valueBool })

async function open(settings = {}, options = {}) {
  const t = await start(false, { settings, ...options })
  const { page } = t
  await page.evaluate(() => window.addEventListener('keydown', e => setTimeout(() => { window.__prevented = e.defaultPrevented })))
  const wait = ms => page.waitForTimeout(ms)
  const press = async (key, ms = 350) => { await page.keyboard.press(key); await wait(ms) }
  // The field with the cursor, and whether the browser did nothing
  const focus = () => page.evaluate(() => document.activeElement?.placeholder || document.activeElement?.id || null)
  const find = async (key = 'Control+f') => { await page.evaluate(() => { window.__prevented = null }); await press(key); return [await focus(), await page.evaluate(() => window.__prevented)] }
  const calls = () => page.evaluate(() => window.__calls.splice(0).filter(c => /istoryId|show_window|copy_text/.test(c)).map(c => `${c.split(':')[0]} ${c.match(/"(h\d+|history|main)"/)?.[1] ?? ''}`.trim()))
  const term = () => page.getByPlaceholder('Find in history...').inputValue()
  const selected = () => page.evaluate(() => document.querySelector('#history-list_tour [role=option][aria-selected=true]')?.innerText.match(/item \d+/)?.[0] ?? null)
  const found = () => page.locator('#side-panel_tour').getByText(/found$/i).count()
  const rows = () => page.locator('#history-list_tour .history-item').count()
  const go = async path => { await page.evaluate(p => { history.pushState({}, '', p); dispatchEvent(new PopStateEvent('popstate', { state: {} })) }, path); await wait(1200) }
  await calls()
  return { ...t, wait, press, focus, find, calls, term, selected, found, rows, go }
}

const HISTORY = 'Find in history...'
;(async () => {
  let t = await open()
  check('Ctrl+F', await t.find(), [HISTORY, true])
  check('the other keys of the search of the browser do nothing', [(await t.find('F3'))[1], (await t.find('Control+g'))[1]], [true, true])
  await t.page.keyboard.type('item 1'); await t.wait(700)
  await t.page.mouse.click(900, 860); await t.find(); await t.page.keyboard.type('x'); await t.wait(100)
  check('again: the text is selected, for the next one', await t.term(), 'x')

  // The found items
  await t.find(); await t.page.keyboard.type('item 1'); await t.wait(700)
  const all1 = await t.rows()
  await t.press('ArrowDown'); const first = await t.selected()
  await t.press('ArrowDown'); const second = await t.selected()
  await t.press('ArrowUp'); const back = await t.selected()
  check('arrow down goes to the first one, and on, and up again', [await t.found(), Boolean(first), second !== first, back === first, await t.focus() === HISTORY], [1, true, true, true, false])
  await t.press('ArrowUp')
  check('up from the first one: back to the search', [await t.focus(), await t.selected(), await t.term()], [HISTORY, null, 'item 1'])
  await t.press('ArrowDown'); await t.press('ArrowDown'); const copied = await t.selected()
  await t.calls(); await t.press('Enter', 1700)
  check('Enter copies it, and the normal history is back', [(await t.calls()).map(c => c.split(' ')[0]), await t.term(), await t.found(), await t.selected(), copied === second], [['copy_history_item'], '', 0, null, true])
  check('also all items', await t.rows() >= all1, true)

  // Faster than the search
  await t.page.evaluate(() => { window.__searchDelay = 500 })
  await t.find(); await t.page.keyboard.type('item 7'); await t.press('ArrowDown', 200)
  check('arrow down before the items are found: waits', [await t.selected(), await t.focus()], [null, HISTORY])
  await t.wait(1100)
  check('then goes to the first found one', await t.selected(), 'item 7')
  await t.page.evaluate(() => { window.__searchDelay = 0 })
  await t.calls(); await t.press('Alt+Enter', 2500)
  check('Alt+Enter pastes it, and the normal history is back', [(await t.calls()).map(c => c.split(' ')[0]), await t.term(), await t.found()], [['copy_paste_history_item'], '', 0])
  await t.find(); await t.page.keyboard.type('nothing like this'); await t.wait(700); await t.press('ArrowDown', 600)
  check('nothing is found: the cursor stays', [await t.focus(), await t.selected()], [HISTORY, null])

  // A filter is chosen, and the answer is not there yet
  await t.find(); await t.page.keyboard.type('item 1'); await t.wait(700)
  await t.page.locator('#history-find_tour button').last().click(); await t.wait(400)
  await t.page.evaluate(() => { window.__searchDelay = 1500 })
  await t.page.locator('[role=menu]').getByText('Text', { exact: true }).first().click(); await t.press('Escape', 300)
  await t.page.getByPlaceholder(HISTORY).focus(); await t.press('ArrowDown', 200)
  const early = await t.selected(); await t.wait(1800)
  check('arrow down right after choosing a filter: waits for the answer', [early, Boolean(await t.selected())], [null, true])
  await t.page.evaluate(() => { window.__searchDelay = 0 })
  await t.press('Enter', 1700)
  check('Enter: the filter is off too', [await t.term(), await t.found()], ['', 0])

  // With the mouse
  await t.find(); await t.page.keyboard.type('item 1'); await t.wait(700); await t.calls()
  await t.page.locator('#history-list_tour .history-item').nth(1).dblclick({ position: { x: 60, y: 12 } }); await t.wait(1700)
  check('a double click copies, and the normal history is back', [(await t.calls()).map(c => c.split(' ')[0]), await t.term(), await t.found()], [['copy_history_item'], '', 0])
  await t.find(); await t.page.keyboard.type('item 1'); await t.wait(700)
  await t.page.locator('#history-list_tour .history-item').nth(1).dblclick({ position: { x: 60, y: 12 } })
  await t.find(); await t.page.keyboard.type('item 2'); await t.wait(1700)
  check('somebody types the next text at once: it stays', [await t.term(), await t.found()], ['item 2', 1])
  await t.page.locator('#side-panel_tour').getByText(/found$/i).first().click(); await t.wait(600)
  await t.page.mouse.click(900, 860); await t.wait(200)

  await t.find(); await t.page.keyboard.type('item 1'); await t.wait(700); await t.calls()
  await t.press('ArrowDown', 100); await t.press('Enter', 50); await t.find(); await t.page.keyboard.type('item 2'); await t.press('Control+1', 1500)
  check('a second copy that is ignored: the next text stays', [(await t.calls()).length, await t.term()], [1, 'item 2'])
  await t.page.locator('#side-panel_tour').getByText(/found$/i).first().click(); await t.wait(600)
  await t.page.mouse.click(900, 860); await t.wait(200)

  // As before without a search
  await t.press('ArrowDown'); const one = await t.selected(); await t.press('ArrowDown')
  check('without a search: the arrow keys as before', [Boolean(one), await t.selected() !== one], [true, true])
  await t.press('Escape')

  // Other pages
  await t.go('/app-settings/preferences')
  check('settings: their search', await t.find(), ['Find settings ...', true])
  await t.go('/menu')
  check('Paste Menu without items: only no search of the browser', (await t.find())[1], true)
  await t.go('/history')

  // Open clips
  const clip = await t.page.getByText('clip11', { exact: true }).first().boundingBox()
  await t.page.keyboard.down('Shift'); await t.page.mouse.click(clip.x + 8, clip.y + clip.height / 2); await t.page.keyboard.up('Shift'); await t.wait(500)
  check('a clip is open', await openClips(t.page), 'clip11')
  const inClip = await t.find()
  check('then it searches in the clip', [/find/i.test(inClip[0] ?? ''), inClip[0] !== HISTORY, inClip[1]], [true, true, true])
  await t.press('Escape'); await t.page.mouse.move(150, 400); await t.wait(200)
  check('but in the history with the mouse on it', await t.find(), [HISTORY, true])
  await t.browser.close()

  // One click, and the hidden search
  t = await open({ isSingleClickToCopyPaste: bool(true), isHistorySearchHidden: bool(true) })
  const input = t.page.getByPlaceholder(HISTORY)
  check('hidden search: not there', await input.isVisible(), false)
  check('Ctrl+F shows it', [await t.find(), await input.isVisible()], [[HISTORY, true], true])
  await t.page.keyboard.type('item 1'); await t.wait(700); await t.calls()
  await t.page.locator('#history-list_tour .history-item').nth(1).click({ position: { x: 60, y: 12 } }); await t.page.mouse.move(900, 860); await t.wait(2600)
  check('a click copies, and it is hidden again', [(await t.calls()).map(c => c.split(' ')[0]), await input.inputValue(), await input.isVisible()], [['copy_history_item'], '', false])
  await t.find(); await t.page.keyboard.type('item 1'); await t.wait(700); await t.press('ArrowDown')
  check('arrow down: stays while there are found items', [Boolean(await t.selected()), await input.isVisible()], [true, true])
  await t.press('Enter', 2600)
  check('Enter: hidden again', [await input.inputValue(), await input.isVisible()], ['', false])
  await t.browser.close()

  // One click, and the search is always there
  t = await open({ isSingleClickToCopyPaste: bool(true) })
  await t.find(); await t.page.keyboard.type('item 1'); await t.wait(700); await t.calls()
  await t.page.locator('#history-list_tour .history-item').nth(1).click({ position: { x: 60, y: 12 } }); await t.wait(1700)
  check('a click copies, and the normal history is back', [(await t.calls()).map(c => c.split(' ')[0]), await t.term(), await t.found()], [['copy_history_item'], '', 0])
  await t.browser.close()

  // On a Mac, Ctrl+F moves the cursor
  t = await open({}, { system: 'Macintosh; Intel Mac OS X 10_15_7' })
  check('Mac: no search of the browser with Cmd+F, and Ctrl+F is left to the text', [(await t.find('Meta+f'))[1], (await t.find('Control+f'))[1]], [true, false])
  await t.browser.close()

  // The history is in its own window
  t = await open({ isSplitView: bool(true) })
  await t.page.evaluate(() => { window.__calls.length = 0 })
  check('split, main window: no search of the browser', (await t.find())[1], true)
  check('opens the history window, and tells it', [await t.calls(), await t.page.evaluate(() => Boolean(localStorage.getItem('find-in-history-asked-at')))], [['show_window history'], true])
  await t.browser.close()
  console.log(`${pass} of ${all} passed`); process.exit(pass === all ? 0 : 1)
})().catch(e => { console.log('ERROR', String(e).slice(0, 600), `${pass} of ${all}`); process.exit(1) })

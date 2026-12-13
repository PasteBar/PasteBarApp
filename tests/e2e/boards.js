// Checks the boards of 0.8.0 in the real program: a clip dragged to another tab and onto sub-boards, Move To > Tab in
// the menu of a clip, the size of the pinned board, Board Sizes Reset, and the announcement.
//   node boards.js <debug program with an identifier that contains "compare"> <identifier>
const os = require('node:os')
const path = require('node:path')
const { DatabaseSync } = require('node:sqlite')
const { App, sleep, goTo, press } = require('./lib/app')
const { addData, id, COLLECTION } = require('./lib/data')
const { Win } = require('./lib/win')

const [exe, identifier] = process.argv.slice(2)
const work = path.join(os.tmpdir(), 'pastebar-e2e-boards')
const win = new Win()
const app = new App({
  exe: path.resolve(exe),
  version: 'v2',
  identifier,
  work,
  port: 9373,
  win,
})
process.on('exit', () => {
  app.kill()
  app.removeFromAutostart()
})

let failed = 0
function equal(name, got, want) {
  const isEqual = JSON.stringify(got) === JSON.stringify(want)
  if (!isEqual) failed++
  console.log(
    isEqual ? 'ok  ' : 'FAIL',
    name,
    isEqual ? '' : `got ${JSON.stringify(got)}, want ${JSON.stringify(want)}`
  )
}

const DATE = {
  created_at: 1700000000000,
  created_date: '2023-11-14 22:13:20',
  updated_at: 1700000000000,
  updated_date: '2023-11-14 22:13:20',
}
const TAB2 = id('e2eTab', 2)
const TAB3 = id('e2eTab', 3)

/** A second tab with a board, a sub-board and a clip, a third one without boards, and an empty sub-board in the first */
function addBoards(dbFile, { boards, tab_id }) {
  const db = new DatabaseSync(dbFile)
  const insert = (table, row) => {
    const keys = Object.keys(row)
    db.prepare(
      `INSERT INTO ${table} (${keys.join(',')}) VALUES (${keys.map(() => '?').join(',')})`
    ).run(...keys.map(k => (typeof row[k] === 'boolean' ? Number(row[k]) : row[k])))
  }
  let n = 0
  const item = (name, tab, parent, order, o) => {
    const item_id = id('e2eBoards', ++n)
    insert('items', { item_id, name, description: '', is_text: true, ...DATE, ...o })
    insert('collection_clips', {
      collection_id: COLLECTION,
      item_id,
      tab_id: tab,
      parent_id: parent,
      order_number: order,
    })
    return item_id
  }
  insert('tabs', {
    tab_id: TAB2,
    collection_id: COLLECTION,
    tab_name: 'Other tab',
    tab_order_number: 10,
    tab_color: 'green',
    tab_layout_split: 2,
  })
  insert('tabs', {
    tab_id: TAB3,
    collection_id: COLLECTION,
    tab_name: 'Empty tab',
    tab_order_number: 11,
    tab_color: 'red',
    tab_layout_split: 2,
  })
  const other = item('Other board', TAB2, null, 0, { is_board: true, layout_split: 1 })
  const sub = item('Sub board', TAB2, other, 1, { is_board: true, layout_split: 1 })
  item('Other clip', TAB2, other, 0, { is_clip: true, value: 'other' })
  const emptySub = item('Empty sub', tab_id, boards[1], 0, {
    is_board: true,
    layout_split: 1,
  })
  db.close()
  return { other, sub, emptySub, first: boards[0] }
}

// Each start empties the list of errors
const errors = []
const keepErrors = () =>
  errors.push(...app.errors.filter(e => !/img-srcset|Content-Security/.test(e)))
const restart = async () => {
  keepErrors()
  await app.restart()
}

const set = async values => {
  for (const [name, value] of Object.entries(values)) await app.setting(name, value)
}
const clips = async () => {
  const { clips } = await app.invoke('get_active_collection_with_clips')
  return Object.fromEntries(clips.map(c => [c.name, c]))
}
const where = async name => {
  const clip = (await clips())[name]
  return clip ? `${clip.tabId}/${clip.parentId}` : null
}

async function main() {
  await app.clean()
  await app.start()
  await set({
    isHistoryEnabled: false,
    isAnonymousAnalyticsEnabled: false,
    announcementShownIn: require('../announcement.cjs'),
    isFirstRun: false,
    isSkipAutoStartPrompt: true,
    appToursSkippedList: 'all',
    appToursCompletedList: 'WHATS_NEW_0_8_1_TOUR',
  })
  await app.quit()
  const made = addData(work, app.db)
  const ids = addBoards(app.db, made)
  const TAB1 = made.tab_id
  await app.start()
  await app.settled(1000)
  await app.setMainSize(1500, 900)
  let page = await app.page('main')
  await goTo(page, '/history')
  await sleep(1500)

  // Mouse events as from a hand, which the drag of the boards takes
  let cdp = await page.context().newCDPSession(page)
  let at = [0, 0],
    isDown = false
  const send = (type, x, y, button = 'left') =>
    cdp.send('Input.dispatchMouseEvent', {
      type,
      x,
      y,
      button,
      buttons: type === 'mouseReleased' ? 0 : isDown ? 1 : 0,
      clickCount: type === 'mouseMoved' ? 0 : 1,
    })
  const move = async (x, y, steps = 1) => {
    const [x0, y0] = at
    for (let i = 1; i <= steps; i++) {
      await send('mouseMoved', x0 + ((x - x0) * i) / steps, y0 + ((y - y0) * i) / steps)
      await sleep(16)
    }
    at = [x, y]
  }
  const down = async () => {
    isDown = true
    await send('mousePressed', ...at)
  }
  const up = async () => {
    isDown = false
    await send('mouseReleased', ...at)
  }
  const box = async locator => {
    const b = await locator.first().boundingBox()
    return [b.x + b.width / 2, b.y + b.height / 2]
  }
  const tab = name => page.getByRole('tab', { name, exact: true })
  const openTab = () =>
    page.evaluate(() =>
      [...document.querySelectorAll('[role=tab][data-state=active]')]
        .map(e => e.innerText.trim())
        .find(n =>
          [
            'Test tab & more',
            'Other tab',
            'Empty tab',
            'Your Clips',
            'Web Links',
          ].includes(n)
        )
    )
  const card = name =>
    page.evaluate(name => {
      const c = [...document.querySelectorAll('.clip_tour')].find(c =>
        c.innerText
          .trim()
          .split('\n')
          .some(l => l.trim() === name)
      )
      if (!c) return null
      c.scrollIntoView({ block: 'nearest' })
      const b = c.getBoundingClientRect()
      return [b.x + b.width / 2, b.y + 14]
    }, name)
  const subBoard = name =>
    page.evaluate(name => {
      const title = [...document.querySelectorAll('*')].find(
        e =>
          e.childElementCount === 0 &&
          e.textContent.trim().toLowerCase() === name.toLowerCase()
      )
      if (!title) return null
      let b = title.parentElement
      while (b && b.getBoundingClientRect().height < 50) b = b.parentElement
      const r = b.getBoundingClientRect()
      return [r.x + r.width / 2, r.y + r.height - 15]
    }, name)
  const rightClick = async ([x, y], ...steps) => {
    await move(x, y, 2)
    await sleep(300)
    await send('mousePressed', x, y, 'right')
    await send('mouseReleased', x, y, 'right')
    for (const step of steps) {
      const item = page.getByRole('menuitem', { name: step, exact: true }).first()
      await item.waitFor({ timeout: 10000 })
      if (step === steps.at(-1)) await press(item)
      else {
        await item.hover()
        await item.press('ArrowRight')
      }
    }
    await sleep(1200)
  }
  const organizeTab = async name => {
    await clickTab(name)
    await sleep(800)
    await rightClick(await box(tab(name)), 'Organize Layout')
  }
  // Radix tabs open on the press of the mouse, not on a click
  const clickTab = async name => {
    const [x, y] = await box(tab(name))
    await move(x, y, 2)
    await send('mousePressed', x, y)
    await send('mouseReleased', x, y)
    await sleep(300)
  }
  const isShown = name =>
    page.evaluate(
      n =>
        [...document.querySelectorAll('.clip_tour')].some(e =>
          e.innerText
            .trim()
            .split('\n')
            .some(l => l.trim() === n)
        ),
      name
    )

  console.log('-- W22: a clip dragged to another tab')
  await organizeTab('Test tab & more')
  equal('the first tab is open', await openTab(), 'Test tab & more')
  {
    const [x, y] = await card('Text clip')
    await move(x, y)
    await down()
    await sleep(300)
    await move(x + 10, y + 5, 3)
    await move(...(await box(tab('Other tab'))), 15)
    await sleep(250)
    equal('passing over the tab: not open yet', await openTab(), 'Test tab & more')
    await sleep(900)
    equal(
      'held over it: the tab opens with the clip',
      [await openTab(), await isShown('Text clip')],
      ['Other tab', true]
    )
    await move(...(await card('Other clip')), 12)
    await sleep(500)
    await up()
    await sleep(1800)
    equal(
      'dropped on its board: saved there',
      await where('Text clip'),
      `${TAB2}/${ids.other}`
    )
    const boards = Object.values(await clips()).filter(
      c => c.isBoard && c.name === 'Moved Clips Panel'
    )
    equal('no board for moved clips', boards.length, 0)
  }

  console.log('-- W22: Escape after the tab opened')
  await organizeTab('Test tab & more')
  {
    const before = await where('Code clip')
    const [x, y] = await card('Code clip')
    await move(x, y)
    await down()
    await sleep(300)
    await move(x + 10, y + 5, 3)
    await move(...(await box(tab('Other tab'))), 15)
    await sleep(1100)
    equal(
      'the tab opened with the clip',
      [await openTab(), await isShown('Code clip')],
      ['Other tab', true]
    )
    await page.keyboard.press('Escape')
    await sleep(300)
    await up()
    await sleep(1800)
    equal('nothing saved', await where('Code clip'), before)
    equal('the clip is not on the other tab any more', await isShown('Code clip'), false)
    await clickTab('Test tab & more')
    await sleep(1000)
    equal('it is back on its tab', await isShown('Code clip'), true)
  }

  console.log('-- W22: dropped on the tab at once')
  await organizeTab('Test tab & more')
  {
    const [x, y] = await card('Link clip')
    await move(x, y)
    await down()
    await sleep(300)
    await move(x + 10, y + 5, 3)
    await move(...(await box(tab('Other tab'))), 15)
    await sleep(150)
    await up()
    await sleep(1800)
    const all = await clips()
    equal(
      'at the top of the first board of that tab',
      [await where('Link clip'), all['Link clip']?.orderNumber],
      [`${TAB2}/${ids.other}`, 0]
    )
  }

  console.log('-- W23: onto sub-boards')
  await organizeTab('Test tab & more')
  {
    const [x, y] = await card('Masked clip')
    await move(x, y)
    await down()
    await sleep(300)
    await move(x + 10, y + 5, 3)
    await move(...(await subBoard('Empty sub')), 20)
    await sleep(700)
    await up()
    await sleep(1800)
    equal(
      'an empty sub-board in this tab',
      await where('Masked clip'),
      `${TAB1}/${ids.emptySub}`
    )
  }
  await organizeTab('Test tab & more')
  {
    const [x, y] = await card('Template clip')
    await move(x, y)
    await down()
    await sleep(300)
    await move(x + 10, y + 5, 3)
    await move(...(await box(tab('Other tab'))), 15)
    await sleep(1100)
    await move(...(await subBoard('Sub board')), 20)
    await sleep(700)
    // The board above lost the clip and got shorter, so the sub-board moved up: aim again, as a hand does
    await move(...(await subBoard('Sub board')), 10)
    await sleep(700)
    if (process.env.SHOTS) {
      await page.screenshot({ path: path.join(process.env.SHOTS, 'w23-other-tab.png') })
      const under = await page.evaluate(
        ([x, y]) =>
          document
            .elementsFromPoint(x, y)
            .slice(0, 8)
            .map(
              e =>
                `${(e.innerText || '').trim().split('\n')[0].slice(0, 18)}|${String(
                  e.className?.baseVal ?? e.className ?? ''
                ).slice(0, 30)}`
            )
            .join(' > '),
        at
      )
      console.log('   at', at, under)
    }
    await up()
    await sleep(1800)
    if (process.env.SHOTS)
      await page.screenshot({ path: path.join(process.env.SHOTS, 'w23-after.png') })
    equal(
      'a sub-board in another tab',
      await where('Template clip'),
      `${TAB2}/${ids.sub}`
    )
  }

  console.log('-- W24: Manage > Move To > Tab')
  await clickTab('Test tab & more')
  await sleep(800)
  await page.keyboard.press('Escape')
  await sleep(500)
  await rightClick(
    await card('Favorite <b>clip</b> & 😀'),
    'Manage ...',
    'Move To ...',
    'Tab...',
    'Other tab',
    'Other board',
    'Sub board'
  )
  equal(
    'a sub-board of another tab',
    await where('Favorite <b>clip</b> & 😀'),
    `${TAB2}/${ids.sub}`
  )
  await clickTab('Test tab & more')
  await sleep(800)
  await rightClick(
    await card('Image clip'),
    'Manage ...',
    'Move To ...',
    'Tab...',
    'Empty tab'
  )
  {
    const all = await clips()
    const moved = Object.values(all).find(c => c.isBoard && c.tabId === TAB3)
    equal(
      'a tab without boards: a board for moved clips, with the clip',
      [moved?.name, await where('Image clip')],
      ['Moved Clips Panel', `${TAB3}/${moved?.itemId}`]
    )
  }

  console.log('-- W20: the pinned board')
  await clickTab('Test tab & more')
  await sleep(800)
  const pinnedHeight = () =>
    page.evaluate(() =>
      Math.round(
        document.querySelector('[data-panel-id="pinned-clips"]')?.getBoundingClientRect()
          .height ?? -1
      )
    )
  const dragHandle = async dy => {
    const [hx, hy] = await box(
      page.locator('[data-panel-id="pinned-clips"] + [data-panel-resize-handle-id]')
    )
    await move(hx + 100, hy, 2)
    await down()
    await move(hx + 100, hy + dy, 5)
    await sleep(200)
    const height = await pinnedHeight()
    await up()
    await sleep(400)
    return height
  }
  const defaultHeight = await pinnedHeight()
  {
    const start = defaultHeight
    const sizes = []
    for (const dy of [20, 20, -60]) sizes.push(await dragHandle(dy))
    equal(
      'it follows the mouse in small steps, up and down',
      [sizes[0] > start, sizes[1] > sizes[0], sizes[2] < sizes[1] && sizes[2] > 0],
      [true, true, true]
    )
    const last = await dragHandle(50)
    const saved = await page.evaluate(() =>
      Object.values(
        JSON.parse(localStorage.getItem('PanelGroup:sizes:ClipsDashboard'))
      ).flat()
    )
    equal('saved filling the group', Math.round(saved.reduce((a, b) => a + b, 0)), 100)
    await restart()
    await app.settled(1000)
    page = await app.page('main')
    cdp = await page.context().newCDPSession(page)
    await goTo(page, '/history')
    await sleep(1500)
    await clickTab('Test tab & more')
    await sleep(800)
    equal(
      'after a restart: the same size',
      Math.abs((await pinnedHeight()) - last) <= 2,
      true
    )
  }

  console.log('-- W21: Board Sizes Reset')
  {
    await page.evaluate(() =>
      localStorage.setItem(
        'PanelGroup:sizes:x-panel-group-0',
        JSON.stringify({ '1:6,2:6': [30, 70] })
      )
    )
    const keys = () =>
      page.evaluate(() =>
        Object.keys(localStorage)
          .filter(k => k.startsWith('PanelGroup:sizes:'))
          .sort()
      )
    equal('saved sizes before', (await keys()).length > 0, true)
    await goTo(page, '/app-settings/preferences')
    await sleep(1500)
    const button = page.getByRole('button', { name: 'Reset Board Sizes to Default' })
    await press(button)
    await sleep(600)
    equal('the sizes of the boards are removed', await keys(), [])
    equal(
      'it says so',
      (await page.getByText('The boards have their default sizes again').count()) > 0,
      true
    )
    await goTo(page, '/history')
    await sleep(1500)
    await clickTab('Test tab & more')
    await sleep(800)
    const height = await pinnedHeight()
    equal(
      'back on the boards: the default size, and it can be resized',
      [Math.abs(height - defaultHeight) <= 2, (await dragHandle(40)) > height],
      [true, true]
    )
  }

  console.log('-- W25: the announcement')
  await set({ announcementShownIn: '0.6.0' })
  await restart()
  await app.settled(1500)
  page = await app.page('main')
  await sleep(2500)
  {
    const shown = await page.evaluate(() => {
      const dialog = [...document.querySelectorAll('[role=dialog], .announcement-scroll')]
        .length
      const title =
        [...document.querySelectorAll('h1, h2, h3')]
          .map(e => e.innerText.trim())
          .find(t => /Meeting Notes/.test(t)) ?? null
      // The logo of the announcement, seen and loaded
      const heading = [...document.querySelectorAll('h1, h2, h3')].find(e =>
        /Meeting Notes/.test(e.innerText)
      )
      // Only inside the announcement, never in the page below it
      const box = heading?.closest('[role=dialog]')
      const image = [...(box?.querySelectorAll('img') ?? [])].some(
        i => i.naturalWidth > 0 && i.getBoundingClientRect().width > 0
      )
      return { dialog: dialog > 0, title, image }
    })
    equal('shown after an update, with its title and logo', shown, {
      dialog: true,
      title: 'Private AI Meeting Notes',
      image: true,
    })
    for (const tag of ['No account', 'No cloud', 'Runs on your machine', 'Local AI'])
      equal(
        `label: ${tag}`,
        (await page.getByText(tag, { exact: true }).count()) > 0,
        true
      )
    equal(
      'the button of the website is there (not pressed: it opens the browser)',
      (await page.getByRole('button', { name: 'Visit TalkBar Website' }).count()) +
        (await page.getByRole('link', { name: 'Visit TalkBar Website' }).count()) >
        0,
      true
    )
    await press(page.getByRole('button', { name: 'Maybe Later' }))
    await sleep(800)
    equal(
      'Maybe Later closes it',
      await page.getByText('Private AI Meeting Notes').count(),
      0
    )
    await restart()
    await app.settled(1500)
    page = await app.page('main')
    await sleep(2500)
    equal(
      'not again after a restart',
      await page.getByText('Private AI Meeting Notes').count(),
      0
    )
  }

  keepErrors()
  equal('no errors of the page', errors, [])
  console.log(failed ? `${failed} failed` : 'All passed')
  process.exit(failed ? 1 : 0)
}

main().catch(error => {
  console.error(error)
  process.exit(1)
})

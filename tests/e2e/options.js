// Checks the options of 0.8.0 in the real program: the small window, the hidden title bar, Escape, the maximum number
// of history items and the settings file.
//   node options.js <debug program with an identifier that contains "compare"> <identifier>
const fs = require('node:fs')
const os = require('node:os')
const path = require('node:path')
const { App, sleep, goTo } = require('./lib/app')
const { Win } = require('./lib/win')

const [exe, identifier] = process.argv.slice(2)
const work = path.join(os.tmpdir(), 'pastebar-e2e-options')
const win = new Win()
const app = new App({ exe: path.resolve(exe), version: 'v2', identifier, work, port: 9363, win })
process.on('exit', () => {
  app.kill()
  app.removeFromAutostart()
})

let failed = 0
function equal(name, got, want) {
  const isEqual = JSON.stringify(got) === JSON.stringify(want)
  if (!isEqual) failed++
  console.log(isEqual ? 'ok  ' : 'FAIL', name, isEqual ? '' : `got ${JSON.stringify(got)}, want ${JSON.stringify(want)}`)
}

// Each start empties the list
const errors = []
const keepErrors = () => errors.push(...app.errors.filter(e => !/img-srcset|Content-Security/.test(e)))
const restart = async () => {
  keepErrors()
  await app.restart()
}
const size = async () => {
  await app.settled()
  return (await app.page('main')).evaluate(() => [innerWidth, innerHeight])
}
// The smallest size that the user can give the window
const limit = async () => {
  const { main } = await app.windows()
  const scale = await (await app.page('main')).evaluate(() => devicePixelRatio)
  return (await win.call('min_size', { hwnd: main.hwnd })).map(n => Math.round(n / scale))
}
const set = async values => {
  for (const [name, value] of Object.entries(values)) equal(`saved: ${name}`, await app.setting(name, value), 'ok')
}
const count = async () => (await app.invoke('get_clipboard_history', { limit: 1000, offset: 0 })).length

async function main() {
  await app.clean()
  await app.start()
  await set({ isHistoryEnabled: false, isAnonymousAnalyticsEnabled: false, announcementShownIn: require('../announcement.cjs'), isFirstRun: false, isSkipAutoStartPrompt: true })
  await restart()

  console.log('-- the smallest size')
  equal('without the option', await limit(), [720, 620])
  await set({ isHistoryPanelVisibleOnly: true })
  equal('history only, without the option: needs a restart, as before', await limit(), [720, 620])
  await restart()
  equal('after the restart', await limit(), [310, 620])
  await set({ isSmallWindowAllowed: true })
  equal('with the option: at once', await limit(), [300, 400])
  await app.setMainSize(300, 400)
  equal('it can be that small', await size(), [300, 400])
  await restart()
  equal('the same after a restart', [await size(), await limit()], [[300, 400], [300, 400]])
  await set({ isSmallWindowAllowed: false })
  equal('turned off: grows', [await size(), await limit()], [[310, 620], [310, 620]])
  await set({ isSmallWindowAllowed: true })
  await app.setMainSize(300, 400)
  await set({ isHistoryPanelVisibleOnly: false })
  equal('with the boards again: grows', [await size(), await limit()], [[720, 620], [720, 620]])

  console.log('-- the maximum number of history items')
  const [template] = await app.invoke('get_clipboard_history', { limit: 1, offset: 0 })
  const now = Date.now()
  for (let i = 0; i < 130; i++) {
    const time = now - i * 60000
    const date = new Date(time).toISOString().slice(0, -1)
    await app.invoke('insert_clipboard_history', {
      newHistory: { ...template, historyId: `limit-${i}`, value: `item ${i}`, valuePreview: `item ${i}`, valueHash: `limit-${i}`, createdAt: time, updatedAt: time, createdDate: date, updatedDate: date },
    })
  }
  const before = await count()
  equal('more than 100 items', before >= 130, true)
  equal('how many are over 100', await app.invoke('count_history_items_over_limit', { limit: 100 }), before - 100)
  equal('counting deletes nothing', await count(), before)
  await app.invoke('set_history_limit', { limit: 100 })
  equal('100 are left', await count(), 100)
  equal('the newest one is there', (await app.invoke('get_clipboard_history', { limit: 1, offset: 0 }))[0].value, 'item 0')

  console.log('-- the settings file')
  const file = path.join(work, 'settings.json')
  const write = settings => fs.writeFileSync(file, JSON.stringify({ format: 'pastebar-settings', version: 1, appVersion: '0.8.0', settings, page: { theme: 'dark' } }))
  write({ historyLimit: 1 })
  equal('a wrong value is refused', Boolean((await app.invoke('import_settings', { path: file })).rejected), true)
  write({ isTitleBarHidden: true, isEscapeHidesWindow: true, historyLimit: 250, screenLockPassCode: 'x', isAutoClearSettingsEnabled: true })
  equal('it says that history can be deleted', await app.invoke('check_settings_file', { path: file }), true)
  equal('imported', await app.invoke('import_settings', { path: file }), { theme: 'dark' })
  await restart()
  const settings = await app.settings()
  equal('as in the file', [settings.isTitleBarHidden.valueBool, settings.historyLimit.valueInt, settings.screenLockPassCode?.valueText || null], [true, 250, null])

  console.log('-- the title bar and Escape')
  const page = await app.page('main')
  const top = () => page.evaluate(() => document.querySelector('#navbar-panel_tour').getBoundingClientRect().top)
  equal('the title bar is hidden', (await top()) < 0, true)
  // The message for new users is closed first
  await page.evaluate(() => [...document.querySelectorAll('button')].find(b => b.textContent === 'Skip All Tours')?.click())
  await sleep(700)
  if (process.env.PICTURES) await page.screenshot({ path: path.join(process.env.PICTURES, 'no-title-bar.png') })
  await page.keyboard.press('Escape')
  await sleep(600)
  equal('Escape hides the window', await app.open(), { main: 'hidden' })
  await app.invoke('show_window', { label: 'main' })
  equal('and it can be opened again', await app.open(), { main: 'open' })

  // Mouse events in the page only, so the mouse of the person at this computer is not moved
  const isShown = async () => (await top()) >= 0
  const move = async (...ys) => {
    for (const y of ys) {
      await page.mouse.move(300, y)
      await sleep(30)
    }
    await sleep(400)
  }
  let good = 0
  for (let i = 0; i < 12; i++) {
    const seen = []
    for (const ys of [[200, 60, 30, 12], [25], [120], [60, 30], [120]]) {
      await move(...ys)
      seen.push(await isShown())
    }
    if (seen.join() === 'true,true,false,false,false') good++
    else {
      const inUse = await page.evaluate(() =>
        [...document.querySelector('#navbar-panel_tour').parentElement.querySelectorAll('[data-state="open"], [aria-expanded="true"], input:focus')].map(e => e.outerHTML.slice(0, 200))
      )
      console.log('round', i, seen.join(), inUse)
    }
  }
  equal('the title bar comes at the top edge and goes again, 12 times', good, 12)
  await move(200, 60, 30, 12)
  const bar = await page.evaluate(() => {
    const at = x => document.elementFromPoint(x, 20)
    return Array.from({ length: innerWidth }, (_, x) => x).filter(x => at(x)?.hasAttribute('data-tauri-drag-region')).length
  })
  equal('there is a place to drag the window by', bar > 60, true)
  console.log('   ', bar, 'of', await page.evaluate(() => innerWidth), 'points can be dragged')

  console.log('-- moving the window without the title bar')
  // The page starts the drag of Windows right after it cancels the press for itself. Without a pressed button
  // Windows moves nothing.
  await page.evaluate(() => {
    window.__drags = 0
    // Only that one is sent to the window itself
    window.addEventListener('pointercancel', event => event.target === window && window.__drags++, true)
  })
  // `point`: already found. The thumb of a scrollbar is moved down, to scroll.
  const dragAt = async (find, point) => {
    point ??= await page.evaluate(find)
    if (!point) return 'not found'
    const before = await page.evaluate(() => window.__drags)
    await page.mouse.move(point.x, point.y)
    await page.mouse.down()
    await page.mouse.move(point.x + (point.scroll === undefined ? 12 : 0), point.y + (point.scroll === undefined ? 8 : 60), { steps: 6 })
    await page.mouse.up()
    await sleep(200)
    return (await page.evaluate(() => window.__drags)) - before
  }
  await move(200)
  const board = () => [...document.querySelectorAll('[data-keeps-mouse]')].find(e => e.tagName !== 'BUTTON' && e.closest('.clips-dashboard-panel_tour') && !e.closest('[data-keeps-mouse] [data-keeps-mouse]') && e.parentElement.closest('.clips-dashboard-panel_tour'))
  equal('the space between the panels moves it', await dragAt(() => { const h = document.querySelector('[data-split-view-resize-handle]').getBoundingClientRect(); return { x: h.left + h.width / 2, y: 120 } }), 1)
  equal('the empty part of a board moves it', await dragAt(() => {
    const header = [...document.querySelectorAll('.clips-dashboard-panel_tour [data-keeps-mouse]')].find(e => e.querySelector('*') && !e.closest('[draggable]') && e.getBoundingClientRect().height < 80)
    const card = header?.parentElement?.closest('[class*=rounded]')
    if (!card) return null
    const r = card.getBoundingClientRect()
    return { x: r.left + r.width / 2, y: r.bottom - 5 }
  }), 1)
  equal('the header of a board does not', await dragAt(() => {
    const header = [...document.querySelectorAll('.clips-dashboard-panel_tour [data-keeps-mouse]')].find(e => e.querySelector('*') && e.getBoundingClientRect().height < 80)
    const r = header.getBoundingClientRect()
    return { x: r.right - 60, y: r.top + r.height / 2 }
  }), 0)
  equal('a clip does not', await dragAt(() => {
    const clip = [...document.querySelectorAll('.clips-dashboard-panel_tour [data-keeps-mouse]')].find(e => e.getBoundingClientRect().height < 60 && e.getBoundingClientRect().bottom < innerHeight - 20 && !e.querySelector('[data-keeps-mouse]') && e.className.includes('rounded'))
    if (!clip) return null
    const r = clip.getBoundingClientRect()
    return { x: r.left + r.width / 2, y: r.top + r.height / 2 }
  }), 0)
  const thumb = () => page.evaluate(() => {
    const track = [...document.querySelectorAll('.simplebar-track.simplebar-vertical')].find(t => t.style.visibility !== 'hidden' && t.getBoundingClientRect().height > 100)
    if (!track) return null
    const r = track.querySelector('.simplebar-scrollbar').getBoundingClientRect()
    return { x: r.left + r.width / 2, y: r.top + r.height / 2, scroll: Math.max(0, ...[...track.parentElement.querySelectorAll('*')].filter(e => e.scrollHeight > e.clientHeight + 2).map(e => e.scrollTop)) }
  })
  const atThumb = await thumb()
  equal('the scrollbar thumb of the history does not', atThumb ? await dragAt(() => null, atThumb) : 'no scrollbar', 0)
  equal('and it scrolls instead', ((await thumb())?.scroll ?? 0) > atThumb.scroll, true)

  console.log("-- What's New in the real program")
  // With a backup in the list: its age failed with React 19 at the step of the settings file (W33)
  const backupPath = await app.invoke('create_backup', { includeImages: false })
  equal('a backup of the made-up data is made', typeof backupPath === 'string' && /pastebar-data-backup-.*\.zip$/.test(backupPath), true)
  await app.setting('appToursCompletedList', 'WHATS_NEW_0_8_1_TOUR')
  await goTo(page, '/app-settings/history')
  await sleep(1200)
  const link = await page.evaluate(() => { const l = document.querySelector('#app-settings-whats-new').getBoundingClientRect(), side = document.querySelector('#app-settings-back_tour').closest('[style*=overflow]').parentElement.getBoundingClientRect(); return [Math.round(side.right - l.right) < 40, Math.round(side.bottom - l.bottom) < 40, l.bottom <= innerHeight] })
  equal('the link is at the bottom right of the sidebar', link, [true, true, true])
  await page.evaluate(() => document.querySelector('#app-settings-whats-new').click())
  await sleep(2500)
  // The first screens are a dialog with a demo, the others are shown next to what they are about
  const title = () => page.evaluate(() => {
    const intro = document.querySelector('[data-whats-new-intro]')
    return intro ? `intro:${intro.dataset.whatsNewIntro}` : document.querySelector('#boarding-popover-item .boarding-popover-title')?.innerText ?? null
  })
  const next = click => page.evaluate(click => {
    const intro = document.querySelector('[data-whats-new-intro]')
    const button = intro ? [...intro.querySelectorAll('button')].find(b => b.textContent === 'Next') : document.querySelector('.boarding-next-btn')
    if (click) button?.click()
    return Boolean(button)
  }, click)
  equal('it starts, with the title bar in its place', [await title(), await page.evaluate(() => document.documentElement.classList.contains('title-bar-hidden'))], ['intro:quickClipPaste', false])
  const isFixes = () => page.evaluate(() => Boolean(document.querySelector('[role=dialog]')?.textContent.includes('Copying in other apps')))
  // Between two of them there is nothing for a moment
  const hasMoved = async was => { const now = await title(); return now === null ? isFixes() : now !== was }
  let times = []
  // The steps of 0.8.1 (Quick Paste only without a hotkey, as here), then the 8 of 0.8.0, then the list of fixes (no title). The history is not captured
  // here, so the Secret Apps List, an option of the capture, is left out.
  for (let i = 0; i < 20 && (await title()) !== null; i++) {
    const was = await title()
    const started = Date.now()
    // A step that does not come is in the list of times, and the test goes on
    if (!(await next(false))) {
      times.push([`no next button after ${was}`, 0])
      break
    }
    await next(true)
    while (!(await hasMoved(was)) && Date.now() - started < 5000) await sleep(25)
    times.push([await title(), Date.now() - started])
    if ((await title()) === 'Compact Window') {
      equal('Compact Window: its card has the frame', await page.evaluate(() => document.querySelector('.boarding-highlighted-element')?.id), 'CompactWindow')
    }
  }
  console.log('   ', times.map(([t, ms]) => `${t} ${ms} ms`).join(', '))
  equal('the steps, then the list of fixes', times.map(([t]) => t), ['intro:quickPaste', 'Clips Show', 'Paste Into the App Before PasteBar', 'Hide PasteBar While Quick Paste Is Open', 'Find with the Keyboard', 'More Space for Your History', 'Separate Windows', 'Find a Setting', 'Limit Your History', 'Compact Window', 'Date and Time in Clips', 'Take Your Settings with You', null])
  // Only to read: the spinner shows after 600 ms, and these times include the way to the page and back
  equal('each step comes, and none takes long', times.filter(([, ms]) => ms > 3000), [])
  equal('the list of fixes at the end', await isFixes(), true)
  await page.keyboard.press('Escape')
  await sleep(800)
  equal('closed, and the title bar is hidden again', await page.evaluate(() => [document.querySelector('[role=dialog]') === null, document.documentElement.classList.contains('title-bar-hidden')]), [true, true])
  await goTo(page, '/app-settings/backup-restore')
  await sleep(1500)
  equal('the backup page lists the backup with its age, no error page', await page.evaluate(() => [document.body.innerText.includes('Application Error'), /^(just now|\d+ minutes? ago)$/.test(document.querySelector('time')?.innerText ?? '')]), [false, true])

  console.log('-- the permission of macOS')
  equal('the command does nothing on Windows', await app.invoke('ask_osx_accessibility'), null)
  equal('no dialog about it', await page.evaluate(() => document.body.innerText.includes('Accessibility')), false)

  keepErrors()
  equal('no errors in the pages', errors, [])
  await app.quit()
  await app.clean()
  win.stop()
  console.log(failed ? `${failed} failed` : 'All passed')
  process.exit(failed ? 1 : 0)
}

main().catch(e => {
  console.log('ERROR', e)
  process.exit(1)
})

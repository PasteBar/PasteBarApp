const { shape, isInside } = require('../lib/shape')
const { sleep, waitFor, stableText } = require('../lib/app')

/** Opens next to the cursor, remembers its size, and closes. Nothing is pasted. */
module.exports = async ({ app, win, fresh, scaleOf }) => {
  await fresh()
  const toggle = () => app.invoke('open_quickpaste_window', { title: 'PasteBar Quick Paste' })
  const isClosed = () =>
    waitFor('Quick Paste is closed', async () =>
      !(await app.windows()).quickpaste && !(await app.findPage('quickpaste'))
    )
  const close = async () => {
    await toggle()
    await isClosed()
  }
  const scale = await scaleOf('main')
  const result = {}
  await app.listen('main')

  const look = async () => {
    const page = await app.page('quickpaste')
    const { quickpaste } = await app.settled()
    const cursor = await win.call('cursor')
    const distance = 50 * scale
    const { x, width } = quickpaste.outer
    const near = (a, b) => Math.abs(a - b) <= 3
    return {
      size: shape(quickpaste, scale),
      side: near(x, cursor.x + distance) ? 'right' : near(x + width, cursor.x - distance) ? 'left' : 'edge',
      isInsideMonitor: isInside(quickpaste, cursor.work),
      isOnTop: quickpaste.exStyles.includes('topmost'),
      title: quickpaste.title,
      focused: await page.evaluate(() => document.activeElement?.tagName),
      open: await app.open(),
    }
  }

  await toggle()
  result.opened = await look()
  const page = await app.page('quickpaste')
  result.text = await stableText(page)
  result.path = new URL(page.url()).pathname
  result.pageTitle = await page.title()
  result.errorsWhenOpened = [...new Set(app.errors)].sort()

  await app.takeEvents()
  await close()
  await sleep(300)
  result.closedBySecondCall = await app.open()
  result.eventsWhenClosed = (await app.takeEvents())
    .filter(e => e.event === 'window-events')
    .map(e => e.payload)

  await toggle()
  const second = await app.page('quickpaste')
  // It listens for keys when it has loaded
  await stableText(second)
  await second.keyboard.press('Escape')
  await isClosed()
  result.closedByEscape = await app.open()

  await toggle()
  await app.page('quickpaste')
  await win.call('post_close', { hwnd: (await app.settled()).quickpaste.hwnd })
  await isClosed()
  result.closedBySystem = await app.open()

  // Search, without choosing anything
  await toggle()
  const search = await app.page('quickpaste')
  await stableText(search)
  await search.keyboard.type('line 5', { delay: 40 })
  await sleep(1000)
  result.searchText = await stableText(search)
  await close()

  // A size that the user chose, also after a restart
  await toggle()
  await app.page('quickpaste')
  const before = (await app.settled()).quickpaste
  await win.call('set_bounds', {
    hwnd: before.hwnd,
    width: before.outer.width + Math.round(60 * scale),
    height: before.outer.height + Math.round(40 * scale),
  })
  result.resized = shape((await app.settled()).quickpaste, scale)
  await close()
  await toggle()
  result.remembered = (await look()).size
  await close()
  await app.restart()
  await toggle()
  result.rememberedAfterRestart = (await look()).size
  await close()

  await app.invoke('hide_window')
  await toggle()
  result.withClosedMainWindow = (await look()).open
  await close()
  result.mainStaysClosed = await app.open()

  // It has no lock screen
  await toggle()
  await app.page('quickpaste')
  await app.setting('isAppLocked', true)
  await isClosed()
  result.closedByLock = await app.open()
  await toggle()
  await sleep(1000)
  result.lockedOpensMain = await app.open()
  await app.setting('isAppLocked', false)

  await toggle()
  result.opensAgain = (await look()).open
  await close()
  result.errors = [...new Set(app.errors)].sort()
  return result
}

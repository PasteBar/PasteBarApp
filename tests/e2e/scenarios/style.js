const { press } = require('../lib/app')

const TITLE = 'PasteBar Quick Paste'

/** How the windows look to Windows */
module.exports = async ({ app, win, fresh, scaleOf }) => {
  await fresh()
  await app.invoke('split_windows')
  await app.page('history')
  await app.invoke('open_quickpaste_window', { title: TITLE })
  await app.page('quickpaste')
  const windows = await app.settled()
  const scale = await scaleOf('main')
  const points = n => Math.round(n / scale)
  const result = {}
  for (const [label, w] of Object.entries(windows)) {
    const details = await win.call('details', { hwnd: w.hwnd })
    const page = await app.page(label)
    const border = key => points(details.frame[key] - w.outer[key])
    result[label] = {
      title: w.title,
      styles: w.styles.sort(),
      exStyles: w.exStyles.sort(),
      minTrack: details.minTrack.map(points),
      maxTrack: details.maxTrack.map(points),
      ncRendering: details.ncRendering,
      cornerPreference: details.cornerPreference,
      // Between the window and what can be seen of it
      frameOffset: { x: border('x'), y: border('y'), width: border('width'), height: border('height') },
      frameSize: [points(w.outer.width - w.inner.width), points(w.outer.height - w.inner.height)],
      page: await page.evaluate(() => ({
        dragRegions: document.querySelectorAll('[data-tauri-drag-region]').length,
        background: getComputedStyle(document.body).backgroundColor,
        path: location.pathname,
      })),
      pageFillsWindow: Math.abs((await page.evaluate(() => innerWidth)) * scale - w.inner.width) <= 2,
    }
  }
  await app.invoke('open_quickpaste_window', { title: TITLE })

  // On top, as the pin button does
  const isOnTop = async () => (await app.settled()).history.exStyles.includes('topmost')
  const history = await app.page('history')
  const before = await isOnTop()
  await press(history.locator('button[title="Pin Window"]').first())
  const pinned = await isOnTop()
  await press(history.locator('button[title="UnPin Window"]').first())
  result.pin = { before, pinned, after: await isOnTop() }
  result.errors = [...new Set(app.errors)].sort()
  return result
}

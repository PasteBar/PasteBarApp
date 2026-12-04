const { shape, isInside, isCentered } = require('../lib/shape')
const { sleep } = require('../lib/app')

/** The first start without any data, and the second one */
module.exports = async ({ app, win, scaleOf }) => {
  await app.clean()
  await app.start()
  await app.setting('isHistoryEnabled', false)
  await app.setting('isAnonymousAnalyticsEnabled', false)

  const look = async () => {
    const windows = await app.settled(1500)
    const scale = await scaleOf('main')
    const { work } = await win.call('cursor')
    const page = await app.page('main')
    return {
      open: await app.open(),
      size: shape(windows.main, scale),
      isInsideMonitor: isInside(windows.main, work),
      isCentered: isCentered(windows.main, work),
      pages: (await app.labels()).join(),
      url: page.url(),
      title: await page.title(),
      windowTitles: Object.values(windows).map(w => w.title),
      errors: [...app.errors].sort(),
    }
  }

  const first = await look()
  const page = await app.page('main')
  const welcome = (await page.evaluate(() => document.body.innerText)).slice(0, 600)
  const settings = await app.settings()
  await app.invoke('build_system_menu')
  const menu = (await app.menu()).menu

  const exitCode = await app.quit()
  await sleep(200)
  await app.start()
  return { first, welcome, settings, menu, exitCode, second: await look() }
}

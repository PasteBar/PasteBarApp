const { spawn } = require('node:child_process')
const { shape, moved } = require('../lib/shape')
const { sleep, press } = require('../lib/app')

/** The split view, which windows open again, and their sizes and positions */
module.exports = async ({ app, win, fresh, scaleOf }) => {
  await fresh()
  const result = { steps: [] }
  await app.listen('main')

  // Compared with the last place they were moved to
  const placed = {}
  const changeOf = windows =>
    Object.fromEntries(
      Object.entries(windows)
        .filter(([label, w]) => placed[label] && !w.minimized && !w.maximized)
        .map(([label, w]) => [label, moved(placed[label], w, scale)])
    )

  const step = async (name, action) => {
    await action()
    const open = await app.open()
    const moves = changeOf(await app.windows())
    const events = (await app.takeEvents('main'))
      .filter(e => e.event === 'window-events' || e.event === 'split-view-changed')
      .map(e => `${e.event}: ${e.payload}`)
    const settings = await app.settings()
    result.steps.push({
      name, open, moves, events,
      pages: (await app.labels()).join(),
      isSplitView: settings.isSplitView?.valueBool ?? null,
      lastOpenWindows: settings.lastOpenWindows?.valueText ?? null,
    })
  }
  const restart = async () => {
    const open = await app.restart()
    await app.listen('main')
    return open
  }
  const click = async (label, title) =>
    press((await app.page(label)).locator(`button[title="${title}"]`).first())
  const show = label => app.invoke('show_window', { label })
  const scale = await scaleOf('main')
  const px = n => Math.round(n * scale)
  const hwnd = async label => (await app.windows())[label].hwnd
  // Saved one second after the last change
  const bounds = () => app.settled(1600)
  const move = async (label, x, y, width, height) =>
    win.call('set_bounds', { hwnd: await hwnd(label), x: px(x), y: px(y), width: px(width), height: px(height) })

  await step('start', async () => {})
  await step('close with the button', () => click('main', 'Close Window'))
  await step('toggle opens', () => app.invoke('toggle_windows'))
  await step('minimize with the button', () => click('main', 'Minimize Window'))
  await step('open a minimized window', () => show('main'))
  await step('maximize with the button', () => click('main', 'Maximize Window'))
  await step('and back', () => click('main', 'Maximize Window'))

  await move('main', 60, 20, 820, 640)
  const joined = (await bounds()).main
  placed.main = joined
  result.joinedSize = shape(joined, scale)

  await step('split', () => app.invoke('split_windows'))
  result.historySize = shape((await app.windows()).history, scale)
  result.historyPage = {
    title: await (await app.page('history')).title(),
    path: new URL((await app.page('history')).url()).pathname,
  }
  await step('split again', () => app.invoke('split_windows'))
  await move('main', 30, 10, 760, 650)
  await move('history', 500, 15, 420, 560)
  const split = await bounds()
  Object.assign(placed, split)

  await step('close the history with its button', () => click('history', 'Close History Window'))
  await step('close the main window too', () => click('main', 'Close Window'))
  await step('toggle opens the last one', () => app.invoke('toggle_windows'))
  await step('open the history', () => show('history'))
  await step('minimize the main window', () => click('main', 'Minimize Window'))
  await step('open it again', () => show('main'))
  await step('close the main window', () => app.invoke('hide_window', {}, 'main'))
  result.restartWithHistory = await restart()
  await step('open the main window', () => show('main'))
  await step('close the history', () => app.invoke('hide_window', {}, 'history'))
  result.restartWithMain = await restart()
  await step('open the history, which does not exist yet', () => show('history'))
  result.restartWithBoth = await restart()
  const restarted = await bounds()
  result.keptSplitAfterRestart = {
    main: moved(split.main, restarted.main, scale),
    history: moved(split.history, restarted.history, scale),
  }

  // What Alt+F4 and the taskbar do
  await step('closed by the system', async () => win.call('post_close', { hwnd: await hwnd('history') }))
  await step('main closed by the system', async () => win.call('post_close', { hwnd: await hwnd('main') }))
  await step('join while closed', () => app.invoke('join_windows'))
  result.keptJoined = moved(joined, (await bounds()).main, scale)
  await step('split once more', () => app.invoke('split_windows'))
  const splitAgain = await bounds()
  result.keptSplitAfterJoin = {
    main: moved(split.main, splitAgain.main, scale),
    history: moved(split.history, splitAgain.history, scale),
  }
  await step('minimize before joining', () => click('main', 'Minimize Window'))
  await step('join from minimized', () => app.invoke('join_windows'))
  result.keptJoinedFromMinimized = moved(joined, (await bounds()).main, scale)
  result.restartJoined = await restart()
  result.keptJoinedAfterRestart = moved(joined, (await bounds()).main, scale)

  // Maximized, and where it was before
  await step('maximize', () => click('main', 'Maximize Window'))
  await step('close while maximized', () => click('main', 'Close Window'))
  await step('open again', () => app.invoke('toggle_windows'))
  await step('minimize while maximized', () => click('main', 'Minimize Window'))
  await step('open from minimized', () => show('main'))
  await step('back to the size before', () => click('main', 'Maximize Window'))
  await step('maximize before a restart', () => click('main', 'Maximize Window'))
  await sleep(1300)
  result.restartMaximized = await restart()
  await step('unmaximize', () => click('main', 'Maximize Window'))
  result.keptFromMaximized = moved(joined, (await bounds()).main, scale)

  // Saved on a monitor that is gone
  await win.call('set_bounds', { hwnd: await hwnd('main'), x: -30000, y: -30000, width: px(820), height: px(640) })
  await bounds()
  await restart()
  const { monitor } = await win.call('cursor')
  const back = (await bounds()).main
  result.backOnMonitor = back.outer.x >= monitor.x && back.outer.y >= monitor.y
  result.sizeOfReturnedWindow = shape(back, scale)

  await app.setting('isKeepMainWindowClosedOnRestartEnabled', true)
  result.startsClosed = await restart()
  await show('main')
  result.thenOpened = await app.open()
  await app.setting('isKeepMainWindowClosedOnRestartEnabled', false)

  // With only one panel there is nothing to split
  await app.setting('isHistoryPanelVisibleOnly', true)
  await app.invoke('split_windows')
  result.splitWithOnePanel = await app.open()
  await restart()
  const details = await win.call('details', { hwnd: await hwnd('main') })
  result.limitsWithHistoryOnly = details.minTrack.map(n => Math.round(n / scale))
  await app.setting('isHistoryPanelVisibleOnly', false)
  await restart()

  // The program is started again while it is running
  const startAgain = async () => {
    const second = spawn(app.exe, [], { cwd: app.work, env: app.environment() })
    const ended = await Promise.race([new Promise(r => second.on('exit', () => r(true))), sleep(8000).then(() => false)])
    if (!ended) second.kill()
    await sleep(500)
    return { ended, firstIsRunning: Boolean(app.process), open: await app.open() }
  }
  result.secondStart = await startAgain()
  await app.invoke('hide_window')
  result.secondStartWhileClosed = await startAgain()
  result.errors = [...new Set(app.errors)].sort()
  return result
}

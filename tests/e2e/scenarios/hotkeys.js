const { sleep } = require('../lib/app')

const CTRL_ALT_SHIFT = 0x7
const F9 = 0x78
const F10 = 0x79

/** Saved hotkeys are registered at the start, and released. Nobody uses these keys. */
module.exports = async ({ app, win, fresh }) => {
  const isFree = async () => ({
    F9: await win.call('hotkey_free', { modifiers: CTRL_ALT_SHIFT, key: F9 }),
    F10: await win.call('hotkey_free', { modifiers: CTRL_ALT_SHIFT, key: F10 }),
  })
  const restart = async () => {
    await app.restart()
    await sleep(1000)
    return isFree()
  }
  const result = { before: await isFree() }
  if (!result.before.F9 || !result.before.F10) throw new Error('Another program uses the test hotkeys')

  await fresh()
  result.without = await isFree()
  await app.setting('hotKeysShowHideMainAppWindow', 'Control+Alt+Shift+F9')
  await app.setting('hotKeysShowHideQuickPasteWindow', 'Control+Alt+Shift+F10')
  result.registered = await restart()

  await app.invoke('split_windows')
  await app.page('history')
  await sleep(1000)
  result.split = await isFree()
  result.splitAfterRestart = await restart()
  await app.invoke('join_windows')
  await sleep(700)
  result.joined = await isFree()

  await app.setting('hotKeysShowHideMainAppWindow', '')
  result.oneRemoved = await restart()
  await app.setting('hotKeysShowHideQuickPasteWindow', '')
  result.bothRemoved = await restart()
  await app.setting('hotKeysShowHideMainAppWindow', 'Not a key')
  result.notAKey = await restart()
  await app.quit()
  result.afterQuit = await isFree()
  result.errors = [...new Set(app.errors)].sort()
  return result
}

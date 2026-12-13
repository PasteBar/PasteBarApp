// Presses real hotkeys many times, in a copy of the program in a folder of its own, like the portable version:
//   node press-hotkeys.js <debug program with an identifier that contains "compare"> <identifier>
// This is the only check that sends keys. Do not use the computer while it runs.
const { execFileSync } = require('node:child_process')
const os = require('node:os')
const path = require('node:path')
const { App, sleep, waitFor, goTo } = require('./lib/app')
const { Win } = require('./lib/win')

const [exe, identifier] = process.argv.slice(2)
const work = path.join(os.tmpdir(), 'pastebar-e2e-portable', 'PasteBar ключ portable')
const win = new Win()
const app = new App({ exe: path.resolve(exe), version: 'v2', identifier, work, port: 9362, win })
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

const CTRL = 0xa2, ALT = 0xa4, SHIFT = 0xa0
// Ctrl+` if no other program on this computer has it. Otherwise PasteBar has to refuse it.
let BACKQUOTE = [CTRL, 0xc0]
let backquoteName = 'Ctrl+`'
const CTRL_ALT_F10 = [CTRL, ALT, 0x79]
const CTRL_SHIFT_F10 = [CTRL, SHIFT, 0x79]
const press = (keys, times = 1, pause = 60) =>
  execFileSync(process.env.PYTHON || 'python', ['-I', path.join(__dirname, 'lib/press.py'), times, pause, ...keys].map(String))

const all = () => win.call('windows', { pid: app.pid })
const isMainOpen = async () => (await all()).some(w => w.title === 'PasteBar' && w.class === 'Tauri Window' && w.visible && !w.minimized)
// Also one without a title, which a prepared window is
const isQuickPasteOpen = async () => (await all()).some(w => w.visible && w.class === 'Tauri Window' && w.title !== 'PasteBar')
const becomes = (what, check, want) => waitFor(what, async () => (await check()) === want, 5000).then(() => true, () => false)

async function many(name, keys, check, times) {
  let worked = 0
  let want = !(await check())
  for (let i = 0; i < times; i++) {
    press(keys)
    if (await becomes(name, check, want)) worked++
    want = !want
    await sleep(120)
  }
  equal(name, worked, times)
}

async function main() {
  await app.clean()
  await app.start()
  for (const [name, value] of Object.entries({ isHistoryEnabled: false, isAnonymousAnalyticsEnabled: false, announcementShownIn: require('../announcement.cjs'), isFirstRun: false, isSkipAutoStartPrompt: true })) {
    await app.setting(name, value)
  }
  const keys = (code, modifiers) => ({ code, keyCode: code === 'Backquote' ? 0xc0 : 0x79, ctrl: false, alt: false, shift: false, meta: false, ...modifiers })
  const setBackquote = modifiers => app.invoke('set_hotkey', { action: 'toggleWindows', keys: keys('Backquote', modifiers) })
  if (await win.call('hotkey_free', { modifiers: 0x2, key: 0xc0 })) {
    equal('Ctrl+` is accepted', await setBackquote({ ctrl: true }), null)
  } else {
    equal('Ctrl+` is used by another program, and refused', await setBackquote({ ctrl: true }), { rejected: 'unavailable' })
    BACKQUOTE = [CTRL, ALT, 0xc0]
    backquoteName = 'Ctrl+Alt+`'
    equal('Ctrl+Alt+` is accepted', await setBackquote({ ctrl: true, alt: true }), null)
  }
  equal('Ctrl+Alt+F10 is accepted', await app.invoke('set_hotkey', { action: 'quickPaste', keys: keys('F10', { ctrl: true, alt: true }) }), null)
  equal('their names', (await app.invoke('get_hotkeys')).map(h => h.label), [backquoteName, 'Ctrl+Alt+F10', null])

  await many(`30 times ${backquoteName} (main window)`, BACKQUOTE, isMainOpen, 30)
  await many('30 times Ctrl+Alt+F10 (Quick Paste)', CTRL_ALT_F10, isQuickPasteOpen, 30)

  await app.restart()
  await sleep(1500)
  await many(`after a restart: 10 times ${backquoteName}`, BACKQUOTE, isMainOpen, 10)
  await many('after a restart: 10 times Ctrl+Alt+F10', CTRL_ALT_F10, isQuickPasteOpen, 10)

  equal('another hotkey for Quick Paste', await app.invoke('set_hotkey', { action: 'quickPaste', keys: keys('F10', { ctrl: true, shift: true }) }), null)
  press(CTRL_ALT_F10)
  await sleep(1200)
  equal('the old one does nothing', await isQuickPasteOpen(), false)
  equal('and is free for other programs', await win.call('hotkey_free', { modifiers: 0x3, key: 0x79 }), true)
  await many('10 times the new one', CTRL_SHIFT_F10, isQuickPasteOpen, 10)

  press(CTRL_SHIFT_F10, 15, 40)
  await sleep(2500)
  await many('still works after 15 quick presses', CTRL_SHIFT_F10, isQuickPasteOpen, 4)

  if (!(await isMainOpen())) press(BACKQUOTE)
  const page = await app.page('main')
  await goTo(page, '/app-settings/preferences')
  await sleep(800)
  const names = await page.evaluate(() => [...document.querySelectorAll('input')].map(i => i.value).filter(v => /Ctrl|undefined/i.test(v)))
  equal('the settings show the names', names, [backquoteName, 'Ctrl+Shift+F10'])
  equal('no errors in the pages', app.errors.filter(e => !/img-srcset|Content-Security/.test(e)), [])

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

// The features of 0.8.1 that use the real clipboard and keys, with Notepad as the other app (Windows):
//   node clipboard.js <debug program with an identifier that contains "compare"> <identifier>
// It writes to the clipboard of the person at this computer and pastes into Notepad: run it only when that is
// allowed, and do not use the computer meanwhile. The text that was on the clipboard is put back at the end.
const os = require('node:os')
const path = require('node:path')
const { spawn, execFileSync } = require('node:child_process')
const { DatabaseSync } = require('node:sqlite')
const { App, sleep, waitFor } = require('./lib/app')
const { Win } = require('./lib/win')
const { addData, id, COLLECTION } = require('./lib/data')

const [exe, identifier] = process.argv.slice(2)
const work = path.join(os.tmpdir(), 'pastebar-e2e-clipboard')
const win = new Win()
const clip = new Win('clip.py')
const app = new App({ exe: path.resolve(exe), version: 'v2', identifier, work, port: 9362, win })
let notepad = null
process.on('exit', () => {
  app.kill()
  app.removeFromAutostart()
  notepad?.kill()
})

let failed = 0
function equal(name, got, want) {
  const isEqual = JSON.stringify(got) === JSON.stringify(want)
  if (!isEqual) failed++
  console.log(isEqual ? 'ok  ' : 'FAIL', name, isEqual ? '' : `got ${JSON.stringify(got)}, want ${JSON.stringify(want)}`)
}

const FORM = {
  formOptions: {
    fields: [
      { value: 'one', isEnable: true, pressKeysAfterPaste: 'Space' },
      { value: 'two', isEnable: true, pressKeysAfterPaste: 'TabSpace' },
      { value: 'three', isEnable: true },
    ],
    openUrl: null,
    isOpenUrlDisabled: true,
  },
  templateOptions: [],
}

/** The made-up data, a form and a clip with a key press after it, and the history saved from now on */
/** The browser processes of this program that an ended run left: they keep its folder */
function endLeftovers() {
  const name = path.basename(exe).replace(/'/g, '')
  execFileSync('powershell', [
    '-NoProfile',
    '-Command',
    `Get-CimInstance Win32_Process -Filter "Name='msedgewebview2.exe'" | ` +
      `Where-Object { $_.CommandLine -like '*--webview-exe-name=${name}*' } | ` +
      'ForEach-Object { Stop-Process -Id $_.ProcessId -Force -ErrorAction SilentlyContinue }',
  ])
}

async function seed() {
  console.log('     starting the program')
  endLeftovers()
  await app.clean()
  await app.start()
  await app.setting('isAnonymousAnalyticsEnabled', false)
  await app.quit()
  addData(work, app.db)
  const db = new DatabaseSync(app.db)
  const board = db.prepare("SELECT item_id FROM items WHERE name = 'Test board'").get().item_id
  const tab = db.prepare("SELECT tab_id FROM collection_clips WHERE item_id = ?").get(board).tab_id
  const add = (n, item) => {
    const item_id = id('e2eClipboard', n)
    const keys = Object.keys(item)
    db.prepare(
      `INSERT INTO items (item_id, is_clip, created_at, created_date, updated_at, updated_date, ${keys.join(',')})
       VALUES (?, 1, 1700000000000, '2023-11-14 22:13:20', 1700000000000, '2023-11-14 22:13:20', ${keys.map(() => '?').join(',')})`
    ).run(item_id, ...keys.map(k => item[k]))
    db.prepare(
      'INSERT INTO collection_clips (collection_id, item_id, tab_id, parent_id, order_number) VALUES (?, ?, ?, ?, ?)'
    ).run(COLLECTION, item_id, tab, board, 20 + n)
    return item_id
  }
  const ids = {
    form: add(1, { name: 'Form clip', value: '', is_form: 1, form_template_options: JSON.stringify(FORM) }),
    key: add(2, { name: 'Key clip', value: 'key', is_text: 1, item_options: JSON.stringify({ pressKeysAfterPaste: 'Space' }) }),
  }
  ids.text = db.prepare("SELECT item_id FROM items WHERE name = 'Text clip'").get().item_id
  // The copies of this test are saved
  db.prepare("UPDATE settings SET value_bool = 1 WHERE name = 'isHistoryEnabled'").run()
  db.close()
  await app.start()
  await app.settled(1000)
  console.log('     started with the data')
  return ids
}

const newest = async () => (await app.invoke('get_clipboard_history', { limit: 1, offset: 0 }))[0]
/** The text just copied, saved as the newest history item. A Secret one is given out masked. */
let before = null
let lastCopy = null
const copy = async (text, concealed = false) => {
  before = (await newest())?.historyId
  lastCopy = { text, concealed }
  return clip.call('set_text', lastCopy)
}
// Each text of this test is new: its item is not the one that was the newest before. Another clipboard manager
// that is running reads each copy at the same moment, and the clipboard can then be busy for this one: copied
// once more.
const saved = text => {
  const find = async () => {
    const item = await newest()
    return item && item.historyId !== before && (item.value === text || item.isMasked) ? item : null
  }
  return waitFor(`"${text}" in the history`, find, 6000).catch(async () => {
    console.log(`     "${text}" was not saved: copied again`)
    await clip.call('set_text', lastCopy)
    return waitFor(`"${text}" in the history`, find, 10000)
  })
}

let notepadWindow = null
const notepadText = () => clip.call('edit_text', { hwnd: notepadWindow })
async function toNotepad() {
  await clip.call('clear_edit', { hwnd: notepadWindow })
  const isFront = await clip.call('front', { hwnd: notepadWindow })
  if (!isFront) throw new Error('Notepad cannot be brought to the front')
}
const pasted = (what, text) =>
  waitFor(`${what} in Notepad`, async () => ((await notepadText()) === text ? text : null), 10000).catch(
    async () => notepadText()
  )

async function main() {
  // A password that a password manager copied is put back as it was, marked as concealed
  const before = await clip.call('get_text').catch(() => null)
  const wasConcealed = await clip.call('is_concealed').catch(() => true)
  try {
    await run()
  } finally {
    if (before !== null) await clip.call('set_text', { text: before, concealed: wasConcealed }).catch(() => {})
  }
}

async function run() {
  const ids = await seed()

  notepad = spawn('notepad.exe', [], { stdio: 'ignore' })
  notepadWindow = await waitFor('Notepad', () => clip.call('find_window', { pid: notepad.pid, class_name: 'Notepad' }))
  await app.invoke('hide_window')
  await sleep(500)
  console.log('     Notepad is open')

  // #326: copies, with Notepad in front
  await toNotepad()
  await copy('plain copy e2e')
  const plain = await saved('plain copy e2e')
  equal('a plain copy is saved as it is', [!!plain.isMasked, !!plain.copiedFromApp], [false, true])
  const appName = plain.copiedFromApp
  console.log('     the copies come from', appName)

  await app.setting('historySecretAppList', `KeePass\n${appName}`)
  await app.setting('isSecretAppListEnabled', true)
  await sleep(300)
  await toNotepad()
  await copy('from a secret app e2e')
  equal('a copy from an app in the Secret Apps List is Secret', !!(await saved('from a secret app e2e')).isMasked, true)
  await app.setting('isSecretAppListEnabled', false)
  await sleep(300)
  await copy('list off e2e')
  equal('with the list off, it is not', !!(await saved('list off e2e')).isMasked, false)

  await copy('concealed while off e2e', true)
  equal('a concealed copy with the option off is saved as it is', !!(await saved('concealed while off e2e')).isMasked, false)
  await app.setting('isConcealedCopySecret', true)
  await sleep(300)
  await copy('concealed copy e2e', true)
  equal('a concealed copy is Secret', !!(await saved('concealed copy e2e')).isMasked, true)
  await copy('not concealed e2e')
  equal('a copy that is not concealed is not', !!(await saved('not concealed e2e')).isMasked, false)
  await app.setting('isConcealedCopySecret', false)

  // #332: paste into the app that was in front, and hide PasteBar
  const pasteAndHide = async args => {
    await toNotepad()
    await app.invoke('show_window', { label: 'main' })
    await sleep(800)
    return app.invoke('paste_and_hide', args)
  }
  const shown = async () => (await app.open()).main
  let result = await pasteAndHide({ itemId: ids.text })
  equal('a clip is pasted into Notepad', [result, await pasted('the clip', 'The quick brown fox\r\njumps over the lazy dog')], ['ok', 'The quick brown fox\r\njumps over the lazy dog'])
  equal('PasteBar is hidden', await shown(), 'hidden')
  equal('Notepad is in front', (await clip.call('foreground')) === notepadWindow, true)

  // #369: Space after a paste
  result = await pasteAndHide({ itemId: ids.key })
  equal('a clip with Space after it', [result, await pasted('the key clip', 'key ')], ['ok', 'key '])
  result = await pasteAndHide({ itemId: ids.form })
  equal('a form with Space, and Tab, Space', [result, await pasted('the form', 'one two\t three')], ['ok', 'one two\t three'])

  const history = await newest()
  result = await pasteAndHide({ historyId: history.historyId })
  equal('a history item is pasted', [result, await pasted('the history item', history.value)], ['ok', history.value])

  // Quick Clip Paste, opened while Notepad is in front
  await toNotepad()
  await app.invoke('open_quickclip_window')
  const page = await app.page('quickpaste')
  await page.waitForFunction(() => /Boards|Clips/i.test(document.body.innerText))
  await sleep(500)
  await page.keyboard.type('quick brown', { delay: 30 })
  await page.waitForFunction(() => /^FOUND 1\n/i.test(document.body.innerText))
  await page.keyboard.press('Enter')
  equal('Quick Clip Paste pastes the found clip into Notepad', await pasted('the found clip', 'The quick brown fox\r\njumps over the lazy dog'), 'The quick brown fox\r\njumps over the lazy dog')
  await waitFor('Quick Clip Paste closed', async () => !(await app.findPage('quickpaste')), 10000).catch(() => {})
  equal('Notepad is in front again', (await clip.call('foreground')) === notepadWindow, true)

  // Windows: with its option, Quick Paste hides the main window while it is open. It comes back behind the app
  // that the paste went to, and does not take its focus.
  const mainWindow = async () => (await app.windows()).main
  // Seen: shown, and not cloaked, which shows it unseen for a moment
  const isSeen = async () => {
    const main = await mainWindow()
    return main.visible && !(await clip.call('cloaked', { hwnd: main.hwnd }))
  }
  const isMainShown = want =>
    waitFor(`the main window ${want ? 'shown' : 'hidden'}`, async () => (await isSeen()) === want, 5000)
      .then(() => want)
      .catch(isSeen)
  const openQuickPaste = async () => {
    await app.invoke('open_quickpaste_window', { title: 'Quick Paste' })
    const quickPaste = await app.page('quickpaste')
    await quickPaste.waitForFunction(() => document.body.innerText.trim().length > 0)
    await sleep(800)
    return quickPaste
  }
  const closedQuickPaste = () =>
    waitFor('Quick Paste closed', async () => !(await app.findPage('quickpaste')), 10000).catch(() => {})
  const toggleQuickPaste = async () => {
    await app.invoke('open_quickpaste_window', { title: 'Quick Paste' })
    await closedQuickPaste()
  }

  await app.invoke('show_window', { label: 'main' })
  await sleep(800)
  await toNotepad()
  await openQuickPaste()
  equal('option off: the main window stays while Quick Paste is open', await isMainShown(true), true)
  await toggleQuickPaste()

  await app.setting('isQuickPasteHidesWindows', true)
  await sleep(300)
  await toNotepad()
  const newestItem = await newest()
  let quickPaste = await openQuickPaste()
  equal('option on: the main window is hidden while Quick Paste is open', await isMainShown(false), false)
  await quickPaste.keyboard.press('Enter')
  equal('Quick Paste pastes into Notepad', await pasted('the history item', newestItem.value), newestItem.value)
  await closedQuickPaste()
  const main = await mainWindow()
  equal('then the main window is back', await isMainShown(true), true)
  equal('Notepad keeps the focus', (await clip.call('foreground')) === notepadWindow, true)
  equal('the main window is behind Notepad', await clip.call('above', { upper: notepadWindow, lower: main.hwnd }), true)

  // Opened from the main window: it gets the focus back
  await app.invoke('show_window', { label: 'main' })
  await waitFor('the main window in front', async () => (await mainWindow()).foreground, 5000).catch(() => {})
  await openQuickPaste()
  equal('opened from the main window: hidden', await isMainShown(false), false)
  await toggleQuickPaste()
  equal('closed: the main window is back with the focus', [await isMainShown(true), (await clip.call('foreground')) === main.hwnd], [true, true])

  // Minimized, it stays minimized
  await clip.call('minimize', { hwnd: main.hwnd })
  await toNotepad()
  await openQuickPaste()
  await toggleQuickPaste()
  equal('a minimized main window stays minimized', (await mainWindow()).minimized, true)
  await app.setting('isQuickPasteHidesWindows', false)

  const errors = app.errors.filter(e => !/img-srcset|Content-Security/.test(e))
  equal('no errors in the pages', errors, [])

  await app.quit()
  notepad.kill()
  await app.clean()
  console.log(failed ? `${failed} failed` : 'all passed')
  process.exitCode = failed ? 1 : 0
}

main()
  .catch(e => {
    console.error(e)
    process.exitCode = 1
  })
  .finally(() => {
    win.stop()
    clip.stop()
    // Also after an error: the program and Notepad end with this one
    process.exit()
  })

// 0.8.1 additions: "Clips Show" of a board (#332), the paste into the app before PasteBar (#332), Space in
// "Key Press After Paste" (#369), and the Secret Apps settings (#326). The backend is the fake one: what the page
// asks Rust to do is checked in window.__calls.
const { start } = require('./clips.cjs')
const { rightClick } = require('./drag.cjs')
let pass = 0, all = 0
const check = (name, got, want) => { all++; const ok = JSON.stringify(got) === JSON.stringify(want); if (ok) pass++; console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}: ${JSON.stringify(got)}${ok ? '' : `   expected: ${JSON.stringify(want)}`}`) }

const calls = (page, name) => page.evaluate(name => window.__calls.filter(c => c.startsWith(name + ':')).map(c => JSON.parse(c.slice(name.length + 1))), name)

// Sets the options of board1, as the database would after a save, and reloads the boards
const setBoardOptions = (page, options) => page.evaluate(options => {
  const get = window.__commands.get_active_collection_with_clips
  window.__commands.get_active_collection_with_clips = args => {
    const data = JSON.parse(JSON.stringify(get(args)))
    data.clips.find(c => c.itemId === 'board1').itemOptions = options && JSON.stringify(options)
    return data
  }
  window.__emit('clips://clips-monitor/update', 'update')
}, options)

// What the closed clip shows: its title line and the content under it
const shown = (page, name) => page.evaluate(name => {
  const card = [...document.querySelectorAll('.clip_tour')].find(c => c.querySelector(`[title="${name}"]`) || c.innerText.split('\n')[0].trim() === name)
  if (!card) return null
  const header = card.querySelector('.line-clamp-3')
  const content = card.querySelector('.line-clamp-3 ~ *') && [...card.querySelectorAll('p, span')].find(e => e.className.includes('whitespace-pre-wrap') && !header?.contains(e))
  return { title: header?.innerText.trim(), content: content?.innerText.trim() ?? null }
}, name)

;(async () => {
  // Clips Show: the board menu saves the choice in the options of the board, and keeps its other options
  let t = await start(false, { items: [{ id: 'secret1', name: 'secret1', value: 'hunter2 password', isMasked: true, orderNumber: 5 }, { id: 'link1', name: 'link1', value: 'https://example.com/page', isLink: true, orderNumber: 6 }, { id: 'tags1', name: 'tags1', value: 'user [b]kim[/b] pin [mask]4711[/mask] code [blank]9988\nnext[/blank] end', orderNumber: 7 }, { id: 'tags2', name: 'tags2', value: 'one\ntwo\nthree [mask]secret\nfour[/mask]', orderNumber: 8 }, { id: 'words1', name: 'words1', value: 'my secretword here', hasMaskedWords: true, orderNumber: 9 }] })
  await setBoardOptions(t.page, { noteOptions: { showIcon: true } })
  await t.page.waitForTimeout(800)
  await rightClick(t.page, 'board1', 'Clips Show ...')
  await t.page.getByRole('menuitemcheckbox', { name: 'Title and Content', exact: true }).click()
  await t.page.waitForTimeout(500)
  const saved = (await calls(t.page, 'update_item_by_id')).map(c => c.updatedItem).filter(u => u.itemOptions)
  check('menu: Title and Content is saved with the other options', saved.map(u => [u.itemId, JSON.parse(u.itemOptions)]), [['board1', { noteOptions: { showIcon: true }, clipsShow: 'titleAndContent' }]])

  check('Title (default): closed clips show only the title', await shown(t.page, 'clip11'), { title: 'clip11', content: null })

  await setBoardOptions(t.page, { clipsShow: 'titleAndContent' })
  await t.page.waitForTimeout(800)
  check('Title and Content: the title and the first lines', await shown(t.page, 'clip11'), { title: 'clip11', content: 'value of clip11\nsecond line\nthird line' })
  check('Title and Content: an empty clip shows its title only', await shown(t.page, 'clip14'), { title: 'clip14', content: null })
  check('Title and Content: a clip with masked words from history shows its title only', await shown(t.page, 'words1'), { title: 'words1', content: null })
  const secret = await shown(t.page, 'secret1')
  check('Title and Content: a secret is masked', [secret.title, secret.content !== null && !secret.content.includes('hunter2')], ['secret1', true])
  check('Title and Content: other boards stay as they were', await shown(t.page, 'clip21'), { title: 'clip21', content: null })
  check('Title and Content: a [mask] closed after the third line is hidden to the end', await shown(t.page, 'tags2'), { title: 'tags2', content: 'one\ntwo\nthree s••••t' })
  check('Title and Content: [mask] and [blank] are hidden, other tags left out', await shown(t.page, 'tags1'), { title: 'tags1', content: 'user kim pin 4••1 code ████\n████ end' })

  // A double click on the content copies, as on the title
  await t.page.evaluate(() => { window.__calls.length = 0 })
  // After the board menu the first double click is lost, on the title too: this one only clears that
  const title = await t.page.getByText('clip11', { exact: true }).first().boundingBox()
  await t.page.mouse.move(0, 0)
  await t.page.mouse.move(title.x + 5, title.y + title.height / 2, { steps: 2 })
  await t.page.mouse.dblclick(title.x + 5, title.y + title.height / 2)
  await t.page.waitForTimeout(600)
  await t.page.evaluate(() => { window.__calls.length = 0 })
  const preview = await t.page.locator('p').filter({ hasText: /^value of clip11/ }).last().boundingBox()
  // From outside, so that the clip sees the mouse come in
  await t.page.mouse.move(0, 0)
  await t.page.mouse.move(preview.x + 5, preview.y + preview.height / 2, { steps: 2 })
  await t.page.waitForTimeout(300)
  await t.page.mouse.dblclick(preview.x + 5, preview.y + preview.height / 2)
  await t.page.waitForTimeout(600)
  check('Title and Content: a double click on the content copies the clip', await t.page.evaluate(() => window.__calls.filter(c => /^copy_clip_item:/.test(c)).map(c => JSON.parse(c.slice(15)).itemId)), ['clip11'])

  await setBoardOptions(t.page, { clipsShow: 'content' })
  await t.page.waitForTimeout(800)
  const contentOnly = await t.page.evaluate(() => {
    const el = [...document.querySelectorAll('[title="clip11"]')].find(e => e.className.includes('whitespace-pre-wrap'))
    return el ? el.innerText.trim() : null
  })
  check('Content Only: the content instead of the title, which is its tooltip', contentOnly, 'value of clip11\nsecond line\nthird line')
  check('Content Only: an empty clip shows its title', await shown(t.page, 'clip14'), { title: 'clip14', content: null })
  const link = await t.page.evaluate(() => {
    const el = [...document.querySelectorAll('[title="link1"]')].find(e => e.className.includes('whitespace-pre-wrap'))
    return el ? [el.innerText.trim(), el.parentElement.className.includes('underline')] : null
  })
  check('Content Only: a link shows its address and still opens', link, ['https://example.com/page', true])

  // The menu shows the choice
  await rightClick(t.page, 'board1', 'Clips Show ...')
  await t.page.getByRole('menuitemcheckbox').first().waitFor()
  const checked = await t.page.evaluate(() => [...document.querySelectorAll('[role=menuitemcheckbox][aria-checked=true]')].map(e => e.innerText.trim()))
  check('menu: the choice is checked', checked.includes('Content Only'), true)
  await t.page.keyboard.press('Escape'); await t.page.keyboard.press('Escape')

  await setBoardOptions(t.page, null)
  await t.page.waitForTimeout(800)
  check('without options: as before', await shown(t.page, 'clip11'), { title: 'clip11', content: null })

  // Clips Show in the edit view of the board
  await t.page.evaluate(() => { window.__calls.length = 0 })
  await rightClick(t.page, 'board1', 'Edit Board')
  await t.page.waitForTimeout(600)
  const pressed = () => t.page.evaluate(() => [...document.querySelectorAll('button[aria-pressed]')].map(b => [b.innerText.trim(), b.getAttribute('aria-pressed')]))
  check('edit view: the three choices, Title chosen', await pressed(), [['Title', 'true'], ['Title and Content', 'false'], ['Content Only', 'false']])
  await t.page.getByRole('button', { name: 'Content Only', exact: true }).click()
  await t.page.waitForTimeout(500)
  check('edit view: the choice is saved', (await calls(t.page, 'update_item_by_id')).map(c => c.updatedItem).filter(u => u.itemOptions).map(u => [u.itemId, JSON.parse(u.itemOptions)]), [['board1', { clipsShow: 'content' }]])

  // Done saves the title that is still open
  const titleInput = t.page.locator('input[placeholder="Enter board title"]')
  await t.page.getByText('board1', { exact: true }).first().click()
  await titleInput.waitFor({ timeout: 3000 }).catch(() => {})
  await titleInput.fill('x'.repeat(151))
  await t.page.getByRole('button', { name: 'Done', exact: true }).click()
  await t.page.waitForTimeout(500)
  const names = async () => (await calls(t.page, 'update_item_by_id')).map(c => c.updatedItem).filter(u => u.name !== undefined).map(u => u.name)
  check('Done: a title too long is not saved, and the edit stays', [await names(), await titleInput.isVisible()], [[], true])
  await titleInput.fill('Renamed board')
  await t.page.getByRole('button', { name: 'Done', exact: true }).click()
  await t.page.waitForTimeout(600)
  check('Done: the open title is saved, and the edit closes', [await names(), await titleInput.isVisible()], [['Renamed board'], false])

  // Done saves a clip name that is still open, and waits until it is saved
  await rightClick(t.page, 'board1', 'Edit Board')
  await t.page.waitForTimeout(600)
  await rightClick(t.page, 'clip11', 'Rename')
  const clipInput = t.page.locator('input[placeholder="Enter clip name"]')
  await clipInput.waitFor({ timeout: 3000 }).catch(() => {})
  await clipInput.fill('Renamed clip')
  await t.page.evaluate(() => { window.__commands.update_item_by_id = () => 'error' })
  await t.page.getByRole('button', { name: 'Done', exact: true }).click()
  await t.page.waitForTimeout(600)
  check('Done: a clip name not saved, the edit stays', [await clipInput.isVisible(), await clipInput.inputValue().catch(() => null)], [true, 'Renamed clip'])
  await t.page.evaluate(() => { delete window.__commands.update_item_by_id })
  await t.page.getByRole('button', { name: 'Done', exact: true }).click()
  await t.page.waitForTimeout(600)
  check('Done: the open clip name is saved, and the edit closes', [(await names()).pop(), await clipInput.isVisible()], ['Renamed clip', false])
  await t.browser.close()

  // The paste: with the option, Alt + double click hides PasteBar and pastes at once (paste_and_hide)
  const paste = async settings => {
    const t = await start(false, { settings })
    await t.page.evaluate(() => { window.__calls.length = 0 })
    const box = await t.page.getByText('clip11', { exact: true }).first().boundingBox()
    await t.page.mouse.move(box.x + 5, box.y + box.height / 2)
    await t.page.keyboard.down('Alt')
    await t.page.mouse.dblclick(box.x + 5, box.y + box.height / 2)
    await t.page.keyboard.up('Alt')
    const started = Date.now()
    await t.page.waitForFunction(() => window.__calls.some(c => /^(paste_and_hide|copy_paste_clip_item):/.test(c)), null, { timeout: 8000 }).catch(() => {})
    const waited = Date.now() - started
    const made = await t.page.evaluate(() => window.__calls.filter(c => /^(paste_and_hide|copy_paste_clip_item|copy_clip_item):/.test(c)).map(c => c.split(':')[0]))
    const args = (await calls(t.page, 'paste_and_hide'))[0] ?? null
    await t.browser.close()
    return { made, args, waited }
  }
  let r = await paste({ isPasteHidesPasteBar: { valueBool: true }, copyPasteDelay: { valueInt: 2 } })
  check('option on: paste_and_hide with the clip, no countdown', [r.made, r.args, r.waited < 1500], [['paste_and_hide'], { itemId: 'clip11', isCopyOnly: false }, true])
  r = await paste({ copyPasteDelay: { valueInt: 2 } })
  check('option off: the paste as before, after the countdown', [r.made, r.waited > 1200], [['copy_paste_clip_item'], true])

  // Space in "Key Press After Paste" of a clip
  t = await start(false)
  await rightClick(t.page, 'clip12', 'Edit Clip')
  await t.page.waitForTimeout(800)
  await t.page.locator('button:has(svg.lucide-keyboard)').first().click()
  await t.page.waitForTimeout(400)
  const options = await t.page.getByRole('menuitemcheckbox').allInnerTexts().catch(() => [])
  check('key press options have Space, Tab, Space, Space, Tab and Tab, Space, Tab', ['Space', 'Tab, Space', 'Space, Tab', 'Tab, Space, Tab'].every(o => options.map(s => s.trim()).includes(o)), true)
  await t.page.getByRole('menuitemcheckbox', { name: 'Tab, Space', exact: true }).click()
  await t.page.waitForTimeout(300)
  await t.page.getByRole('button', { name: 'Save', exact: true }).first().click()
  await t.page.waitForTimeout(800)
  const clipSaved = (await calls(t.page, 'update_item_by_id')).map(c => c.updatedItem).filter(u => u.itemId === 'clip12' && u.itemOptions)
  check('Tab, Space is saved with the clip', clipSaved.map(u => JSON.parse(u.itemOptions).pressKeysAfterPaste), ['TabSpace'])
  await t.browser.close()

  // The Secret Apps settings
  t = await start(false)
  await t.page.evaluate(() => { history.pushState({}, '', '/app-settings/history'); dispatchEvent(new PopStateEvent('popstate', { state: {} })) })
  await t.page.waitForTimeout(1500)
  const list = t.page.getByRole('switch', { name: 'Secret Apps List' })
  const concealed = t.page.getByRole('switch', { name: 'Concealed Copies Are Secret' })
  await list.scrollIntoViewIfNeeded()
  check('both are off at the start', [await list.getAttribute('aria-checked'), await concealed.getAttribute('aria-checked')], ['false', 'false'])
  await list.click(); await concealed.click()
  const area = t.page.locator('[data-setting="isSecretAppListEnabled"] textarea')
  await area.fill('KeePass\n\n  KeePassXC  \n')
  await list.click() // the blur saves the list
  await t.page.waitForTimeout(600)
  check('saved: the switches and the list', await t.page.evaluate(() => [window.__saved.isSecretAppListEnabled, window.__saved.isConcealedCopySecret, window.__saved.historySecretAppList]), [false, true, 'KeePass\nKeePassXC'])
  // Added from the menu of a history item in another window: the backend tells every window, the card shows it
  await t.page.evaluate(() => {
    window.__emit('settings-store-sync', { setting: 'historySecretAppList', value: 'KeePass\nKeePassXC\nBitwarden' }, 'backend')
    window.__emit('settings-store-sync', { setting: 'isSecretAppListEnabled', value: true }, 'backend')
  })
  await t.page.waitForTimeout(400)
  check('told by the backend: the card shows the list and the switch', [await list.getAttribute('aria-checked'), await area.inputValue()], ['true', 'KeePass\nKeePassXC\nBitwarden'])
  // A name being typed when another window adds an app: both stay, and both are saved
  await area.click()
  await area.press('End')
  await t.page.keyboard.type('\n1Password', { delay: 10 })
  await t.page.evaluate(() => window.__emit('settings-store-sync', { setting: 'historySecretAppList', value: 'KeePass\nKeePassXC\nBitwarden\nKeeWeb' }, 'backend'))
  await t.page.waitForTimeout(300)
  const typed = await area.inputValue()
  await list.click() // the blur saves the list
  await t.page.waitForTimeout(600)
  check('typed while another window added an app: both kept and saved', [typed, await t.page.evaluate(() => window.__saved.historySecretAppList)], ['KeePass\nKeePassXC\nBitwarden\n1Password\nKeeWeb', 'KeePass\nKeePassXC\nBitwarden\n1Password\nKeeWeb'])
  // Removed from the menu of a history item in another window while a name is typed here, in another case: it goes
  // from the text too, as the list is matched in any case
  if ((await list.getAttribute('aria-checked')) !== 'true') await list.click()
  await t.page.waitForTimeout(300)
  await area.fill('KeePass\nKeePassXC\nBitwarden\n1Password\nKEEWEB\nEnpass')
  await t.page.evaluate(() => window.__emit('settings-store-sync', { setting: 'historySecretAppList', value: 'KeePass\nKeePassXC\nBitwarden\n1Password' }, 'backend'))
  await t.page.waitForTimeout(300)
  check('removed in another window while typing, in another case: gone from the text, the typed name stays', await area.inputValue(), 'KeePass\nKeePassXC\nBitwarden\n1Password\nEnpass')
  const paste2 = t.page.getByRole('switch', { name: 'Paste Into the App Before PasteBar' })
  await t.page.evaluate(() => { history.pushState({}, '', '/app-settings/preferences'); dispatchEvent(new PopStateEvent('popstate', { state: {} })) })
  await t.page.waitForTimeout(1500)
  await paste2.scrollIntoViewIfNeeded()
  check('the paste option is off at the start', await paste2.getAttribute('aria-checked'), 'false')
  await paste2.click(); await t.page.waitForTimeout(400)
  check('the paste option is saved', await t.page.evaluate(() => window.__saved.isPasteHidesPasteBar), true)
  // Windows: Quick Paste hides the main window only with this option
  const hides = t.page.getByRole('switch', { name: 'Hide PasteBar While Quick Paste Is Open' })
  await hides.scrollIntoViewIfNeeded()
  check('Windows: the option to hide the windows is off at the start', await hides.getAttribute('aria-checked'), 'false')
  await hides.click(); await t.page.waitForTimeout(400)
  check('Windows: the option to hide the windows is saved', await t.page.evaluate(() => window.__saved.isQuickPasteHidesWindows), true)
  // macOS hides them always: no option there
  await t.page.addInitScript(() => { window.__TAURI_OS_PLUGIN_INTERNALS__.os_type = 'macos' })
  await t.page.reload(); await t.page.waitForTimeout(3000)
  await t.page.evaluate(() => { history.pushState({}, '', '/app-settings/preferences'); dispatchEvent(new PopStateEvent('popstate', { state: {} })) })
  await t.page.waitForTimeout(1500)
  check('macOS: no option to hide the windows', [await paste2.count(), await hides.count()], [1, 0])
  await t.browser.close()

  // Masked from the menu of a history row while the history waits: masked at once. The backend saves it and tells
  // every window, this one too.
  t = await start(false, { settings: { isHistoryAutoUpdateOnCaputureEnabled: { valueBool: false } } })
  // Saved and told as the backend does; the next copy waits
  await t.page.evaluate(() => {
    window.__masked = []
    window.__commands.set_clipboard_history_masked = ({ historyId, isMasked }) => { window.__masked.push([historyId, isMasked]); window.__mask(historyId, true); return 'ok' }
    window.__capture()
  })
  await t.page.waitForTimeout(600)
  await rightClick(t.page, 'item 2 text', 'Mask Secret')
  await t.page.waitForTimeout(1200)
  check('a row masked while the history waits: masked, the new copy still waits, saved by the backend', [await t.page.evaluate(() => [document.body.innerText.includes('item 2 text'), document.body.innerText.includes('i••m'), document.body.innerText.includes('item 301 text')]), await t.page.evaluate(() => window.__masked)], [[false, true, false], [['h2', true]]])
  await t.browser.close()

  // A clip made Secret in the main window: the other windows are told, so an open Quick Clip Paste masks it at once
  t = await start(false)
  await rightClick(t.page, 'clip12', 'Edit Clip')
  await t.page.waitForTimeout(800)
  const told = () => t.page.evaluate(() => window.__plugin.filter(p => p.cmd === 'plugin:event|emit' && p.args.event === 'clips://clips-monitor/update').map(p => p.args.payload))
  const toldBefore = await told()
  await t.page.locator('button:has(svg.lucide-settings)').last().click()
  await t.page.waitForTimeout(400)
  await t.page.getByRole('menuitem', { name: 'Secret', exact: true }).click()
  await t.page.waitForTimeout(600)
  check('a clip made Secret: saved, and the other windows told', [(await calls(t.page, 'update_item_by_id')).map(c => c.updatedItem).filter(u => u.isMasked !== undefined).map(u => [u.itemId, u.isMasked]), toldBefore, await told()], [[['clip12', true]], [], ['update']])
  await t.browser.close()

  // Add to Secret Apps and Mask: the backend adds the app to the list as it is saved, in one step (the merge has a
  // Rust test). The row is masked after the list is saved, and the list shown is the saved one; not saved, the row is
  // not masked.
  const secretApps = async isSaveFailing => {
    const t = await start(false, { settings: { isHistoryAutoUpdateOnCaputureEnabled: { valueBool: false } } })
    await t.page.evaluate(isSaveFailing => {
      window.__secretApps = []
      window.__commands.add_to_secret_app_list = ({ appName, historyId }) => {
        window.__secretApps.push([appName, historyId])
        if (isSaveFailing) throw new Error('not saved')
        // Masked and told to every window, as the backend does; the list too
        window.__emit('settings-store-sync', { setting: 'historySecretAppList', value: 'KeePass\n' + appName }, 'backend')
        window.__emit('settings-store-sync', { setting: 'isSecretAppListEnabled', value: true }, 'backend')
        if (historyId) window.__mask(historyId, true)
        // Another window added KeePass
        return { list: 'KeePass\n' + appName, isMasked: !!historyId }
      }
    }, isSaveFailing)
    await t.page.waitForTimeout(400)
    await rightClick(t.page, 'item 2 text', 'Test ...', 'Add to Secret Apps and Mask')
    await t.page.waitForTimeout(1200)
    const got = await t.page.evaluate(() => [
      window.__secretApps,
      // Not told by this window: the backend tells every window
      window.__plugin.filter(p => p.cmd === 'plugin:event|emit' && p.args.event === 'settings-store-sync').map(p => p.args.payload.payload).filter(p => /SecretApp/.test(p.setting)).map(p => p.value),
      !document.body.innerText.includes('item 2 text'),
    ])
    await t.browser.close()
    return got
  }
  check('Add to Secret Apps and Mask: saved in one step, the saved list shown, then masked; not saved, not masked', [await secretApps(false), await secretApps(true)], [[[['Test', 'h2']], [], true], [[['Test', 'h2']], [], false]])

  // An app that is in the Secret Apps List (matched in any case, as the backend does): its menu removes it instead.
  // The backend removes it as the list is saved and tells every window; the row stays masked or not as it is.
  const secretAppItems = t => t.page.evaluate(() => ['Remove from Secret Apps', 'Add to Secret Apps and Mask'].map(name => [...document.querySelectorAll('[role="menuitem"]')].filter(e => e.innerText.trim() === name).length))
  const openAppMenu = async t => {
    await rightClick(t.page, 'item 2 text', 'Test ...')
    await t.page.waitForTimeout(300)
  }
  // reAdded: another window adds it again before the reply comes; the window shows the newest list, not the reply
  const removeSecretApp = async (isListOn, reAdded) => {
    const t = await start(false, { settings: { isHistoryAutoUpdateOnCaputureEnabled: { valueBool: false }, isSecretAppListEnabled: { valueBool: isListOn }, historySecretAppList: { valueText: 'KeePass\n test ' } } })
    await t.page.evaluate(reAdded => {
      window.__removed = []
      window.__commands.remove_from_secret_app_list = async ({ appName }) => {
        window.__removed.push(appName)
        window.__emit('settings-store-sync', { setting: 'historySecretAppList', value: 'KeePass' }, 'backend')
        if (reAdded) {
          window.__emit('settings-store-sync', { setting: 'historySecretAppList', value: 'KeePass\nTest' }, 'backend')
          await new Promise(resolve => setTimeout(resolve, 300))
        }
        return 'KeePass'
      }
    }, reAdded)
    await t.page.waitForTimeout(400)
    await openAppMenu(t)
    const before = await secretAppItems(t)
    let after = null
    if (isListOn) {
      await t.page.getByRole('menuitem', { name: 'Remove from Secret Apps', exact: true }).click()
      await t.page.waitForTimeout(800)
      await t.page.keyboard.press('Escape')
      await openAppMenu(t)
      after = await secretAppItems(t)
    }
    const got = [before, after, await t.page.evaluate(() => window.__removed), await t.page.evaluate(() => document.body.innerText.includes('item 2 text'))]
    await t.browser.close()
    return got
  }
  check('Remove from Secret Apps: shown for an app in the list that is on, removed by the backend, then Add again; the row stays as it is', await removeSecretApp(true), [[1, 0], [0, 1], ['Test'], true])
  check('removed, then added again by another window before the reply: Remove still shown', await removeSecretApp(true, true), [[1, 0], [1, 0], ['Test'], true])
  check('the list is off: Add to Secret Apps and Mask, as before', await removeSecretApp(false), [[0, 1], null, [], true])

  // The default border size of new clips: 2 as before, and the one chosen in the preferences
  const newClipBorder = async () => {
    await t.page.evaluate(() => { window.__calls.length = 0 })
    await rightClick(t.page, 'board1', 'Add Clip')
    await t.page.waitForTimeout(800)
    return (await calls(t.page, 'create_item')).map(({ item }) => item.borderWidth)
  }
  t = await start(false)
  check('a new clip: a border of 2 by default, as before', await newClipBorder(), [2])
  await t.page.keyboard.press('Escape'); await t.page.waitForTimeout(300)
  await t.page.evaluate(() => { history.pushState({}, '', '/app-settings/preferences'); dispatchEvent(new PopStateEvent('popstate', { state: {} })) })
  await t.page.waitForTimeout(1500)
  const sizes = t.page.getByRole('radiogroup', { name: 'Default border size for new clips' })
  await sizes.scrollIntoViewIfNeeded()
  const chosen = () => sizes.getByRole('radio', { checked: true }).innerText()
  const first = await chosen()
  await sizes.getByRole('radio', { name: '4' }).click(); await t.page.waitForTimeout(400)
  check('the preferences: 2 chosen at first, then 4 is saved', [first, await chosen(), await t.page.evaluate(() => window.__saved.newClipBorderWidth)], ['2', '4', 4])
  // As other radio buttons: one stop for Tab, on the chosen size, and the arrows choose
  const tabStops = await sizes.evaluate(group => [...group.querySelectorAll('[role=radio]')].filter(b => b.tabIndex === 0).map(b => b.innerText))
  await sizes.getByRole('radio', { checked: true }).focus()
  await t.page.keyboard.press('ArrowRight'); await t.page.waitForTimeout(300)
  const right = [await chosen(), await t.page.evaluate(() => document.activeElement.innerText)]
  await t.page.keyboard.press('ArrowLeft'); await t.page.keyboard.press('ArrowLeft'); await t.page.waitForTimeout(300)
  check('the keys: one Tab stop, the arrows choose and move the focus', [tabStops, right, await chosen(), await t.page.evaluate(() => window.__saved.newClipBorderWidth)], [['4'], ['5', '5'], '3', 3])
  await sizes.getByRole('radio', { name: '4' }).click(); await t.page.waitForTimeout(300)
  await t.page.evaluate(() => { history.pushState({}, '', '/history'); dispatchEvent(new PopStateEvent('popstate', { state: {} })) })
  await t.page.waitForTimeout(1500)
  check('a new clip gets it', await newClipBorder(), [4])
  await t.browser.close()
  t = await start(false, { settings: { newClipBorderWidth: { valueInt: 0 } } })
  check('0: a new clip without a border', await newClipBorder(), [0])
  await t.browser.close()

  console.log(`${pass} of ${all} passed`)
  process.exit(pass === all ? 0 : 1)
})().catch(e => { console.log('FAILED', e); process.exit(1) })

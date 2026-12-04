const { sleep } = require('../lib/app')

/** What the menu shows, and what clicks on the icon do */
module.exports = async ({ app, fresh }) => {
  await fresh()
  const result = { menus: {}, clicks: {} }
  const keepMenu = async name => {
    const { menu, position, closed } = await app.menu()
    result.menus[name] = menu
    return { position, closed }
  }
  const build = () => app.invoke('build_system_menu')

  result.popup = await keepMenu('joined')
  await app.invoke('split_windows')
  await keepMenu('split')
  await app.invoke('join_windows')
  await keepMenu('joined again')

  await app.setting('isAutoMaskWordsListEnabled', true)
  await app.setting('autoMaskWordsList', 'answer\nhttps')
  await build()
  await keepMenu('masked words')

  await app.setting('isAppLocked', true)
  await build()
  await keepMenu('locked')
  await app.setting('isAppLocked', false)

  for (const language of ['de', 'fr', 'zhCN', 'en']) {
    await app.invoke('change_menu_language', { language })
    await build()
    await keepMenu(`language ${language}`)
  }

  // The interface saves the three settings like this
  const set = async ([open, disabled, double]) => {
    await app.setting('isLeftClickTrayToOpenEnabledOnWindows', open)
    await app.setting('isLeftClickTrayDisabledOnWindows', disabled)
    await app.setting('isDoubleClickTrayToOpenEnabledOnWindows', double)
    await app.invoke('update_left_click_tray_env', { isToggleEnabled: open, isDisabled: disabled })
  }
  const clicks = async () => {
    const found = {}
    for (const button of ['left', 'right', 'doubleOnly', 'double']) {
      await app.invoke('show_window', { label: 'main' })
      const before = await app.open()
      const { menu } = await app.click(button, 1.2)
      const after = await app.open()
      found[button] = { menuOpens: Boolean(menu), window: `${before.main} -> ${after.main}` }
      await sleep(100)
    }
    return found
  }
  const name = ([open, disabled, double]) => `open=${open} disabled=${disabled} double=${double}`
  for (let n = 0; n < 8; n++) {
    const combination = [Boolean(n & 4), Boolean(n & 2), Boolean(n & 1)]
    await set(combination)
    result.clicks[name(combination)] = await clicks()
  }

  // The settings are also used at the start
  for (const combination of [[true, false, false], [false, true, true], [false, false, false]]) {
    await set(combination)
    await app.restart()
    // The menu is built again when the page has loaded
    await sleep(1500)
    result.clicks[`after a restart: ${name(combination)}`] = await clicks()
  }

  await set([true, false, false])
  await app.invoke('split_windows')
  await app.page('history')
  result.splitToggles = []
  for (let i = 0; i < 4; i++) {
    await app.click('left', 0.3)
    result.splitToggles.push(await app.open())
  }

  // No items and no history
  await app.invoke('join_windows')
  await app.invoke('create_collection', {
    createCollection: { title: 'Empty', isSelected: false, description: '' }, addDefaultMenuTabBoard: false,
  })
  const { collectionId } = (await app.invoke('get_collections')).find(c => c.title === 'Empty')
  await app.invoke('select_collection_by_id', { selectCollection: { collectionId } })
  await app.invoke('clear_clipboard_history_older_than', { durationType: 'days', olderThen: '0', keepPinned: false, keepStarred: false })
  await build()
  await keepMenu('empty')
  result.errors = [...new Set(app.errors)].sort()
  return result
}

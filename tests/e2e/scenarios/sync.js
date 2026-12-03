const fs = require('node:fs')
const path = require('node:path')
const { sleep, press, goTo, stableText } = require('../lib/app')
const { dump } = require('../lib/data')

const values = settings =>
  Object.fromEntries(
    Object.entries(settings).map(([name, s]) => [name, s.valueBool ?? s.valueInt ?? s.valueText ?? null])
  )

/** Clicks on switches in the settings, and what arrives in the other window */
async function settingsBetweenWindows(app) {
  await app.invoke('split_windows')
  const main = await app.page('main')
  const history = await app.page('history')
  await stableText(history)
  await app.listen('main')
  await app.listen('history')

  await goTo(main, '/app-settings/preferences')
  await stableText(main)
  const before = values(await app.settings())
  const switches = main.locator('[role=switch]')
  const labels = await switches.evaluateAll(all =>
    all.map(e => {
      let box = e
      while (box && box.innerText.trim().length < 4) box = box.parentElement
      return box?.innerText.split('\n').map(line => line.trim()).find(Boolean) ?? ''
    })
  )
  // Not those that ask something, change the system or close the window
  const isSafe = label =>
    /^(Simplified|Show (navbar|collection|disabled|Note)|Hide collections|Copy only|Keep multiple|Single|Auto-close)/.test(label)
  const clicked = labels.filter(isSafe)
  for (const label of clicked) {
    await press(switches.nth(labels.indexOf(label)))
    await sleep(400)
  }
  const after = values(await app.settings())
  const synced = async label =>
    (await app.takeEvents(label)).filter(e => e.event === 'settings-store-sync').map(e => e.payload)
  const events = { eventsInMain: await synced('main'), eventsInHistory: await synced('history') }

  // A language that is chosen in one window is used by the other one
  await press(main.locator('button', { hasText: 'Deutsch' }))
  await sleep(1000)
  const german = { main: await stableText(main), history: await stableText(history) }
  const menuInGerman = (await app.menu()).menu
  await press(main.locator('button', { hasText: 'English' }))
  await sleep(1000)
  const english = await stableText(history)

  // The shortcut in one window locks both. There is no passcode, so they ask to set one.
  await history.bringToFront()
  await history.keyboard.press('Alt+l')
  await sleep(1000)
  const locked = {
    setting: (await app.settings()).isAppLocked,
    main: (await stableText(main)).slice(-300),
    history: (await stableText(history)).slice(-300),
  }

  return {
    labels,
    clicked,
    saved: Object.fromEntries(
      Object.keys(after).filter(k => before[k] !== after[k]).sort().map(k => [k, [before[k] ?? null, after[k]]])
    ),
    ...events,
    german,
    menuInGerman,
    english,
    locked,
  }
}

/** Without a passcode: only what is locked, not how to unlock it */
async function lock(app) {
  const look = async () => {
    await app.setMainSize(900, 700)
    return {
      setting: (await app.settings()).isAppLocked,
      text: await stableText(await app.page('main')),
      menu: (await app.menu()).menu,
    }
  }
  const result = {}
  await app.setting('isAppLocked', true)
  await app.restart()
  result.staysLocked = await look()
  await app.setting('isAppLocked', false)
  await app.restart()
  result.unlocked = await look()
  await app.setting('isScreenLockPassCodeRequireOnStart', true)
  await app.restart()
  result.lockedAtStart = await look()
  await app.setting('isScreenLockPassCodeRequireOnStart', false)
  await app.setting('isAppLocked', false)
  await app.restart()
  return result
}

async function backups(app) {
  const list = async () => {
    const { backups, ...rest } = await app.invoke('list_backups')
    return { names: backups.map(b => b.filename), haveSize: backups.every(b => b.size > 1000), keys: Object.keys(rest).sort() }
  }
  const rows = () => app.invoke('count_clipboard_histories')
  const result = { before: await list(), rows: await rows() }
  result.created = await app.invoke('create_backup', { includeImages: true })
  result.one = await list()
  const name = fs.readdirSync(app.work).find(file => file.endsWith('.zip'))
  const file = path.join(app.work, name)
  const kept = path.join(app.work, 'kept.zip')
  fs.copyFileSync(file, kept)

  const image = path.join(app.work, 'clip-images', 'aa', 'clip.png')
  await app.invoke('clear_clipboard_history_older_than', {
    durationType: 'days', olderThen: '0', keepPinned: false, keepStarred: false,
  })
  fs.rmSync(image)
  result.rowsAfterClear = await rows()
  result.restored = await app.invoke('restore_backup', { backupPath: kept, createPreRestoreBackup: false })
  await app.restart()
  result.rowsAfterRestore = await rows()
  result.imageIsBack = fs.existsSync(image)
  result.deleted = await app.invoke('delete_backup', { backupPath: file })
  result.deletedTwice = await app.invoke('delete_backup', { backupPath: file })
  result.deleteAnotherFile = await app.invoke('delete_backup', { backupPath: app.db })
  result.restoreMissingFile = await app.invoke('restore_backup', { backupPath: `${kept}x`, createPreRestoreBackup: false })
  return result
}

/** Another folder for the data, inside the test folder */
async function dataFolder(app) {
  const other = path.join(app.work, 'other folder')
  const otherDb = path.join(other, path.basename(app.db))
  const rows = file => dump(file).clipboard_history.some(row => row.value === 'only in one')
  const result = {
    status: await app.invoke('cmd_check_custom_data_path', { pathStr: other }),
    created: await app.invoke('cmd_create_directory', { pathStr: other }),
    valid: await app.invoke('cmd_validate_custom_db_path', { pathStr: other }),
    withDots: await app.invoke('cmd_validate_custom_db_path', { pathStr: `${other}\\..\\y` }),
  }
  result.copied = await app.invoke('cmd_set_and_relocate_data', { newParentDirPath: other, operation: 'copy' })
  result.filesAfterCopy = fs.readdirSync(other, { recursive: true }).sort()
  // A debug build does not copy its own database, so the test does
  fs.copyFileSync(app.db, otherDb)
  result.used = await app.invoke('cmd_set_and_relocate_data', { newParentDirPath: other, operation: 'none' })
  result.current = await app.invoke('cmd_get_custom_db_path')
  await app.restart()
  result.paths = await app.invoke('get_data_paths')
  const images = await app.invoke('find_clipboard_histories_by_value_or_filters', {
    query: '', filters: ['image'], codeFilters: [], appFilters: [],
  })
  result.imagePaths = images.map(i => i.imagePathFullRes)
  result.inserted = await app.invoke('insert_clipboard_history', {
    newHistory: {
      historyId: 'e2eOtherFolder0000001', value: 'only in one', createdAt: 1, updatedAt: 1,
      createdDate: '2023-11-14T22:13:20', updatedDate: '2023-11-14T22:13:20',
    },
  })
  result.isInOther = rows(otherDb)
  result.isInFirst = rows(app.db)
  result.back = await app.invoke('cmd_revert_to_default_data_location')
  await app.restart()
  result.pathsAfterBack = await app.invoke('get_data_paths')

  result.file = {
    set: await app.invoke('cmd_set_setting', { key: 'e2e', valueYaml: '[1, two]' }),
    get: await app.invoke('cmd_get_setting', { key: 'e2e' }),
    all: await app.invoke('cmd_get_all_settings'),
    removed: await app.invoke('cmd_remove_setting', { key: 'e2e' }),
    gone: await app.invoke('cmd_get_setting', { key: 'e2e' }),
  }
  return result
}

module.exports = async ({ app, fresh }) => {
  await fresh()
  const result = { settings: await settingsBetweenWindows(app) }
  await fresh()
  result.lock = await lock(app)
  await fresh()
  result.backups = await backups(app)
  result.dataFolder = await dataFolder(app)
  result.errors = [...new Set(app.errors)].sort()
  return result
}

// The real main page with two boards, three clips each, and two pinned clips
const { chromium, fakeTauri } = require('./harness.cjs')
const tauri2 = require('./tauri2.cjs')
const URL = process.env.QP_URL
function extra({ multiple, settings = {}, items = [], noPinned = false, collectionTitle = 'Test' }) {
  const now = Date.now() - 1e9
  const item = (id, o) => ({ itemId: id, name: id, value: null, color: 'slate', isActive: true, isMenu: false, isBoard: false, isClip: false, isFolder: false, isSeparator: false, isDisabled: false, isPinned: false, isFavorite: false, isLink: false, isImage: false, isCode: false, isText: true, isDeleted: false, layout: 'auto', layoutSplit: 1, layoutItemsMaxWidth: 'auto', showDescription: false, tabId: 't1', parentId: null, orderNumber: 1, pinnedOrderNumber: 0, links: null, createdAt: now, updatedAt: now, ...o })
  const clips = []
  for (const b of [1, 2]) {
    clips.push(item(`board${b}`, { isBoard: true, orderNumber: b }))
    for (const c of [1, 2, 3]) clips.push(item(`clip${b}${c}`, { isClip: true, parentId: `board${b}`, orderNumber: c, value: `value of clip${b}${c}\nsecond line\nthird line`, isPinned: !noPinned && b === 2 && c < 3, pinnedOrderNumber: c }))
  }
  clips.push(item('clip14', { isClip: true, parentId: 'board1', orderNumber: 4, value: '' }))
  clips.push(item('board3', { isBoard: true, orderNumber: 1, tabId: 't2' }), item('clip31', { isClip: true, parentId: 'board3', tabId: 't2', value: ['value of clip31', 'second line', 'third line'].join(String.fromCharCode(10)) }))
  for (const { id, ...o } of items) clips.push(item(id, { isClip: true, parentId: 'board1', ...o }))
  // quiet: deleted in another window, which tells no other window
  const tabs = [{ tabId: 't1', collectionId: 'c1', tabName: 'Tab', tabIsActive: true, tabIsHidden: false, tabOrderNumber: 1, tabColor: null, tabLayout: 'auto', tabLayoutSplit: 1, tabIsProtected: false }, { tabId: 't2', collectionId: 'c1', tabName: 'Other', tabIsActive: true, tabIsHidden: false, tabOrderNumber: 2, tabColor: null, tabLayout: 'auto', tabLayoutSplit: 1, tabIsProtected: false }]
  // Added in another window, which tells no other window
  window.__addBoard = (id, orderNumber, clipCount = 0) => {
    clips.push(item(id, { isBoard: true, orderNumber }))
    for (let n = 1; n <= clipCount; n++) clips.push(item(`${id}c${n}`, { isClip: true, parentId: id, orderNumber: n, value: `value of ${id}c${n}` }))
  }
  // Deleted in another window with its clips, which tells no other window
  window.__deleteBoard = id => clips.splice(0, clips.length, ...clips.filter(c => c.itemId !== id && c.parentId !== id))
  // Deleted in another window, which tells no other window
  window.__deleteTab = id => { tabs.splice(tabs.findIndex(t => t.tabId === id), 1); clips.splice(0, clips.length, ...clips.filter(c => c.tabId !== id)) }
  // Changed in the main window: quiet, this window sees it when it comes in front
  window.__changeClip = (id, fields) => Object.assign(clips.find(c => c.itemId === id), fields)
  window.__deleteClip = (id, quiet) => { clips.splice(clips.findIndex(c => c.itemId === id), 1); if (!quiet) window.__emit('clips://clips-monitor/update', 'update') }
  const collection = { collectionId: 'c1', title: collectionTitle, isSelected: true, isEnabled: true, isDefault: true, createdAt: now }
  const saved = {}
  window.__saved = saved
  const commands = {
    get_active_collection_with_clips: () => ({ collection, clips, tabs }),
    get_active_collection_with_menu_items: () => ({ collection, items: [] }),
    get_collections: () => [collection],
    get_device_id: () => 'x', get_history_items_source_apps: () => [],
    update_setting: ({ setting }) => { saved[setting.name] = setting.valueBool ?? setting.valueText ?? setting.valueInt; return 'ok' },
    app_ready: () => null,
  }
  window.__commands = commands
  const base = window.__TAURI_IPC__
  const answer = cmd => cmd === 'app_ready' ? () => JSON.parse(JSON.stringify({ settings: null })) : commands[cmd]
  window.__TAURI_IPC__ = async m => {
    if (m.cmd === 'app_ready') {
      const s = v => ({ valueBool: v })
      const t = v => ({ valueText: v })
      return window[`_${m.callback}`]?.(JSON.stringify({ constants: { app_detect_languages_supported: ['sql', 'rust'] }, permissionstrusted: true, settings: {
        isMultipleClipsOpenEnabled: s(multiple), isHistoryEnabled: s(true), isHistoryAutoUpdateOnCaputureEnabled: s(true), userSelectedLanguage: t('en'), isAppToursCompletedList: t(''), isFirstRun: s(false), isFirstRunAfterUpdate: s(false), appToursSkippedList: t('historyTour,WHATS_NEW_0_8_1_TOUR'), isAutoStartPromptSkipped: s(true), isKeyboardNavigationEnabled: s(true), historyDetectLanguagesEnabledList: t('sql,rust'), historyDetectLanguagesPrioritizedList: t(''), historyDetectLanguageMinLines: { valueInt: 3 }, autoClearSettingsDuration: { valueInt: 1 }, autoClearSettingsDurationType: t('months'), isKeepPinnedOnClearEnabled: s(true),
        // Answered, or it would cover the page
        announcementShownIn: t(window.__version), isBottomBarHidden: s(false), ...settings } }))
    }
    if (m.cmd === 'tauri' && m.message?.data?.cmd?.type === 'innerSize') return window[`_${m.callback}`]?.({ width: 1500, height: 900 })
    // A command that throws fails, as a Tauri command that returns an error
    if (commands[m.cmd]) {
      await new Promise(r => setTimeout(r, (m.cmd.startsWith('find_') && window.__searchDelay) || 10))
      let answer
      try { answer = JSON.parse(JSON.stringify(commands[m.cmd](m))) } catch (e) { return window[`_${m.error}`]?.(String(e)) }
      return window[`_${m.callback}`]?.(answer)
    }
    return base(m)
  }
  const inv = window.__TAURI_INVOKE__
  window.__TAURI_INVOKE__ = (cmd, a) => new Promise(r => window.__TAURI_IPC__({ cmd, ...a, callback: (() => { const k = 'x' + Math.random(); window['_' + k] = r; return k })() }))
}
// settings: as they are in the database, such as { isSplitView: { valueBool: true } }
async function start(multiple, { settings = {}, items = [], collectionTitle, pinned = 0, viewport = { width: 1500, height: 900 }, history = {}, system = 'Windows NT 10.0; Win64; x64', label = 'main' } = {}) {
  const browser = await chromium.launch({ channel: 'chrome', headless: true })
  const userAgent = `Mozilla/5.0 (${system}) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/140.0.0.0 Safari/537.36`
  const page = await browser.newPage({ viewport, userAgent })
  page.on('pageerror', e => console.log('   page error:', String(e).slice(0, 200)))
  await page.addInitScript(fakeTauri, { total: 20, pinned, autoUpdate: true, ...history })
  // label: 'history' opens the history window
  await page.addInitScript(l => { window.__TAURI_METADATA__ = { __windows: [{ label: 'main' }, ...(l === 'main' ? [] : [{ label: l }])], __currentWindow: { label: l } } }, label)
  await page.addInitScript(extra, { multiple, settings, items, collectionTitle })
  await page.addInitScript(tauri2.shim, tauri2.options())
  if (system.startsWith('Mac')) await page.addInitScript(() => Object.assign(window.__TAURI_OS_PLUGIN_INTERNALS__, { os_type: 'macos', platform: 'macos', version: '14.0.0', family: 'unix' }))
  // Tauri serves the page of the history window without the extension
  if (label === 'history') await page.route(URL + '/history-index', async r => r.fulfill({ response: await r.fetch({ url: URL + '/history-index.html' }) }))
  await page.goto(URL + (label === 'history' ? '/history-index' : '/history'))
  await page.waitForTimeout(3500)
  const skip = page.getByText('Skip All Tours')
  if (await skip.count()) await skip.first().click()
  await page.waitForTimeout(600)
  return { browser, page }
}
// A clip is open when its second line is on the page
const openClips = page => page.evaluate(() => [...new Set([...document.body.innerText.matchAll(/value of (clip\d\d)\s+second line/g)].map(m => m[1]))].sort().join(' '))
module.exports = { start, openClips, extraInit: extra }
if (require.main === module) (async () => {
  const { browser, page } = await start(false)
  console.log((await page.evaluate(() => document.body.innerText)).slice(0, 600)); console.log('open:', await openClips(page))
  await browser.close()
})()

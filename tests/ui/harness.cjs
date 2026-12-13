// Runs the real Quick Paste page in headless Chrome with a fake Tauri backend and made-up history.
const { chromium } = require('playwright-core')
const tauri2 = require('./tauri2.cjs')

const URL = process.env.QP_URL || 'http://localhost:4466/quickpaste-index.html'

// Runs inside the page, before its scripts
function fakeTauri({ total, pinned, autoUpdate, pinnedStoredInReverse, saved, first = [] }) {
  const now = Date.now()
  const make = (n, extra) => ({
    historyId: `h${n}`,
    title: null,
    // Different heights, like real history
    value: n % 7 === 3 ? Array.from({ length: 6 }, (_, i) => `item ${n} line ${i}`).join('\n') : `item ${n} text`,
    valuePreview: n % 7 === 3 ? Array.from({ length: 5 }, (_, i) => `item ${n} line ${i}`).join('\n') : `item ${n} text`,
    valueMorePreviewLines: null,
    valueMorePreviewChars: null,
    isImage: false, isLink: false, isCode: false, isText: true, isVideo: false, isMasked: false,
    isPinned: false, isFavorite: false, hasEmoji: false, hasMaskedWords: false, isImageData: false,
    links: null, arrLinks: [], linkMetadata: null, detectedLanguage: null, copiedFromApp: 'Test',
    historyOptions: null, options: null, pinnedOrderNumber: 0,
    createdAt: now - n * 60000, updatedAt: now - n * 60000,
    ...extra,
  })
  const db = { items: Array.from({ length: total }, (_, i) => make(i + 1, first[i])), next: total + 1 }
  const pins = Array.from({ length: pinned }, (_, i) => make(9000 + i, { isPinned: true, pinnedOrderNumber: i + 1 }))
  if (pinnedStoredInReverse) pins.reverse()
  const listeners = {}
  let uid = 1
  const bool = v => ({ valueBool: v })
  const settings = {
    isHistoryAutoUpdateOnCaputureEnabled: bool(autoUpdate), isHistoryEnabled: bool(true),
    isQuickPasteAutoClose: bool(true), isQuickPasteCopyOnly: bool(false),
    userSelectedLanguage: { valueText: 'en' }, historyDetectLanguagesEnabledList: { valueText: '' },
    ...saved,
  }
  const commands = {
    get_app_settings: () => JSON.stringify({ settings, constants: { APP_DETECT_LANGUAGES_SUPPORTED: [], appDetectLanguagesSupported: [] }, permissionstrusted: true }),
    get_clipboard_history: ({ limit, offset }) => db.items.slice(offset, offset + limit),
    get_clipboard_history_pinned: () => pins,
    get_shown_clipboard_history_by_id: ({ historyId }) => db.items.find(i => i.historyId === historyId) ?? null,
    find_clipboard_histories_by_value_or_filters: ({ query }) =>
      db.items.filter(i => i.value.includes(query)).slice(0, 100),
    get_bool_setting: () => false,
    get_hotkeys: () => [{ action: 'toggleWindows', label: 'Ctrl+Alt+K', problem: null }, { action: 'quickPaste', label: null, problem: null }, { action: 'quickClipPaste', label: null, problem: null }],
  }
  window.__calls = []
  // Saved settings, to change in another window
  window.__settings = settings
  // The fake commands of the history, to change in a test
  window.__historyCommands = commands
  window.__TAURI_METADATA__ = { __windows: [{ label: 'quickpaste' }], __currentWindow: { label: 'quickpaste' } }
  window.__TAURI_IPC__ = async message => {
    const { cmd, callback, error, ...args } = message
    let result = null
    try {
      if (cmd === 'tauri') {
        const m = args.message || {}
        if (args.__tauriModule === 'Event' && m.cmd === 'listen') {
          ;(listeners[m.event] ||= []).push(m.handler)
          result = uid++
        } else if (args.__tauriModule === 'Os') result = 'Windows_NT'
        else window.__calls.push(`${args.__tauriModule}:${m.cmd}:${JSON.stringify(m.data || {})}`)
      } else if (commands[cmd]) result = JSON.parse(JSON.stringify(commands[cmd](args)))
      else { window.__calls.push(`${cmd}:${JSON.stringify(args)}`); result = 'ok' }
      await new Promise(r => setTimeout(r, cmd.startsWith('find_') ? window.__searchDelay || 15 : 15))
      window[`_${callback}`]?.(result)
    } catch (e) { window[`_${error}`]?.(String(e)) }
  }
  window.__TAURI_INVOKE__ = (cmd, args) => new Promise(r => setTimeout(() => r(JSON.parse(JSON.stringify(commands[cmd] ? commands[cmd](args || {}) : null))), 15))
  window.__emit = (event, payload, windowLabel = 'main') => (listeners[event] || []).forEach(h => window[`_${h}`]?.({ event, payload, windowLabel, id: 1 }))
  window.__capture = () => {
    const item = make(db.next++, { createdAt: Date.now(), updatedAt: Date.now() })
    db.items.unshift(item)
    window.__emit('clipboard://clipboard-monitor/update', 'clipboard update')
    return item.historyId
  }
  // Made Secret, as the database gives it then
  const unmasked = {}
  // quiet: made Secret in another window, which tells every window with the event of masking only
  window.__mask = (id, quiet) => {
    const item = db.items.find(i => i.historyId === id)
    unmasked[id] = { value: item.value, valuePreview: item.valuePreview }
    Object.assign(item, { isMasked: true, value: '********', valuePreview: '********' })
    if (quiet) window.__emit('history://masked', { historyId: id, isMasked: true })
    else window.__emit('clipboard://clipboard-monitor/update', 'clipboard update')
  }
  // Not Secret any more, in another window, which tells every window
  window.__unmask = id => {
    const item = db.items.find(i => i.historyId === id)
    Object.assign(item, { isMasked: false, ...unmasked[id] })
    window.__emit('history://masked', { historyId: id, isMasked: false })
  }
  // Copied again, or deleted without telling this window
  window.__recapture = id => {
    const old = db.items.find(i => i.historyId === id)
    db.items = [{ ...old, updatedAt: Date.now() }, ...db.items.filter(i => i !== old)]
    window.__emit('clipboard://clipboard-monitor/update', 'clipboard update')
  }
  window.__deleteSilently = id => {
    db.items = db.items.filter(i => i.historyId !== id)
    window.__emit('clipboard://clipboard-monitor/update', 'clipboard update')
  }
  window.__deleteManySilently = ids => {
    db.items = db.items.filter(i => !ids.includes(i.historyId))
    window.__emit('clipboard://clipboard-monitor/update', 'clipboard update')
  }
  window.__delete = ids => {
    db.items = db.items.filter(i => !ids.includes(i.historyId))
    window.__emit('update-history-items-quickpaste', { historyIds: ids, isAutoUpdateEnabled: autoUpdate })
  }
}

// saved: settings as they are in the database, such as { isQuickPasteCopyOnly: { valueBool: true } }
// first: changes to the first items of the history, such as [{ value: 'a text' }]
// mode: the mode that the backend gives the window when it opens it
async function open({ total = 300, pinned = 0, autoUpdate = true, pinnedStoredInReverse = false, saved = {}, first = [], mode } = {}) {
  const browser = await chromium.launch({ channel: 'chrome', headless: true })
  const page = await browser.newPage({ viewport: { width: 310, height: 420 } })
  const errors = []
  page.on('pageerror', e => errors.push(String(e).slice(0, 200)))
  await page.addInitScript(fakeTauri, { total, pinned, autoUpdate, pinnedStoredInReverse, saved, first })
  await page.addInitScript(tauri2.shim, tauri2.options())
  if (mode) await page.addInitScript(m => { window.quickPasteMode = m }, mode)
  await page.goto(URL)
  await page.waitForSelector('[role=option]', { timeout: 60000 })
  await page.waitForTimeout(800)
  return { browser, page, errors }
}

// The selected row's text, and whether it is inside the visible list
const state = page => page.evaluate(() => {
  const rows = [...document.querySelectorAll('.history-item[aria-selected=true]')]
  const row = rows[0]
  const list = document.querySelector('#quick-paste-history-list div[style*="overflow"]')
  if (!row) return { selected: null, scroll: Math.round(list?.scrollTop ?? -1) }
  const r = row.getBoundingClientRect()
  return {
    selected: (row.textContent.match(/item \d+/) || [''])[0],
    count: rows.length,
    visible: r.top >= -2 && r.bottom <= window.innerHeight + 2,
    scroll: Math.round(list?.scrollTop ?? -1),
  }
})

const press = async (page, key, times = 1, delay = 30) => {
  for (let i = 0; i < times; i++) { await page.keyboard.press(key); await page.waitForTimeout(delay) }
}

module.exports = { open, state, press, chromium, fakeTauri }

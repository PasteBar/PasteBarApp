const fs = require('node:fs')
const path = require('node:path')
const zlib = require('node:zlib')
const { DatabaseSync } = require('node:sqlite')

/** A small picture without any library */
function png(width, height, [r, g, b]) {
  const crc = buffer => {
    const out = Buffer.alloc(4)
    out.writeUInt32BE(zlib.crc32(buffer))
    return out
  }
  const chunk = (type, data) => {
    const body = Buffer.concat([Buffer.from(type), data])
    const length = Buffer.alloc(4)
    length.writeUInt32BE(data.length)
    return Buffer.concat([length, body, crc(body)])
  }
  const header = Buffer.alloc(13)
  header.writeUInt32BE(width, 0)
  header.writeUInt32BE(height, 4)
  header.set([8, 2, 0, 0, 0], 8)
  const row = Buffer.concat([Buffer.from([0]), Buffer.from(Array(width).fill([r, g, b]).flat())])
  return Buffer.concat([
    Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
    chunk('IHDR', header),
    chunk('IDAT', zlib.deflateSync(Buffer.concat(Array(height).fill(row)))),
    chunk('IEND', Buffer.alloc(0)),
  ])
}

const DATE = { created_at: 1700000000000, created_date: '2023-11-14 22:13:20' }

function insert(db, table, row) {
  const keys = Object.keys(row)
  db.prepare(
    `INSERT OR REPLACE INTO ${table} (${keys.join(',')}) VALUES (${keys.map(() => '?').join(',')})`
  ).run(...keys.map(k => (typeof row[k] === 'boolean' ? Number(row[k]) : row[k])))
}

const COLLECTION = 'Oo30wUZZ0j3n1ILexXOdx'
const id = (prefix, n) => `${prefix}${String(n).padStart(21 - prefix.length, '0')}`

const SETTINGS = {
  isFirstRun: false,
  // The version of the program that is tested: a build made before the version was raised reports the one before
  announcementShownIn: process.env.E2E_APP_VERSION || require('../../announcement.cjs'),
  isSkipAutoStartPrompt: true,
  isAnonymousAnalyticsEnabled: false,
  // The program must not save what the person at this computer copies
  isHistoryEnabled: false,
  userSelectedLanguage: 'en',
  hotKeysShowHideMainAppWindow: '',
  hotKeysShowHideQuickPasteWindow: '',
  isAutoClearSettingsEnabled: false,
  appToursSkippedList: 'HISTORY_PANEL_TOUR,MENU_TOUR,DASHBOARD_CLIPS_TOUR,NAVBAR_TOUR,SETTINGS_TOUR,WHATS_NEW_0_8_TOUR,WHATS_NEW_0_8_1_TOUR',
  isAutoGenerateLinkCardsEnabled: false,
  isAutoPreviewLinkCardsEnabled: false,
  copyPasteDelay: 2,
}

const MENU = [
  { name: 'Plain text', value: 'Plain text value' },
  { name: 'Tom & Jerry && friends', value: 'ampersands' },
  { name: 'Emoji 😀 and 繁體中文 and Ünïcödé', value: 'unicode' },
  { name: 'Long '.repeat(40).trim(), value: 'long name' },
  { name: '-', is_separator: true },
  { name: 'Disabled one', value: 'x', is_disabled: true },
  { name: 'Not active', value: 'x', is_active: false },
  {
    name: 'Folder & more',
    is_folder: true,
    children: [
      { name: 'In the folder', value: 'inside' },
      { name: 'Empty folder', is_folder: true, children: [] },
      { name: '-', is_separator: true },
      {
        name: 'Second level',
        is_folder: true,
        children: [{ name: 'Third level\twith a tab', value: 'deep' }],
      },
    ],
  },
  { name: 'A link', value: 'https://example.com/?a=1&b=2', is_link: true },
]

const CLIPS = [
  { name: 'Text clip', value: 'The quick brown fox\njumps over the lazy dog', is_text: true },
  { name: 'Code clip', value: 'fn main() {\n  println!("Hello");\n}', is_code: true, detected_language: 'rust' },
  { name: 'Link clip', value: 'https://example.com/page', is_link: true, is_text: true },
  { name: 'Masked clip', value: 'secret-value', is_text: true, is_masked: true },
  { name: 'Pinned clip', value: 'pinned', is_text: true, is_pinned: true, pinned_order_number: 1 },
  { name: 'Second pinned clip', value: 'pinned 2', is_text: true, is_pinned: true, pinned_order_number: 2 },
  { name: 'Favorite <b>clip</b> & 😀', value: 'favorite', is_text: true, is_favorite: true, has_emoji: true },
  { name: 'Image clip', is_image: true, image: 'clip' },
  {
    name: 'Template clip',
    value: 'Dear {{name}}',
    is_template: true,
    form_template_options: JSON.stringify({ templateOptions: [{ type: 'text', label: 'name', value: 'Ann', isEnable: true }] }),
  },
]

function history() {
  const items = [
    { value: 'const answer = 42;\nconsole.log(answer);', is_text: true, is_code: true, detected_language: 'javascript', has_masked_words: true },
    { value: 'https://example.com/history?x=1&y=2', is_text: true, is_link: true, links: '["https://example.com/history?x=1&y=2"]' },
    { value: 'Emoji 🎉 & <script>alert(1)</script>', is_text: true, has_emoji: true },
    { value: 'a very long line '.repeat(30).trim(), is_text: true },
    { value: 'password hunter2', is_text: true, is_masked: true },
    { is_image: true, is_image_data: false, image: 'history' },
    { value: 'starred', is_text: true, is_favorite: true },
    { value: 'pinned history one', is_text: true, is_pinned: true, pinned_order_number: 1 },
    { value: 'pinned history two', is_text: true, is_pinned: true, pinned_order_number: 2 },
  ]
  for (let n = 1; n <= 60; n++) {
    items.push({ value: `history line ${n}`, is_text: true, copied_from_app: n % 2 ? 'Editor' : 'Browser' })
  }
  return items
}

/** Adds the same made-up data every time. The program must not be running. */
function addData(work, dbFile) {
  const db = new DatabaseSync(dbFile)
  db.exec('BEGIN')

  for (const [name, value] of Object.entries(SETTINGS)) {
    insert(db, 'settings', {
      name,
      value_text: typeof value === 'string' ? value : null,
      value_bool: typeof value === 'boolean' ? value : null,
      value_int: typeof value === 'number' ? value : null,
    })
  }

  db.exec('DELETE FROM collection_menu; DELETE FROM items WHERE is_menu = 1; DELETE FROM clipboard_history')

  const image = kind => {
    const folder = kind === 'clip' ? 'clip-images' : 'clipboard-images'
    const [width, height] = kind === 'clip' ? [64, 48] : [80, 40]
    const data = png(width, height, kind === 'clip' ? [200, 40, 40] : [40, 90, 200])
    fs.mkdirSync(path.join(work, folder, 'aa'), { recursive: true })
    fs.writeFileSync(path.join(work, folder, 'aa', `${kind}.png`), data)
    return {
      image_path_full_res: `{{base_folder}}/${folder}/aa/${kind}.png`,
      image_height: height,
      image_width: width,
      image_preview_height: height,
      image_hash: kind,
      image_data_url: `data:image/png;base64,${data.toString('base64')}`,
      ...(kind === 'clip' ? { image_type: 'png' } : { image_data_low_res: data, value: null }),
    }
  }

  let count = 0
  const addItem = ({ children, image: kind, ...item }) => {
    const item_id = id('e2eItem', ++count)
    insert(db, 'items', {
      item_id, description: `About ${item.name}`.slice(0, 60), ...DATE,
      updated_at: DATE.created_at, updated_date: DATE.created_date, ...item,
      ...(kind ? image(kind) : {}),
    })
    return item_id
  }

  const addMenu = (items, parent_id) =>
    items.forEach((item, order_number) => {
      const item_id = addItem({ is_menu: true, is_text: !item.is_link, ...item })
      insert(db, 'collection_menu', { collection_id: COLLECTION, item_id, parent_id, order_number })
      if (item.children) addMenu(item.children, item_id)
    })
  addMenu(MENU, null)

  const tab_id = id('e2eTab', 1)
  insert(db, 'tabs', { tab_id, collection_id: COLLECTION, tab_name: 'Test tab & more', tab_order_number: 9, tab_color: 'blue', tab_layout_split: 2 })
  const boards = ['Test board', 'Second board'].map((name, order_number) => {
    const item_id = addItem({ name, is_board: true, is_text: true, layout_split: 1 })
    insert(db, 'collection_clips', { collection_id: COLLECTION, item_id, tab_id, parent_id: null, order_number })
    return item_id
  })
  CLIPS.forEach((clip, order_number) => {
    const item_id = addItem({ is_clip: true, ...clip })
    insert(db, 'collection_clips', { collection_id: COLLECTION, item_id, tab_id, parent_id: boards[0], order_number })
  })

  history().forEach(({ image: kind, ...item }, n) => {
    const at = DATE.created_at - n * 3600e3
    const date = new Date(at).toISOString().replace('T', ' ').slice(0, 19)
    insert(db, 'clipboard_history', {
      history_id: id('e2eHistory', n + 1), title: item.value?.slice(0, 50) ?? null,
      value_preview: item.value?.slice(0, 150) ?? null, value_hash: `hash${n}`,
      created_at: at, updated_at: at, created_date: date, updated_date: date, ...item,
      ...(kind ? image(kind) : {}),
    })
  })

  db.exec('COMMIT')
  db.close()
  return { boards, tab_id }
}

/** All rows, so that everything a command changed can be compared */
function dump(dbFile) {
  const db = new DatabaseSync(dbFile, { readOnly: true })
  const tables = ['collections', 'tabs', 'collection_menu', 'collection_clips', 'items', 'clipboard_history', 'settings', 'link_metadata']
  const result = Object.fromEntries(
    tables.map(table => [
      table,
      db.prepare(`SELECT * FROM ${table} ORDER BY rowid`).all().map(row => {
        const { image_data_low_res, image_data_url, ...rest } = row
        return Object.fromEntries(Object.entries(rest).filter(([, v]) => v !== null))
      }),
    ])
  )
  db.close()
  return result
}

function readIds(dbFile) {
  const db = new DatabaseSync(dbFile, { readOnly: true })
  const ids = [
    ['collections', 'collection_id'], ['tabs', 'tab_id'], ['items', 'item_id'],
    ['clipboard_history', 'history_id'], ['link_metadata', 'metadata_id'],
  ].flatMap(([table, key]) => db.prepare(`SELECT ${key} AS id FROM ${table}`).all().map(r => r.id))
  db.close()
  return ids
}

module.exports = { addData, dump, readIds, png, id, COLLECTION, SETTINGS }

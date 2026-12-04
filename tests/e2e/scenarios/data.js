const http = require('node:http')
const path = require('node:path')
const fs = require('node:fs')
const { dump, id, COLLECTION, png } = require('../lib/data')

const item = n => id('e2eItem', n)
const history = n => id('e2eHistory', n)

const KEYS = {
  collections: ['collection_id'], tabs: ['tab_id'], items: ['item_id'], settings: ['name'],
  clipboard_history: ['history_id'], link_metadata: ['metadata_id'],
  collection_menu: ['collection_id', 'item_id'], collection_clips: ['collection_id', 'item_id', 'tab_id'],
}

/** Only the rows and columns that a command changed */
function changes(before, after) {
  const result = {}
  for (const [table, keys] of Object.entries(KEYS)) {
    const key = row => keys.map(k => row[k]).join('|')
    const old = new Map(before[table].map(row => [key(row), row]))
    const now = new Map(after[table].map(row => [key(row), row]))
    const added = [...now].filter(([k]) => !old.has(k)).map(([, row]) => row)
    const removed = [...old].filter(([k]) => !now.has(k)).map(([, row]) => keys.map(k => row[k]))
    const changed = [...now]
      .filter(([k, row]) => old.has(k) && JSON.stringify(old.get(k)) !== JSON.stringify(row))
      .map(([k, row]) => {
        const was = old.get(k)
        const names = [...new Set([...Object.keys(was), ...Object.keys(row)])]
        return {
          row: keys.map(name => row[name]),
          ...Object.fromEntries(names.filter(n => was[n] !== row[n]).map(n => [n, row[n] ?? null])),
        }
      })
    if (added.length || removed.length || changed.length) result[table] = { added, removed, changed }
  }
  return result
}

/** A server on this computer, for the commands that load something */
async function serve() {
  const image = png(16, 16, [0, 150, 0])
  const server = http.createServer((request, response) => {
    const url = new URL(request.url, 'http://localhost')
    const send = (type, body, status = 200) => {
      response.writeHead(status, { 'content-type': type })
      response.end(body)
    }
    if (url.pathname === '/json') return send('application/json', '{"a":{"b":[1,2,{"c":"deep"}]},"text":"quoted"}')
    if (url.pathname === '/image.png') return send('image/png', image)
    if (url.pathname === '/missing') return send('text/plain', 'not here', 404)
    if (url.pathname === '/echo') {
      let body = ''
      request.on('data', data => (body += data))
      request.on('end', () =>
        send('application/json', JSON.stringify({
          method: request.method, body, query: url.search, test: request.headers['x-test'],
          authorization: request.headers.authorization, type: request.headers['content-type'],
        }))
      )
      return
    }
    send('text/html; charset=utf-8', `<html><head><title>Test page & more</title>
      <meta name="description" content="About the test page">
      <meta property="og:title" content="Open Graph title"><meta property="og:image" content="/image.png">
      </head><body><h1 class="top">Heading</h1><ul><li><a href="/one">One</a></li><li><a href="/two">Two</a></li></ul></body></html>`)
  })
  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve))
  return server
}

module.exports = async ({ app, fresh }) => {
  const { tab_id, boards } = await fresh()
  const results = { read: {}, write: [], tools: {} }

  const read = async (name, command, args) => {
    results.read[name] = await app.invoke(command, args)
  }
  const query = (text, filters = [], codeFilters = [], appFilters = []) => ({
    query: text, filters, codeFilters, appFilters, maxResults: 100,
  })

  await read('collections', 'get_collections')
  await read('collection', 'get_collection', { id: COLLECTION })
  await read('no collection', 'get_collection', { id: 'nothing' })
  await read('menu', 'get_active_collection_with_menu_items')
  await read('clips', 'get_active_collection_with_clips')
  await read('history', 'get_clipboard_history', { limit: 20, offset: 0 })
  await read('history page 2', 'get_clipboard_history', { limit: 20, offset: 20 })
  await read('history without limit', 'get_clipboard_history')
  await read('pinned history', 'get_clipboard_history_pinned')
  await read('one history item', 'get_clipboard_history_by_id', { historyId: history(1) })
  await read('no history item', 'get_clipboard_history_by_id', { historyId: 'nothing' })
  await read('found history item', 'find_clipboard_history_by_id', { historyId: history(6) })
  await read('recent', 'get_recent_clipboard_histories', { limit: 10 })
  await read('count', 'count_clipboard_histories')
  await read('source apps', 'get_history_items_source_apps')
  await read('date range', 'get_clipboard_histories_within_date_range', {
    startDate: '2023-11-14T00:00:00', endDate: '2023-11-14T20:00:00',
  })
  for (const text of ['history line 1', 'LINE 2', '%', '_', "it's", '🎉', '<script>', '']) {
    await read(`find "${text}"`, 'find_clipboard_histories_by_value_or_filters', query(text))
    await read(`search "${text}"`, 'search_clipboard_histories_by_value_or_filters', query(text))
  }
  for (const filter of ['text', 'image', 'link', 'audio', 'code', 'video', 'emoji', 'secret', 'starred', 'pinned']) {
    await read(`filter ${filter}`, 'find_clipboard_histories_by_value_or_filters', query('', [filter]))
  }
  await read('filter language', 'find_clipboard_histories_by_value_or_filters', query('', [], ['javascript']))
  await read('filter app', 'find_clipboard_histories_by_value_or_filters', query('', [], [], ['Editor']))
  await read('filter all', 'find_clipboard_histories_by_value_or_filters', query('line', ['text'], [], ['Browser']))
  await read('wrong arguments', 'get_clipboard_history_by_id', { historyId: 5 })
  await read('missing arguments', 'get_clipboard_history_by_id')
  await read('unknown command', 'this_does_not_exist')
  await read('settings', 'get_app_settings')
  await read('language', 'get_bool_setting', { name: 'isHistoryEnabled' })
  await read('data paths', 'get_data_paths')
  await read('autostart', 'check_osx_accessibility_preferences')

  // Every write command, with the rows that it changed
  const write = async (command, args) => {
    const before = dump(app.db)
    const result = await app.invoke(command, args)
    results.write.push({ command, result, changes: changes(before, dump(app.db)) })
    return result
  }

  await write('create_collection', {
    createCollection: { title: 'New & shiny', isSelected: false, description: 'Made by a test' },
    addDefaultMenuTabBoard: true,
  })
  const created = (await app.invoke('get_collections')).find(c => c.title.startsWith('New')).collectionId
  await write('update_collection_by_id', { updatedCollection: { collectionId: created, title: 'Renamed', isEnabled: false } })
  await write('select_collection_by_id', { selectCollection: { collectionId: created } })
  await write('select_collection_by_id', { selectCollection: { collectionId: COLLECTION } })
  await write('delete_collection_by_id', { deleteCollection: { collectionId: created, deleteAllItemsInCollection: true } })

  const tab = await write('create_tab', { tab: { tabName: 'Another tab', tabOrderNumber: 10, collectionId: COLLECTION, tabColor: 'red' } })
  await write('update_tab', { updatedTab: { tabId: tab, tabName: 'Renamed tab', tabIsHidden: true } })
  await write('update_tabs', { updatedTabs: [{ tabId: tab, tabOrderNumber: 1 }, { tabId: tab_id, tabOrderNumber: 2 }] })
  await write('delete_tab', { tabId: tab })

  const clip = await write('create_item', {
    item: { name: 'Created <clip>', value: 'value 😀', isClip: true, isText: true, orderNumber: 20, parentId: boards[0], tabId: tab_id, collectionId: COLLECTION },
  })
  await write('create_item', {
    item: { name: 'From history', historyId: history(6), isImage: true, isClip: true, orderNumber: 21, parentId: boards[0], tabId: tab_id, collectionId: COLLECTION },
  })
  await write('create_item', {
    item: { name: 'Created menu item', value: 'menu value', isMenu: true, isText: true, orderNumber: 20, collectionId: COLLECTION },
  })
  await write('update_item_by_id', { updatedItem: { itemId: clip, name: 'Changed', value: 'changed', isFavorite: true, color: 'green' } })
  await write('update_items_by_ids', { itemIds: [clip, item(1)], updatedData: { isMasked: true } })
  await write('update_menu_item_by_id', { updatedItem: { itemId: item(1), name: 'Renamed menu item' } })
  await write('update_menu_items_by_ids', { itemIds: [item(1), item(2)], updatedData: { isDisabled: true } })
  await write('update_pinned_items_by_ids', { itemIds: [clip], isPinned: true })
  await write('move_pinned_clip_item_up_down', { itemId: clip, moveUp: true, moveDown: false })
  await write('move_pinned_clip_item_up_down', { itemId: clip, moveUp: false, moveDown: true })
  await write('unpin_all_items_clips')
  await write('duplicate_item', { itemId: clip, collectionId: COLLECTION, tabId: tab_id, boardId: boards[0] })
  await write('duplicate_menu_item', { itemId: item(1), parentId: null, orderNumber: 1, collectionId: COLLECTION })
  await write('link_clip_to_menu_item', {
    item: { name: 'Linked', isMenu: true, orderNumber: 30, collectionId: COLLECTION }, clipId: clip,
  })
  await write('update_moved_menu_items_in_collection', {
    updatedMoveMenuItems: [{ itemId: item(2), orderNumber: 7, parentId: null, collectionId: COLLECTION }],
  })
  await write('update_moved_clips_in_collection', {
    updatedMoveClips: [{ itemId: clip, orderNumber: 1, parentId: boards[1], tabId: tab_id, collectionId: COLLECTION }],
  })
  await write('update_item_value_by_history_id', { historyId: history(1), itemId: clip })
  const picture = path.join(app.work, 'picture.png')
  fs.writeFileSync(picture, png(30, 20, [9, 99, 200]))
  await write('add_image_to_item_id', { itemId: clip, imagePath: picture })
  await write('upload_image_file_to_item_id', { itemId: clip, fileType: 'image/png', buffer: [...png(12, 10, [1, 2, 3])] })
  await write('delete_image_by_item_by_id', { itemId: clip })
  await write('delete_item_by_id', { itemId: clip, collectionId: COLLECTION })
  await write('delete_menu_item_by_id', { itemId: item(1), collectionId: COLLECTION })
  await write('delete_menu_items_by_ids', { itemIds: [item(2), item(3)], collectionId: COLLECTION })
  await write('delete_items_by_ids', { itemIds: [item(17), item(18)], collectionId: COLLECTION })

  await write('insert_clipboard_history', {
    newHistory: {
      historyId: history(900), title: 'Inserted', value: 'Inserted by a test', createdAt: 1700000000000, updatedAt: 1700000000000,
      createdDate: '2023-11-14T22:13:20', updatedDate: '2023-11-14T22:13:20', isText: true,
    },
  })
  await write('update_clipboard_history_by_id', { historyId: history(1), updatedData: { isFavorite: true, title: 'Changed' } })
  await write('update_clipboard_history_by_ids', { historyIds: [history(2), history(3)], updatedData: { isMasked: true } })
  await write('update_pinned_clipboard_history_by_ids', { historyIds: [history(1)], isPinned: true })
  await write('move_pinned_item_up_down', { historyId: history(1), moveUp: true, moveDown: false })
  await write('unpin_all_clipboard_history_items')
  await write('delete_clipboard_history_by_ids', { historyIds: [history(6), history(7)] })
  await write('clear_recent_clipboard_history', { durationType: 'hour', duration: '1', keepPinned: false, keepStarred: false })
  await write('clear_clipboard_history_older_than', { durationType: 'days', olderThen: '1', keepPinned: true, keepStarred: true })

  for (const value of [true, 'text value', 7]) await write('update_setting', { setting: { name: 'e2eSetting', [{ boolean: 'valueBool', string: 'valueText', number: 'valueInt' }[typeof value]]: value } })

  const server = await serve()
  const { port } = server.address()
  const base = `http://localhost:${port}`
  const tool = async (name, command, args) => {
    const result = await app.invoke(command, args)
    results.tools[name] = JSON.parse(JSON.stringify(result ?? null).replaceAll(base, '<server>').replaceAll(String(port), '<port>'))
  }
  const header = { name: 'X-Test', value: 'yes', isEnable: true }
  const filter = (filterType, value) => ({ filterType, value, replace: 'R', isEnable: true })
  await tool('request', 'run_web_request', { request: { url: `${base}/json`, method: 'GET', headers: [], filters: [filter('jsonpath', '$.a.b[2].c')] } })
  await tool('request with regex', 'run_web_request', { request: { url: `${base}/json`, method: 'GET', headers: [], filters: [filter('regex', '"text":"(\\w+)"')] } })
  await tool('post', 'run_web_request', { request: { url: `${base}/echo?q=1`, method: 'POST', headers: [header], body: '{"x":1}', filters: [], auth: { bearerToken: 'made-up', isEnable: true } } })
  await tool('missing page', 'run_web_request', { request: { url: `${base}/missing`, method: 'GET', headers: [], filters: [] } })
  await tool('scraping', 'run_web_scraping', {
    request: { url: `${base}/`, method: 'GET', headers: [], scrapingRules: [{ ruleType: 'cssselector', value: 'li a', returnAttribute: 'href', isEnable: true }], scrapingOptions: { returnType: 'Array' } },
  })
  await tool('link metadata', 'fetch_link_metadata', { url: `${base}/`, itemId: item(13), isPreviewOnly: false })
  await tool('saved link metadata', 'get_link_metadata_by_item_id', { itemId: item(13) })
  await tool('delete link metadata', 'delete_link_metadata', { itemId: item(13) })
  server.close()

  const samples = {
    csv_to_json: 'a,b\n1,2', json_to_csv: '[{"a":1,"b":"x"}]', yaml_to_json: 'a: 1\nb: [x, y]', json_to_yaml: '{"a":[1,2]}',
    markdown_to_html: '# Hi\n\n- **a**', html_to_markdown: '<h1>Hi</h1><p>a <b>b</b></p>', html_to_text: '<p>a <b>b</b></p>',
    html_to_react: '<div class="a" onclick="x()">b</div>', markdown_to_text: '# Hi\n\n**a**', xml_to_json: '<a><b c="1">d</b></a>',
    json_to_xml: '{"a":{"b":1}}', toml_to_json: 'a = 1\n[b]\nc = "d"', json_to_toml: '{"a":1}', csv_to_table: 'a,b\n1,2',
    json_to_table: '[{"a":1}]', html_to_react_components: '<div><p>a</p></div>', nonsense: 'x',
  }
  for (const [conversionType, text] of Object.entries(samples)) await tool(conversionType, 'format_convert', { text, conversionType })
  await tool('check path', 'check_path', { path: app.work })
  await tool('check missing path', 'check_path', { path: path.join(app.work, 'nothing') })
  await tool('folder', 'path_type_check', { path: app.work })
  await tool('file', 'path_type_check', { path: picture })
  // Only calculates, nothing is stored
  const hash = await app.invoke('hash_password', { password: 'made-up' })
  await tool('right password', 'verify_password', { password: 'made-up', hash })
  await tool('wrong password', 'verify_password', { password: 'other', hash })

  return results
}

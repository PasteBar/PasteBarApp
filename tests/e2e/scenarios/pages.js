const { sleep, stableText, goTo } = require('../lib/app')

const PAGES = [
  '/history', '/menu', '/app-settings/collections', '/app-settings/collections/new', '/app-settings/items',
  '/app-settings/history', '/app-settings/preferences', '/app-settings/backup-restore', '/app-settings/security',
]

/** Every page opens, shows the same text and has no errors, also in other languages */
module.exports = async ({ app, fresh }) => {
  await fresh()
  await app.setMainSize(900, 700)

  const page = await app.page('main')
  const open = async path => {
    const before = app.errors.length
    await goTo(page, path)
    const text = await stableText(page)
    const controls = await page.evaluate(() =>
      [...document.querySelectorAll('[role=switch],input,button,a')].reduce((all, e) => {
        const kind = e.getAttribute('role') || e.tagName.toLowerCase()
        all[kind] = (all[kind] || 0) + 1
        return all
      }, {})
    )
    const brokenImages = await page.evaluate(() =>
      [...document.images].filter(i => i.complete && !i.naturalWidth && i.src).map(i => i.src.slice(0, 80))
    )
    return { path: new URL(page.url()).pathname, text, controls, brokenImages, errors: app.errors.slice(before) }
  }

  const result = { pages: {}, languages: {} }
  for (const path of PAGES) result.pages[path] = await open(path)

  for (const language of ['de', 'zhTW', 'ru']) {
    await app.setting('userSelectedLanguage', language)
    await app.restart()
    await app.setMainSize(900, 700)
    result.languages[language] = {
      text: await stableText(await app.page('main')),
      menu: (await app.menu()).menu,
    }
  }
  result.errors = [...new Set(app.errors)].sort()
  return result
}

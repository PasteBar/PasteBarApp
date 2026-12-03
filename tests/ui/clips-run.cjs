const { start, openClips } = require('./clips.cjs')
let pass = 0, all = 0
const check = (name, got, want) => { all++; const ok = got === want; if (ok) pass++; console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}: ${got || '(none)'}${ok ? '' : '   expected: ' + (want || '(none)')}`) }
const at = async (page, name) => { const b = await page.getByText(name, { exact: true }).first().boundingBox(); await page.mouse.move(b.x + 5, b.y + b.height / 2 - 2, { steps: 3 }); await page.waitForTimeout(150); return [b.x + 8, b.y + b.height / 2] }
const shiftClick = async (page, name) => { const p = await at(page, name); await page.keyboard.down('Shift'); await page.mouse.click(...p); await page.keyboard.up('Shift'); await page.waitForTimeout(300) }
const menu = async (page, name, action) => { const p = await at(page, name); await page.mouse.click(...p, { button: 'right' }); await page.waitForTimeout(400); await page.getByRole('menuitem', { name: action, exact: true }).first().click({ timeout: 3000 }); await page.waitForTimeout(400) }
;(async () => {
  let { browser, page } = await start(false)
  for (const c of ['clip11', 'clip12', 'clip23']) await shiftClick(page, c)
  check('off: opening three clips leaves the last one open', await openClips(page), 'clip23')
  await shiftClick(page, 'clip23'); check('off: closing it', await openClips(page), '')
  await menu(page, 'clip11', 'Open'); await menu(page, 'clip13', 'Open'); check('off: with the menu', await openClips(page), 'clip13')
  await browser.close()

  ;({ browser, page } = await start(true))
  for (const c of ['clip11', 'clip12', 'clip23']) await shiftClick(page, c)
  check('on: three clips on two boards stay open', await openClips(page), 'clip11 clip12 clip23')
  await shiftClick(page, 'clip12'); check('on: closing one keeps the others', await openClips(page), 'clip11 clip23')
  await menu(page, 'clip13', 'Open'); check('on: open another with the menu', await openClips(page), 'clip11 clip13 clip23')
  await menu(page, 'clip11', 'Close'); check('on: close one with the menu', await openClips(page), 'clip13 clip23')
  await page.mouse.move(700, 880); await page.waitForTimeout(100)
  await page.keyboard.press('Control+f'); await page.waitForTimeout(400)
  const finds = await page.evaluate(() => [...document.querySelectorAll('input')].filter(i => /find/i.test(i.placeholder) && !/history/i.test(i.placeholder)).length)
  check('on: Ctrl+F searches in one clip', String(finds), '1')

  await page.keyboard.press('Escape')
  // Turn it off and on in User Preferences, without loading the page again
  await page.evaluate(() => { history.pushState({}, '', '/app-settings/preferences'); dispatchEvent(new PopStateEvent('popstate', { state: {} })) })
  await page.waitForTimeout(1200)
  const sw = page.getByRole('switch', { name: 'Keep multiple clips open' })
  check('preference: switch shows the saved value', await sw.getAttribute('aria-checked'), 'true')
  await sw.scrollIntoViewIfNeeded(); await page.waitForTimeout(300);
  await sw.click(); await page.waitForTimeout(300)
  check('preference: turned off and saved', `${await sw.getAttribute('aria-checked')} ${await page.evaluate(() => window.__saved.isMultipleClipsOpenEnabled)}`, 'false false')
  await page.evaluate(() => { history.pushState({}, '', '/history'); dispatchEvent(new PopStateEvent('popstate', { state: {} })) })
  await page.waitForTimeout(1200)
  check('after turning it off: only the last opened clip', await openClips(page), 'clip13')
  await shiftClick(page, 'clip11'); check('after turning it off: one at a time', await openClips(page), 'clip11')
  await browser.close()

  ;({ browser, page } = await start(true))
  const finds2 = () => page.evaluate(() => [...document.querySelectorAll('input')].filter(i => /find in clip/i.test(i.placeholder)).length)
  await shiftClick(page, 'clip11')
  await page.getByText('Other', { exact: true }).first().click(); await page.waitForTimeout(500)
  await shiftClick(page, 'clip31'); check('tabs: clip on the other tab', await openClips(page), 'clip31')
  await page.getByText('Tab', { exact: true }).first().click(); await page.waitForTimeout(500)
  check('tabs: first clip is still open', await openClips(page), 'clip11')
  await page.mouse.move(700, 880); await page.waitForTimeout(100); await page.keyboard.press('Control+f'); await page.waitForTimeout(400)
  check('tabs: Ctrl+F searches in the clip on this tab', String(await finds2()), '1')
  await browser.close()

  ;({ browser, page } = await start(true))
  await shiftClick(page, 'clip11'); await shiftClick(page, 'clip13')
  await page.evaluate(() => window.__deleteClip('clip13')); await page.waitForTimeout(600)
  await page.evaluate(() => window.__emit('settings-store-sync', { setting: 'isMultipleClipsOpenEnabled', value: false }, 'history')); await page.waitForTimeout(400)
  check('turned off in another window, last opened clip was deleted', await openClips(page), 'clip11')
  await shiftClick(page, 'clip12'); check('and then one at a time', await openClips(page), 'clip12')
  await browser.close()

  ;({ browser, page } = await start(true))
  await shiftClick(page, 'clip21') // in the pinned panel
  await shiftClick(page, 'clip11')
  await at(page, 'clip21'); await page.keyboard.press('Control+f'); await page.waitForTimeout(400)
  check('pinned and board clip open, mouse on the pinned one: one search field', String(await page.evaluate(() => [...document.querySelectorAll('input')].filter(i => /find in clip/i.test(i.placeholder)).length)), '1')
  await browser.close()

  ;({ browser, page } = await start(true))
  await shiftClick(page, 'clip11'); await shiftClick(page, 'clip14')
  await page.mouse.move(700, 880); await page.waitForTimeout(100); await page.keyboard.press('Control+f'); await page.waitForTimeout(400)
  check('clip without text opened last: Ctrl+F searches in the text clip', String(await page.evaluate(() => [...document.querySelectorAll('input')].filter(i => /find in clip/i.test(i.placeholder)).length)), '1')
  await browser.close()
  console.log(`${pass} of ${all} passed`); process.exit(pass === all ? 0 : 1)
})().catch(e => { console.log('ERROR', String(e).slice(0, 700)); process.exit(1) })

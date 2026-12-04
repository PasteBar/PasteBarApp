// {{date}} and {{time}} in clips: untouched while the setting is off, and shown with their value when it is on
const { start } = require('./clips.cjs')
let pass = 0, all = 0
const check = (name, got, want) => { all++; const ok = JSON.stringify(got) === JSON.stringify(want); if (ok) pass++; console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}: ${JSON.stringify(got)}${ok ? '' : `   expected: ${JSON.stringify(want)}`}`) }

const options = JSON.stringify({ templateOptions: [{ id: '1', type: 'text', label: 'name', value: 'Anna', isEnable: true }], templateOutputFormat: 'text' })
const items = [
  { id: 'letter', orderNumber: 0, value: 'On {{date}} at {{time:HH}} or {{time:hh A}} for {{unknown}}' },
  { id: 'program', orderNumber: 0, isCode: true, isText: false, detectedLanguage: 'javascript', value: 'const a = "{{date}}"' },
  { id: 'reply', orderNumber: 0, isTemplate: true, isText: false, value: 'Hello {{name}}, it is {{date:DD.MM.YYYY}}', formTemplateOptions: options },
]
const on = { isDatePlaceholdersEnabled: { valueBool: true } }
const two = n => String(n).padStart(2, '0')
const d = new Date(), year = d.getFullYear(), month = two(d.getMonth() + 1), day = two(d.getDate())

const badges = (page, text) => page.evaluate(t => [...document.querySelectorAll('[class*="bg-purple"]')].filter(b => !b.querySelector('[class*="bg-purple"]') && b.textContent.trim().startsWith(t)).length, text)
const openClip = async (page, name) => {
  const b = await page.getByText(name, { exact: true }).first().boundingBox()
  await page.mouse.click(b.x + 8, b.y + b.height / 2, { button: 'right' })
  await page.waitForTimeout(500)
  await page.getByRole('menuitem', { name: /^Open/ }).first().click()
  await page.waitForTimeout(900)
}

async function clips(name, settings, dates) {
  const t = await start(true, { items, settings })
  const { page } = t
  for (const id of ['reply', 'program', 'letter']) await openClip(page, id)
  check(`${name}: names shown as dates`, [await badges(page, 'date'), await badges(page, 'time:HH'), await badges(page, 'unknown')], dates ? [2, 1, 0] : [0, 0, 0])
  const texts = await page.evaluate(() => document.body.innerText)
  check(`${name}: the code clip keeps its text`, texts.includes('{{date}}"'), true)
  check(`${name}: an unknown name keeps its braces`, texts.includes('{{unknown}}'), true)
  check(`${name}: template says that a field is missing`, await page.getByText('Found in template but missing').count(), dates ? 0 : 1)
  if (process.env.SHOT) await page.screenshot({ path: `${process.env.SHOT}-${dates ? 'on' : 'off'}.png` })
  await t.browser.close()
}

async function own() {
  const t = await start(false, { items, settings: { ...on, globalTemplatesEnabled: { valueBool: true }, globalTemplates: { valueText: JSON.stringify([{ id: '5', name: 'Date', value: 'my own date', isEnabled: true }]) } } })
  const { page } = t
  await openClip(page, 'letter')
  await page.getByText('date', { exact: true }).first().hover()
  await page.waitForTimeout(900)
  check('a template of the user with this name wins', await page.getByText('my own date').count() > 0, true)
  await t.browser.close()
}

async function settings() {
  const t = await start(false)
  const { page } = t
  await page.evaluate(() => { history.pushState({}, '', '/app-settings/preferences'); dispatchEvent(new PopStateEvent('popstate', { state: {} })) })
  await page.waitForTimeout(1200)
  const toggle = page.getByRole('switch', { name: 'Date and Time in Clips' })
  check('settings: off by default', await toggle.getAttribute('aria-checked'), 'false')
  check('settings: no formats while it is off', await page.getByRole('combobox', { name: 'Date format' }).count(), 0)
  await toggle.click()
  await page.waitForTimeout(500)
  const format = page.getByRole('combobox', { name: 'Date format' })
  check('settings: the standard format', await format.innerText(), `${year}-${month}-${day} (YYYY-MM-DD)`)
  await format.click()
  await page.getByRole('option').nth(1).click()
  await page.waitForTimeout(400)
  check('settings: another format', await format.innerText(), `${day}.${month}.${year} (DD.MM.YYYY)`)
  check('settings: saved', await page.evaluate(() => [window.__saved.isDatePlaceholdersEnabled, window.__saved.datePlaceholderFormat]), [true, 'DD.MM.YYYY'])
  await t.browser.close()
}

;(async () => {
  await clips('off', {}, false)
  await clips('on', on, true)
  await own()
  await settings()
  console.log(`${pass} of ${all} passed`)
  process.exit(pass === all ? 0 : 1)
})().catch(e => { console.log('ERROR', String(e).slice(0, 700)); process.exit(1) })

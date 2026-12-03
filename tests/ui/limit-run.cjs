// The maximum number of history items: the switch, the question, and what is sent to the backend
const { start } = require('./clips.cjs')
let pass = 0, all = 0
const check = (name, got, want) => { all++; const ok = JSON.stringify(got) === JSON.stringify(want); if (ok) pass++; console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}: ${JSON.stringify(got)}${ok ? '' : `   expected: ${JSON.stringify(want)}`}`) }

async function run({ settings = {}, answer, over }) {
  const t = await start(false, { settings })
  const { page } = t
  await page.evaluate(({ answer, over }) => {
    window.__log = []
    window.__commands.count_history_items_over_limit = ({ limit }) => { window.__log.push(`count ${limit}`); return Math.max(0, over - limit) }
    window.__commands.apply_history_limit = () => { window.__log.push(`apply ${window.__saved.isHistoryLimitEnabled} ${window.__saved.historyLimit}`); return 1 }
    window.__answers['plugin:dialog|message'] = answer ? 'Ok' : 'Cancel'
    history.pushState({}, '', '/app-settings/history'); dispatchEvent(new PopStateEvent('popstate', { state: {} }))
  }, { answer, over })
  await page.waitForTimeout(1500)
  const toggle = page.getByRole('switch', { name: 'Maximum Number of History Items' })
  const number = page.getByRole('combobox', { name: 'Number of items' })
  await toggle.scrollIntoViewIfNeeded()
  const state = async () => ({ on: (await toggle.getAttribute('aria-checked')) === 'true', number: await number.innerText(), asked: await page.evaluate(() => window.__plugin.splice(0).filter(c => c.cmd === 'plugin:dialog|message').map(c => (c.args.message.match(/[\d,]+/) || [''])[0])), log: await page.evaluate(() => window.__log.splice(0)) })
  const choose = async text => { await number.click(); await page.getByRole('option', { name: text, exact: true }).click(); await page.waitForTimeout(500) }
  const click = async () => { await toggle.click(); await page.waitForTimeout(500) }
  await page.evaluate(() => { window.__plugin.length = 0 })
  return { ...t, state, choose, click }
}

;(async () => {
  let t = await run({ answer: true, over: 3500 })
  check('off by default', await t.state(), { on: false, number: '1,000', asked: [], log: [] })
  await t.choose('500')
  check('a number chosen while it is off deletes nothing', await t.state(), { on: false, number: '500', asked: [], log: [] })
  await t.click()
  check('turned on: asks with the number, saves, then deletes', await t.state(), { on: true, number: '500', asked: ['3,000'], log: ['count 500', 'apply true 500'] })
  await t.choose('5,000')
  check('a larger number does not ask', await t.state(), { on: true, number: '5,000', asked: [], log: ['count 5000', 'apply true 5000'] })
  await t.click()
  check('turned off: nothing is deleted', await t.state(), { on: false, number: '5,000', asked: [], log: [] })
  check('turned off: saved', await t.page.evaluate(() => window.__saved.isHistoryLimitEnabled), false)
  await t.browser.close()

  t = await run({ answer: false, over: 3500 })
  await t.click()
  check('the answer is no: it stays off', await t.state(), { on: false, number: '1,000', asked: ['2,500'], log: ['count 1000'] })
  await t.browser.close()

  t = await run({ settings: { isHistoryLimitEnabled: { valueBool: true }, historyLimit: { valueInt: 2500 } }, answer: false, over: 3500 })
  await t.choose('100')
  check('a smaller number, the answer is no: the old one stays', await t.state(), { on: true, number: '2,500', asked: ['3,400'], log: ['count 100'] })
  await t.browser.close()
  console.log(`${pass} of ${all} passed`)
  process.exit(pass === all ? 0 : 1)
})().catch(e => { console.log('ERROR', String(e).slice(0, 700)); process.exit(1) })

const fs = require('node:fs')
const os = require('node:os')
const path = require('node:path')
const { parseArgs } = require('node:util')
const { App, DB_NAME } = require('./lib/app')
const { Win } = require('./lib/win')
const { addData, readIds } = require('./lib/data')
const { createNormalizer } = require('./lib/normalize')

const SCENARIOS = ['start', 'data', 'pages', 'windows', 'style', 'tray', 'quickpaste', 'sync', 'hotkeys']

const { values } = parseArgs({
  options: {
    exe: { type: 'string' },
    version: { type: 'string' },
    identifier: { type: 'string' },
    name: { type: 'string' },
    work: { type: 'string' },
    port: { type: 'string', default: '9341' },
    only: { type: 'string' },
    keep: { type: 'boolean', default: false },
  },
})
const { exe, version, identifier } = values
if (!exe || !identifier || !['v1', 'v2'].includes(version)) {
  console.error(
    'node run.js --exe <debug program> --version v1|v2 --identifier <...compare...>\n' +
      '  [--name <name of the results>] [--only tray,data] [--work <folder>] [--port 9341] [--keep]'
  )
  process.exit(2)
}
const name = values.name || version
if (!/^[\w-]+$/.test(name)) throw new Error('--name is part of a folder name: use letters, numbers, - and _')
// Always a folder of its own, because it is deleted
const work = path.resolve(values.work || os.tmpdir(), `pastebar-e2e-${name}`)
const seed = `${work}-seed`
const output = path.resolve(`results-${name}.json`)

async function main() {
  const win = new Win()
  const app = new App({ exe: path.resolve(exe), version, identifier, work, port: Number(values.port), win })
  process.on('exit', () => app.kill())
  process.on('SIGINT', () => process.exit(1))

  let ids = []

  /** Starts with the same made-up data every time */
  async function fresh() {
    await app.quit()
    await app.clean()
    if (!fs.existsSync(path.join(seed, DB_NAME))) {
      // The program creates its database itself
      await app.start()
      await app.setting('isHistoryEnabled', false)
      await app.setting('isAnonymousAnalyticsEnabled', false)
      await app.quit()
      fs.mkdirSync(seed, { recursive: true })
      fs.copyFileSync(app.db, path.join(seed, DB_NAME))
      await app.clean()
    }
    fs.mkdirSync(work, { recursive: true })
    fs.copyFileSync(path.join(seed, DB_NAME), app.db)
    const made = addData(work, app.db)
    ids = readIds(app.db)
    await app.start()
    await app.settled(1000)
    return made
  }

  const scaleOf = async label => (await app.page(label)).evaluate(() => devicePixelRatio)

  const selected = values.only ? values.only.split(',') : SCENARIOS
  const results = values.only && fs.existsSync(output) ? JSON.parse(fs.readFileSync(output, 'utf8')) : {}
  fs.rmSync(seed, { recursive: true, force: true })
  let failed = 0

  for (const scenario of selected) {
    const started = Date.now()
    ids = []
    let result
    try {
      result = await require(`./scenarios/${scenario}`)({ app, win, fresh, scaleOf })
      await app.quit()
    } catch (error) {
      failed++
      console.error(error)
      result = { failed: String(error.message), log: app.output?.slice(-6000) }
      const { exited } = app
      app.kill()
      await exited
    }
    const normalize = createNormalizer({ work, systemDirs: app.systemDirs, knownIds: ids })
    results[scenario] = normalize(JSON.parse(JSON.stringify(result)))
    fs.writeFileSync(output, JSON.stringify(results, null, 2) + '\n')
    const seconds = Math.round((Date.now() - started) / 1000)
    console.log(`${result.failed ? 'FAILED' : 'done  '} ${scenario} (${seconds} s)`)
  }

  app.removeFromAutostart()
  if (!values.keep) {
    await app.clean()
    fs.rmSync(seed, { recursive: true, force: true })
  }
  win.stop()
  console.log(output)
  process.exit(failed ? 1 : 0)
}

main()

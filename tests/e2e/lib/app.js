const { spawn, execFileSync } = require('node:child_process')
const fs = require('node:fs')
const path = require('node:path')
const { chromium } = require('playwright-core')
const versions = require('./versions')

const sleep = ms => new Promise(resolve => setTimeout(resolve, ms))

async function waitFor(what, check, timeout = 15000) {
  const end = Date.now() + timeout
  for (;;) {
    const value = await check()
    if (value) return value
    if (Date.now() > end) throw new Error(`Timeout: ${what}`)
    await sleep(50)
  }
}

// These write to the clipboard of the person at this computer, send keys, or change passwords
// that are shared with the installed PasteBar.
const FORBIDDEN =
  /copy_text|copy_paste|copy_history_item|copy_clip_item|run_form_fill|run_template_fill|quickpaste_hide_paste_close|os_password|run_shell_command|autostart|open_path_or_app|download_and_execute|plugin:/

const EVENTS = [
  'window-events',
  'split-view-changed',
  'settings-store-sync',
  'setting:update',
  'signal-store-sync',
  'execMenuItemById',
  'navigate-main',
]

const DB_NAME = 'local.pastebar-db.data'

class App {
  /**
   * @param {object} options
   * @param {string} options.exe debug build that contains the interface
   * @param {'v1' | 'v2'} options.version
   * @param {string} options.identifier of this build, which must contain "compare"
   * @param {string} options.work folder for the data, emptied before each scenario
   * @param {number} options.port for the DevTools protocol
   */
  constructor({ exe, version, identifier, work, port, win }) {
    if (!/compare/i.test(identifier)) {
      throw new Error('Refusing to run: the build needs its own identifier with "compare" in it')
    }
    this.adapter = versions[version]
    Object.assign(this, { version, identifier, work, port, win })
    // Debug builds keep their data three folders above the program
    this.exe = path.join(work, 'app', 'target', 'debug', path.basename(exe))
    this.source = exe
    this.errors = []
    this.offline = []
  }

  get db() {
    return path.join(this.work, DB_NAME)
  }

  /** Where the program keeps window positions, and the browser its data */
  get systemDirs() {
    return [process.env.APPDATA, process.env.LOCALAPPDATA].map(dir => path.join(dir, this.identifier))
  }

  async clean() {
    if (this.process) throw new Error('Still running')
    for (const dir of [this.work, ...this.systemDirs]) {
      // The browser processes end a little later than the program
      await waitFor(`${dir} can be deleted`, () => {
        try {
          fs.rmSync(dir, { recursive: true, force: true })
          return true
        } catch {
          return false
        }
      })
    }
  }

  /** No page and no request of the backend gets out of this computer */
  environment() {
    return {
      ...process.env,
      WEBVIEW2_ADDITIONAL_BROWSER_ARGUMENTS: [
        `--remote-debugging-port=${this.port}`,
        '--host-resolver-rules="MAP * ~NOTFOUND, EXCLUDE 127.0.0.1, EXCLUDE localhost, EXCLUDE *.localhost"',
      ].join(' '),
      HTTP_PROXY: 'http://127.0.0.1:9',
      HTTPS_PROXY: 'http://127.0.0.1:9',
      ALL_PROXY: 'http://127.0.0.1:9',
      NO_PROXY: 'localhost,127.0.0.1',
    }
  }

  async start() {
    fs.mkdirSync(path.dirname(this.exe), { recursive: true })
    if (!fs.existsSync(this.exe)) fs.copyFileSync(this.source, this.exe)

    this.errors = []
    this.offline = []
    this.output = ''
    this.process = spawn(this.exe, [], {
      cwd: this.work,
      env: this.environment(),
    })
    this.pid = this.process.pid
    this.exited = new Promise(resolve => this.process.on('exit', code => resolve(code)))
    this.process.on('exit', () => (this.process = null))
    for (const stream of ['stdout', 'stderr']) {
      this.process[stream].on('data', data => (this.output += data))
    }

    const url = `http://127.0.0.1:${this.port}`
    await waitFor(
      'the browser of the program',
      () => {
        if (!this.process) throw new Error(`The program ended:\n${this.output.slice(-2000)}`)
        return fetch(`${url}/json/version`).then(r => r.ok, () => false)
      },
      30000
    )
    this.browser = await chromium.connectOverCDP(url)
    this.context = this.browser.contexts()[0]
    this.context.on('page', page => this.watch(page))
    this.context.pages().forEach(page => this.watch(page))
    await this.page('main')
  }

  watch(page) {
    if (page.url().startsWith('devtools:')) return
    const where = () => new URL(page.url()).pathname
    page.on('pageerror', e => this.errors.push(`${where()}: ${e.message ?? e}`))
    page.on('console', message => {
      if (message.type() !== 'error') return
      // Requests are blocked, so these are expected
      const isOffline = /Failed to load resource: net::ERR_NAME|Check Update Error/.test(message.text())
      const list = isOffline ? this.offline : this.errors
      list.push(`${where()}: ${message.text()}`)
    })
  }

  /** Labels are read from the page, because each window has its own file */
  async labelOf(page) {
    if (page.isClosed() || !/^https?:\/\/tauri\.localhost/.test(page.url())) return null
    return page
      .evaluate(() =>
        window.isMainWindow
          ? 'main'
          : window.isHistoryWindow
            ? 'history'
            : !window.isQuickPasteWindow
              ? 'other'
              : // The next one, which is hidden and has not started
                window.isQuickPastePrepared && !document.getElementById('root')?.childElementCount
                ? 'prepared'
                : 'quickpaste'
      )
      .catch(() => null)
  }

  async findPage(label) {
    for (const page of this.context.pages()) {
      if ((await this.labelOf(page)) === label) return page
    }
    return null
  }

  /** The page of a window, when it has loaded */
  async page(label) {
    const page = await waitFor(`page ${label}`, () => this.findPage(label), 20000)
    await waitFor(`backend of ${label}`, () =>
      page.evaluate(this.adapter.page.ready).catch(() => false)
    )
    await page.waitForFunction(() => document.getElementById('root')?.childElementCount > 0)
    return page
  }

  async labels() {
    const labels = await Promise.all(this.context.pages().map(page => this.labelOf(page)))
    return labels.filter(label => label && label !== 'prepared').sort()
  }

  /** Calls a command of the backend. A rejected one returns { rejected }. */
  async invoke(command, args = {}, label = 'main') {
    if (FORBIDDEN.test(command)) throw new Error(`Not allowed in tests: ${command}`)
    const page = await this.page(label)
    return page
      .evaluate(this.adapter.page.invoke, { command, args })
      .catch(e => ({ rejected: String(e.message).replace(/^page\.evaluate: /, '').split('\n')[0] }))
  }

  async listen(label = 'main') {
    const page = await this.page(label)
    await page.evaluate(this.adapter.page.listen, EVENTS)
  }

  async takeEvents(label = 'main') {
    const page = await this.page(label)
    return page.evaluate(() => window.__events.splice(0))
  }

  async setting(name, value) {
    const key = { boolean: 'valueBool', string: 'valueText', number: 'valueInt' }[typeof value]
    return this.invoke('update_setting', { setting: { name, [key]: value } })
  }

  async settings() {
    return JSON.parse(await this.invoke('get_app_settings')).settings
  }

  /** The windows of PasteBar by label, as the system sees them */
  async windows() {
    const all = await this.win.call('windows', { pid: this.pid })
    const find = test => all.find(w => test(w) && !w.styles.includes('popup') && w.class !== this.adapter.tray.class)
    const result = {
      main: find(w => w.title === 'PasteBar'),
      history: find(w => w.title === 'PasteBar History'),
      quickpaste: find(w => /Quick Paste/.test(w.title)),
    }
    return Object.fromEntries(Object.entries(result).filter(([, w]) => w))
  }

  /** The windows when nothing has changed for a while */
  async settled(quiet = 700) {
    let last = ''
    let since = Date.now()
    const end = Date.now() + 15000
    for (;;) {
      const windows = await this.windows()
      const now = JSON.stringify(windows, (key, value) => (key === 'foreground' ? undefined : value))
      if (now !== last) {
        last = now
        since = Date.now()
      } else if (Date.now() - since > quiet) {
        return windows
      }
      if (Date.now() > end) throw new Error('The windows do not settle')
      await sleep(80)
    }
  }

  /** Which windows are open, in a short form that is easy to compare */
  async open() {
    const windows = await this.settled()
    return Object.fromEntries(
      Object.entries(windows).map(([label, w]) => [
        label,
        w.minimized ? 'minimized' : !w.visible ? 'hidden' : w.maximized ? 'maximized' : 'open',
      ])
    )
  }

  /** A fixed size of the main window in points, because the size decides how much text is on a page */
  async setMainSize(width, height) {
    const scale = await (await this.page('main')).evaluate(() => devicePixelRatio)
    const [x, y, w, h] = [20, 20, width, height].map(n => Math.round(n * scale))
    const { main } = await this.windows()
    await this.win.call('set_bounds', { hwnd: main.hwnd, x, y, width: w, height: h })
    await this.settled()
  }

  click(button, wait) {
    return this.win.call('tray_click', { pid: this.pid, tray: this.adapter.tray, button, wait })
  }

  async menu() {
    return this.click('right', 3)
  }

  /** Ends the program as its own menu does, so that it saves everything */
  async quit() {
    if (!this.process) return
    const exited = this.exited
    const page = await this.page('main')
    // It is gone before it can answer
    page.evaluate(this.adapter.page.invoke, { command: 'quit_app', args: {} }).catch(() => {})
    const code = await Promise.race([exited, sleep(8000).then(() => 'timeout')])
    if (code === 'timeout') {
      this.kill()
      throw new Error('quit_app did not end the program')
    }
    await this.browser.close().catch(() => {})
    await sleep(300)
    return code
  }

  /** A build that starts with Windows must not stay there after the test */
  removeFromAutostart() {
    const key = 'HKCU\\Software\\Microsoft\\Windows\\CurrentVersion\\Run'
    const entries = execFileSync('reg', ['query', key], { encoding: 'utf8' })
    for (const line of entries.split(/\r?\n/)) {
      const [, name, value] = /^ {4}(.+?) {4}REG_\w+ {4}(.*)$/.exec(line) ?? []
      if (value?.toLowerCase().includes(this.exe.toLowerCase())) {
        execFileSync('reg', ['delete', key, '/v', name, '/f'], { stdio: 'ignore' })
      }
    }
  }

  kill() {
    if (!this.process) return
    // With its browser processes
    try {
      execFileSync('taskkill', ['/PID', String(this.pid), '/T', '/F'], { stdio: 'ignore' })
    } catch {
      // Already gone
    }
  }

  async restart() {
    await this.quit()
    await this.start()
    return this.open()
  }
}

/** Changes the page as the interface does, without loading it again */
async function goTo(page, path) {
  await page.evaluate(to => {
    history.pushState({}, '', to)
    dispatchEvent(new PopStateEvent('popstate', { state: {} }))
  }, path)
  await sleep(500)
}

/**
 * Presses a button from the page. Not with the simulated mouse of the DevTools protocol: after
 * such a click, WebView2 puts a window back to its first place when it is activated.
 */
const press = async locator => {
  await locator.waitFor()
  await locator.evaluate(element => element.click())
}

/** What can be read on the page, when it does not change any more */
async function stableText(page) {
  let last = null
  for (let i = 0; i < 30; i++) {
    const text = await page.evaluate(() =>
      document.body.innerText.split('\n').map(line => line.trim()).filter(Boolean).join('\n')
    )
    if (text === last) return text
    last = text
    await sleep(400)
  }
  return last
}

module.exports = { App, sleep, waitFor, press, goTo, stableText, DB_NAME }

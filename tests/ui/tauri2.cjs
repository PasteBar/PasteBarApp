// Makes the fake backend of the checks look like Tauri 2. The checks themselves stay the same.
// Commands of Tauri and its plugins only work if the capability files allow them.
const fs = require('fs')
const path = require('path')

const CAPABILITIES = process.env.CAPABILITIES || path.resolve(__dirname, '../../src-tauri/capabilities')

function allowedCommands() {
  const allowed = {}
  for (const file of fs.readdirSync(CAPABILITIES)) {
    const { windows, permissions } = JSON.parse(fs.readFileSync(path.join(CAPABILITIES, file), 'utf8'))
    const commands = permissions.flatMap(permission => {
      if (permission === 'core:event:default') return ['listen', 'unlisten', 'emit', 'emit_to'].map(c => `plugin:event|${c}`)
      const [, plugin, name] = permission.match(/^(?:core:)?([\w-]+):allow-([\w-]+)$/)
      return `plugin:${plugin}|${name.replace(/-/g, '_')}`
    })
    for (const label of windows) allowed[label] = [...(allowed[label] || []), ...commands]
  }
  return allowed
}

function shim({ allowed, announcement }) {
  window.__announcementTitle = announcement
  // Tauri 2 does not say which window sent an event, so the pages send it along
  const WINDOW_EVENTS = ['user-activity', 'audio-player', 'settings-store-sync', 'signal-store-sync']
  const label = () => window.__TAURI_METADATA__.__currentWindow.label
  let uid = 100000
  const callbacks = new Map()
  window.__denied = []
  window.__plugin = []
  window.__answers = {}

  const v1 = message =>
    new Promise((resolve, reject) => {
      const callback = uid++
      const error = uid++
      window[`_${callback}`] = resolve
      window[`_${error}`] = reject
      window.__TAURI_IPC__({ ...message, callback, error })
    })

  const emit = window.__emit
  window.__emit = (event, payload, windowLabel) =>
    emit(event, WINDOW_EVENTS.includes(event) ? { windowLabel: windowLabel || 'main', payload } : payload)

  window.__TAURI_OS_PLUGIN_INTERNALS__ = { os_type: 'windows', platform: 'windows', version: '10.0.19045', arch: 'x86_64', family: 'windows' }
  window.__TAURI_EVENT_PLUGIN_INTERNALS__ = { unregisterListener() {} }
  window.__runCallback = (id, data) => callbacks.get(id)?.(data)

  window.__TAURI_INTERNALS__ = {
    get metadata() { return { currentWindow: { label: label() }, currentWebview: { windowLabel: label(), label: label() } } },
    convertFileSrc: (file, protocol = 'asset') => `https://${protocol}.localhost/${encodeURIComponent(file)}`,
    transformCallback(callback) {
      const id = uid++
      callbacks.set(id, callback)
      window[`_${id}`] = callback
      return id
    },
    unregisterCallback: id => callbacks.delete(id),
    runCallback: (id, data) => callbacks.get(id)?.(data),
    async invoke(cmd, args = {}) {
      args = JSON.parse(JSON.stringify(args))
      if (!cmd.startsWith('plugin:')) return v1({ cmd, ...args })
      if (!allowed[label()]?.includes(cmd)) {
        window.__denied.push(`${label()} ${cmd}`)
        throw `${cmd} not allowed by ACL`
      }
      window.__plugin.push({ cmd, args })
      if (cmd in window.__answers) return window.__answers[cmd]
      const [plugin, name] = cmd.slice('plugin:'.length).split('|')
      if (cmd === 'plugin:event|listen') return v1({ cmd: 'tauri', __tauriModule: 'Event', message: { cmd: 'listen', event: args.event, handler: args.handler } })
      if (cmd === 'plugin:event|emit') {
        const payload = WINDOW_EVENTS.includes(args.event) ? args.payload.payload : args.payload
        return v1({ cmd: 'tauri', __tauriModule: 'Event', message: { cmd: 'emit', event: args.event, payload } })
      }
      if (plugin === 'window') {
        // Only destroy closes a window without asking
        const type = name === 'destroy' ? 'close' : name === 'close' ? 'closeRequested' : name.replace(/_(\w)/g, (_, c) => c.toUpperCase())
        return v1({ cmd: 'tauri', __tauriModule: 'Window', message: { cmd: 'manage', data: { label: args.label, cmd: { type, payload: args.value } } } })
      }
      return null
    },
  }
}

module.exports = { shim, options: () => ({ allowed: allowedCommands(), announcement: require('../announcement.cjs') }) }

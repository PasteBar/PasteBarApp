/** What differs between the programs. Everything else is the same for both. */

// How the pages reach the backend. These functions run inside the page.
const tauri1 = {
  ready: () => typeof window.__TAURI_INVOKE__ === 'function',
  invoke: ({ command, args }) => window.__TAURI_INVOKE__(command, args),
  listen: names => {
    window.__events = []
    return Promise.all(
      names.map(event =>
        window.__TAURI_INVOKE__('tauri', {
          __tauriModule: 'Event',
          message: {
            cmd: 'listen',
            event,
            windowLabel: null,
            handler: window.__TAURI__.transformCallback(e =>
              window.__events.push({ event: e.event, payload: e.payload })
            ),
          },
        })
      )
    ).then(() => null)
  },
}

const tauri2 = {
  ready: () => typeof window.__TAURI_INTERNALS__?.invoke === 'function',
  invoke: ({ command, args }) => window.__TAURI_INTERNALS__.invoke(command, args),
  listen: names => {
    window.__events = []
    return Promise.all(
      names.map(event =>
        window.__TAURI_INTERNALS__.invoke('plugin:event|listen', {
          event,
          target: { kind: 'Any' },
          // Events of the pages carry the window that sent them, next to the payload itself
          handler: window.__TAURI_INTERNALS__.transformCallback(e =>
            window.__events.push({
              event: e.event,
              payload: e.payload?.windowLabel && 'payload' in e.payload ? e.payload.payload : e.payload,
            })
          ),
        })
      )
    ).then(() => null)
  },
}

module.exports = {
  v1: {
    page: tauri1,
    // tao 0.16, system_tray.rs
    tray: { class: 'tao_system_tray_app', message: 6004, uid: 6001 },
  },
  v2: {
    page: tauri2,
    // tray-icon 0.25, platform_impl/windows/mod.rs. The uid is not looked at.
    tray: { class: 'tray_icon_app', message: 6002, uid: 1 },
  },
}

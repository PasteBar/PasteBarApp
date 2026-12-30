// Starts the interface on its own and runs all checks, or one: node run.js [port] [name]
const { spawn, spawnSync } = require('node:child_process')
const path = require('node:path')

const port = process.argv[2] || '4466'
const root = path.resolve(__dirname, '../..')
const ui = path.join(root, 'packages/pastebar-app-ui')

const env = {
  ...process.env,
  VITE_DISABLE_SAVE_TRANSLATIONS: '1',
  // Also when it is in .env
  VITE_SHOW_ANNOUNCEMENT: '',
  CAPABILITIES: path.join(root, 'src-tauri/capabilities'),
}

async function main() {
  const vite = spawn(
    process.execPath,
    // With another mode than "npm start", because Vite allows only one server for each
    [path.join(root, 'node_modules/vite/bin/vite.js'), '--port', port, '--strictPort', '--mode', 'checks'],
    { cwd: ui, env, stdio: 'ignore' }
  )
  process.on('exit', () => vite.kill())

  const url = `http://localhost:${port}`
  for (let i = 0; i < 60; i++) {
    if (await fetch(`${url}/index.html`).then(r => r.ok, () => false)) break
    await new Promise(resolve => setTimeout(resolve, 1000))
  }

  let failed = 0
  const names = ['quickclip-run', 'extras-run', 'texts-run', 'quickpaste-run', 'links-run', 'clips-run', 'drag-run', 'tab-drag-run', 'selected-move-run', 'selected-scroll-run', 'delete-run', 'dates-run', 'limit-run', 'compact-run', 'board-sizes-run', 'settings-file-run', 'portable-run', 'find-run', 'history-find-run', 'languages-run', 'split-run', 'announcement-run', 'whats-new-run', 'tours-run', 'tauri2-run']
  if (process.argv[3] && !names.includes(process.argv[3])) {
    console.error(`Unknown. There are: ${names.join(', ')}`)
    process.exit(1)
  }
  for (const name of names.filter(name => !process.argv[3] || name === process.argv[3])) {
    console.log(`== ${name}`)
    const page = ['quickpaste-run', 'links-run'].includes(name) ? `${url}/quickpaste-index.html` : url
    const { status } = spawnSync(process.execPath, [path.join(__dirname, `${name}.cjs`)], {
      env: { ...env, QP_URL: page },
      stdio: 'inherit',
    })
    if (status) failed++
  }
  process.exit(failed ? 1 : 0)
}

main()

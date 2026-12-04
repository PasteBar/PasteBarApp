// Starts the interface on its own and runs all checks: node run.js [port]
const { spawn, spawnSync } = require('node:child_process')
const path = require('node:path')

const port = process.argv[2] || '4466'
const root = path.resolve(__dirname, '../..')
const ui = path.join(root, 'packages/pastebar-app-ui')

const env = {
  ...process.env,
  VITE_DISABLE_SAVE_TRANSLATIONS: '1',
  CAPABILITIES: path.join(root, 'src-tauri/capabilities'),
}

async function main() {
  const vite = spawn(
    process.execPath,
    [path.join(root, 'node_modules/vite/bin/vite.js'), '--port', port, '--strictPort'],
    { cwd: ui, env, stdio: 'ignore' }
  )
  process.on('exit', () => vite.kill())

  const url = `http://localhost:${port}`
  for (let i = 0; i < 60; i++) {
    if (await fetch(`${url}/index.html`).then(r => r.ok, () => false)) break
    await new Promise(resolve => setTimeout(resolve, 1000))
  }

  let failed = 0
  for (const name of ['quickpaste-run', 'links-run', 'clips-run', 'drag-run', 'delete-run', 'dates-run', 'limit-run', 'compact-run', 'settings-file-run', 'find-run', 'languages-run', 'split-run', 'tauri2-run']) {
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

#!/usr/bin/env node
// Turns the minified stack of an error report ("Application Error Report from PasteBar app") into source files and lines.
//
//   node scripts/decode-error-stack.cjs <report.txt | -> [<maps folder>] [--rebuild]
//
// Check out the commit of the report first: reports from 0.8.0 on say "commit <hash>" (with "+" when the build had
// changed files), older ones only the version, whose tag is the commit. Without a maps folder, the script builds the
// interface of this checkout with hidden source maps into the system's temp folder, and keeps it for the next time:
// --rebuild builds it again, after a change of the build settings (VITE_ variables, .env).
//
// A build writes its date into the code, so the hash in the file names is different in every build. Files are matched
// by their name without the hash. The date always has the same length, so lines and columns stay the same.

const { execFileSync } = require('child_process')
const fs = require('fs')
const os = require('os')
const path = require('path')

const root = path.join(__dirname, '..')
const ui = path.join(root, 'packages', 'pastebar-app-ui')
const rebuild = process.argv.includes('--rebuild')
const [input, mapsArgument] = process.argv.slice(2).filter(a => a !== '--rebuild')
if (!input) {
  console.error('Usage: node scripts/decode-error-stack.cjs <report.txt | -> [<maps folder>] [--rebuild]')
  process.exit(2)
}
let SourceMapConsumer
try {
  ;({ SourceMapConsumer } = require('source-map-js'))
} catch {
  console.error('source-map-js is missing: run npm install in the main folder.')
  process.exit(2)
}

const report = fs.readFileSync(input === '-' ? 0 : input, 'utf8')
const git = (...args) => execFileSync('git', args, { cwd: root }).toString().trim()
const head = git('rev-parse', '--short=12', 'HEAD')
const isChanged = git('status', '--porcelain', '--untracked-files=no') !== ''

const reported = report.match(/commit ([0-9a-f]{7,40})(\+?)/)
if (!reported) {
  console.log('The report names no commit (older than 0.8.0): check that this checkout is the tag of its version.')
} else if (!head.startsWith(reported[1].slice(0, 12)) && !reported[1].startsWith(head)) {
  console.log(`The report is from commit ${reported[1]}, this checkout is ${head}. Lines can be wrong.`)
}
if (reported?.[2] || isChanged) console.log('The build of the report or this checkout has changed files. Lines can be wrong.')

const maps = mapsArgument
  ? path.resolve(mapsArgument)
  : path.join(os.tmpdir(), `pastebar-maps-${head}${isChanged ? '-changed' : ''}`)
const assets = path.join(maps, 'assets')
if (!mapsArgument && (rebuild || isChanged || !fs.existsSync(assets))) {
  console.log(`Building the interface with source maps into ${maps} ...`)
  try {
    execFileSync(
      process.execPath,
      [path.join(root, 'node_modules/vite/bin/vite.js'), 'build', '--sourcemap', 'hidden', '--outDir', maps, '--emptyOutDir'],
      { cwd: ui, stdio: 'pipe', maxBuffer: 64 * 1024 * 1024 }
    )
  } catch (e) {
    console.error(`The build failed:\n${e.stderr ?? e.message}`)
    process.exit(2)
  }
}
if (!fs.existsSync(assets)) {
  console.error(`No assets folder in ${maps}`)
  process.exit(2)
}

const files = fs.readdirSync(assets).filter(name => name.endsWith('.js.map'))
const consumers = new Map()
const consumer = file => {
  if (!consumers.has(file)) {
    consumers.set(file, new SourceMapConsumer(JSON.parse(fs.readFileSync(path.join(assets, file), 'utf8'))))
  }
  return consumers.get(file)
}
const shortSource = source => source.replace(/^.*?(packages\/pastebar-app-ui\/|node_modules\/)/, '$1')

// "at name (https://tauri.localhost/assets/bundle.esm-D2T13jfs.js:67:1558)", also without the name or the address
const FRAME = /^(\s*)(?:at\s+)?(?:(.+?)\s+\()?\S*?assets\/([^\s/()]+)-([A-Za-z0-9_-]{8})\.js:(\d+):(\d+)\)?\s*$/
let decoded = 0
let firstCode
let isFirstFrame = true
for (const line of report.split(/\r?\n/)) {
  const frame = line.match(FRAME)
  if (!frame) {
    console.log(line)
    continue
  }
  const isThrowSite = isFirstFrame
  isFirstFrame = false
  const [, indent, , chunk, hash, lineText, columnText] = frame
  const escaped = chunk.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
  // The exact file when the maps are of the build of the report, else the same name with another hash
  const exact = files.filter(file => file === `${chunk}-${hash}.js.map`)
  const candidates = exact.length
    ? exact
    : files.filter(file => new RegExp(`^${escaped}-[A-Za-z0-9_-]{8}\\.js\\.map$`).test(file))
  if (candidates.length !== 1) {
    console.log(`${line}   [${candidates.length ? `${candidates.length} files named ${chunk}` : 'no map'}]`)
    continue
  }
  const map = consumer(candidates[0])
  const place = map.originalPositionFor({ line: Number(lineText), column: Number(columnText) - 1 })
  if (!place.source) {
    console.log(`${line}   [not in the map]`)
    continue
  }
  decoded++
  const where = `${shortSource(place.source)}:${place.line}:${place.column + 1}`
  console.log(`${indent}at ${where}`)
  const code = map.sourceContentFor(place.source, true)?.split(/\r?\n/)[place.line - 1]
  if (code) console.log(`${indent}     ${code.trim().slice(0, 140)}`)
  if (isThrowSite) firstCode = code ?? ''
}
console.log(`\n${decoded} lines of the stack decoded, with the maps in ${maps}`)

// The maps come from a new build. Other settings (VITE_ variables, .env) can make other code with the same file names,
// and then the lines are wrong. Only a hint: the line where it was thrown should contain what the error names.
const named = report.match(/reading '([^']+)'|(\w+) is not a function|(\w+) is not defined/)
const name = named && (named[1] ?? named[2] ?? named[3])
if (name && firstCode === undefined) {
  console.log('The line where it was thrown could not be decoded.')
} else if (name) {
  console.log(
    firstCode.includes(name)
      ? `Hint: the line where it was thrown contains "${name}", as the error says. This does not prove that the maps fit.`
      : `WARNING: the line where it was thrown does not contain "${name}", which the error names. The build of the report was probably made with other code or settings (try --rebuild), and the lines are not reliable.`
  )
}

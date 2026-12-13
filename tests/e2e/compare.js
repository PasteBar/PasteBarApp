const fs = require('node:fs')
const path = require('node:path')

const [first, second] = process.argv.slice(2)
if (!first || !second) {
  console.error('node compare.js results-v1.json results-v2.json')
  process.exit(2)
}
const read = file => JSON.parse(fs.readFileSync(file, 'utf8'))

const text = value => JSON.stringify(value) ?? 'missing'

// "to" limits an accepted difference to one kind of new value. "replace" ([pattern, with]) accepts only that change:
// the old value with it replaced is the new value, so any other change in the same text is still a difference.
const accepted = read(path.join(__dirname, 'accepted.json')).map(({ path, to, replace, reason }) => ({
  matches: (where, old, value) =>
    new RegExp(path).test(where) &&
    (to === undefined || new RegExp(to).test(text(value))) &&
    (replace === undefined || text(old).replace(new RegExp(replace[0], 'g'), replace[1]) === text(value)),
  reason,
}))

const differences = []
function walk(a, b, where) {
  if (text(a) === text(b)) return
  const isObject = value => value && typeof value === 'object'
  if (isObject(a) && isObject(b) && Array.isArray(a) === Array.isArray(b)) {
    for (const key of new Set([...Object.keys(a), ...Object.keys(b)])) {
      walk(a[key], b[key], where ? `${where}/${key}` : key)
    }
    return
  }
  differences.push({ where, a, b })
}
walk(read(first), read(second), '')

const short = value => (value.length > 400 ? `${value.slice(0, 400)}…` : value)

/** Long texts only from where they are different */
function show(a, b) {
  if (typeof a !== 'string' || typeof b !== 'string') return [a, b].map(value => short(text(value)))
  let i = 0
  while (i < a.length && a[i] === b[i]) i++
  const from = Math.max(0, i - 40)
  return [a, b].map(value => (from ? '…' : '') + JSON.stringify(value.slice(from, i + 160)))
}

let unexpected = 0
const known = new Map()
for (const { where, a, b } of differences) {
  const reason = accepted.find(({ matches }) => matches(where, a, b))?.reason
  if (reason) {
    known.set(reason, (known.get(reason) || 0) + 1)
    continue
  }
  unexpected++
  const [left, right] = show(a, b)
  console.log(`${where}\n  1: ${left}\n  2: ${right}`)
}
for (const [reason, count] of known) console.log(`accepted (${count}): ${reason}`)
console.log(unexpected ? `${unexpected} unexpected differences` : 'No unexpected differences')
process.exit(unexpected ? 1 : 0)

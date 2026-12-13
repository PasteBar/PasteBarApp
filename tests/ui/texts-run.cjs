// Every text that the app uses is there in all languages, and can be read. Needs no browser.
const fs = require('fs')
const path = require('path')
const yaml = require('js-yaml')
const SRC = path.join(__dirname, '../../packages/pastebar-app-ui/src')
const LANG = path.join(SRC, 'locales/lang')
let pass = 0, all = 0
const check = (name, found) => { all++; if (!found.length) pass++; console.log(`${found.length ? 'FAIL' : 'PASS'}  ${name}${found.length ? `: ${found.length}` : ''}`); found.slice(0, 40).forEach(f => console.log('        ' + f)) }

const files = (dir, type) => fs.readdirSync(dir, { withFileTypes: true }).flatMap(e => e.isDirectory() ? files(path.join(dir, e.name), type) : type.test(e.name) ? [path.join(dir, e.name)] : [])
const flat = (o, p = '') => Object.entries(o ?? {}).flatMap(([k, v]) => v && typeof v === 'object' ? flat(v, p + k + ':::') : [[p + k, v]])
// The ones that can be chosen
const languages = [...fs.readFileSync(path.join(SRC, 'locales/languges.ts'), 'utf8').matchAll(/code: '(\w+)'/g)].map(m => m[1])
const broken = []
const texts = {}
for (const l of languages) {
  texts[l] = {}
  if (!fs.existsSync(path.join(LANG, l))) { broken.push(`${l}: not there`); continue }
  for (const f of files(path.join(LANG, l), /\.yaml$/)) {
    try { texts[l][path.basename(f, '.yaml')] = new Map(flat(yaml.load(fs.readFileSync(f, 'utf8')))) } catch (e) { broken.push(`${l}/${path.basename(f)}: ${String(e).split('\n')[0]}`) }
  }
  for (const [ns, t] of Object.entries(texts[l])) for (const k of t.keys()) if (k.includes('[object')) broken.push(`${l}/${ns}: ${k}`)
}
check('the files of all languages can be read', broken)

// What the pages ask for: t('text', { ns }) and <Trans i18nKey="text" ns="...">
const used = new Map()
const code = files(SRC, /\.tsx?$/).filter(f => !f.includes('locales')).map(f => fs.readFileSync(f, 'utf8'))
for (const c of code) {
  for (const m of c.matchAll(/\bt\(\s*(?:\/\/.*\n\s*)?(['"`])((?:\\.|(?!\1)[\s\S])*)\1\s*,?\s*(?:\/\/.*\n\s*)?(?:\{[^}]*?\bns:\s*['"](\w+)['"])?/g)) if (!m[2].includes('${')) used.set(`${m[3] ?? 'common'}|${m[2].replace(/\\(.)/g, '$1')}`, true)
  for (const m of c.matchAll(/<Trans\b[^>]*?i18nKey="([^"]+)"/g)) { const ns = c.slice(m.index, m.index + m[0].length + 600).match(/\bns="(\w+)"/)?.[1]; if (ns) used.set(`${ns}|${m[1]}`, true) }
}
// Texts that are not written out where they are used: the operation in the question of the database
used.set('settings|copy', true)
// One text for all numbers, or one for each form of the language. Not "many" of es, fr and it, which is for millions
const forms = l => new Intl.PluralRules(l.slice(0, 2)).resolvedOptions().pluralCategories.filter(f => f !== 'other' || !['ru', 'uk'].includes(l)).filter(f => f !== 'many' || ['ru', 'uk'].includes(l))
const has = (l, ns, k) => { const is = end => String(texts[l][ns]?.get(k + end) ?? '') !== ''; return is('') || forms(l).every(f => is(`_${f}`)) }
const keys = [...used.keys()].map(u => { const i = u.indexOf('|'); return [u.slice(0, i), u.slice(i + 1)] })
for (const l of languages) check(`${l}: all ${keys.length} texts are there`, keys.filter(([ns, k]) => !has(l, ns, k)).map(([ns, k]) => `${ns}: ${k}`))

// A part that a text is built with, such as {{count}}, must not be lost or renamed
const isExample = k => k.startsWith('Use double curly brackets for {{field name}}')
const parts = t => [...new Set(String(t).match(/\{\{\s*\w+/g) ?? [])].map(p => p.replace(/\s/g, '')).sort().join()
for (const l of languages.filter(l => l !== 'en')) check(`${l}: the parts of the texts are the same`, Object.entries(texts.en).flatMap(([ns, t]) => [...t].filter(([k, v]) => { const own = texts[l][ns]?.get(k); return own && !isExample(k) && !/_(zero|one|two)$/.test(k) && parts(own) !== parts(v) }).map(([k]) => `${ns}: ${k}`)))

// The tours ask for a whole list of steps at once
const tour = l => [...texts[l].tours].filter(([k, v]) => /^(WHATS_NEW|SETTINGS_TOUR)/.test(k) && v).map(([k, v]) => /(title|description|text|heading|hotkey|new|play)$/.test(k) ? k : `${k}=${v}`)
for (const l of languages.filter(l => l !== 'en')) check(`${l}: the tours have the same steps`, [...tour('en').filter(k => !tour(l).includes(k)), ...tour(l).filter(k => !tour('en').includes(k))])

// The made-up clips of the demos in the What's New tour, in locales/demo: for each language, with the places that the
// demos move through, as in English. Without it, or not complete, the demo is in English.
const DEMO = path.join(SRC, 'locales/demo')
const demoShape = d => { const q = d?.quickClipPaste; return JSON.stringify([typeof q?.collection, (q?.tabs ?? []).map(t => [typeof t?.name, (t?.boards ?? []).map(b => [typeof b?.name, (b?.clips ?? []).map(c => [typeof c?.name, typeof c?.text])])]), (d?.quickPaste?.history ?? []).map(h => typeof h)]) }
const demoOf = l => { try { return yaml.load(fs.readFileSync(path.join(DEMO, `${l}.yaml`), 'utf8')) } catch { return null } }
check('the demos of the tour have the same clips in all languages', languages.filter(l => demoShape(demoOf(l)) !== demoShape(demoOf('en')) || !demoOf(l)))

console.log(`${pass} of ${all} passed`)
process.exit(pass === all ? 0 : 1)

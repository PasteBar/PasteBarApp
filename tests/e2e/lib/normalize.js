/**
 * Replaces what is different in every run: IDs that the program makes, dates and folders.
 * The same ID becomes the same name everywhere, so that links between items stay visible.
 */
function createNormalizer({ work, systemDirs = [], knownIds = [] }) {
  const ids = new Map()
  const known = new Set(knownIds)
  const name = id => {
    if (known.has(id)) return id
    if (!ids.has(id)) ids.set(id, `<id ${ids.size + 1}>`)
    return ids.get(id)
  }

  const spellings = (folder, name) =>
    [folder, folder.replaceAll('\\', '/'), folder.replaceAll('\\', '\\\\')].map(f => [f, name])
  const folders = [work, ...systemDirs].flatMap((folder, i) =>
    spellings(folder, i ? '<system data>' : '<data>')
  )
  const text = value => {
    for (const [folder, name] of folders) value = value.replaceAll(folder, name)
    if (/^\d{13}$/.test(value) && Math.abs(value - Date.now()) < 864e5) return '<now>'
    return value
      // Folder and name of a new image
      .replace(/[\w-]{3}([\\/]+)[\w-]{21}(\.\w+)$/, '<id>$1<id>$2')
      .replace(/\b\d{4}-\d\d-\d\d-\d\d-\d\d\b/g, '<backup time>')
      .replace(/\b(\d+|an?|a few) (second|minute|hour|day|week|month|year)s? ago\b/g, '<time ago>')
  }

  /** The order of the keys is random in some answers, also in those that are JSON as text */
  const parse = value => {
    if (!/^\s*[[{]/.test(value)) return undefined
    try {
      return JSON.parse(value)
    } catch {
      return undefined
    }
  }

  const isNew = date => Math.abs(Date.parse(`${date}Z`) - Date.now()) < 864e5

  function walk(value, key = '') {
    if (Array.isArray(value)) return value.map(v => walk(v, key))
    if (value && typeof value === 'object') {
      return Object.fromEntries(Object.keys(value).sort().map(k => [k, walk(value[k], k)]))
    }
    if (typeof value === 'number' && /(_at|At)$/.test(key) && value > Date.now() - 864e5) {
      return '<now>'
    }
    if (typeof value !== 'string') return value
    const json = parse(value)
    if (json) return { json: walk(json) }
    if (/(_date|Date)$/.test(key) && isNew(value)) return '<now>'
    if (['setting', 'name', 'command'].includes(key)) return text(value)
    if (/(_id|Id)$/.test(key) || /^(?=.*[A-Z\d])[\w-]{21}$/.test(value)) return value && name(value)
    return text(value)
  }
  return walk
}

module.exports = { createNormalizer }

// The title of the announcement in src/announcement. Saved as the answered one, so that it does not cover the window.
const fs = require('node:fs')
const path = require('node:path')

const file = path.join(__dirname, '../packages/pastebar-app-ui/src/announcement/en.md')
const text = fs.existsSync(file) ? fs.readFileSync(file, 'utf8') : ''

module.exports = /^title:(.*)$/m.exec(text)?.[1].trim() ?? ''

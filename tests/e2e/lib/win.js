const { spawn } = require('node:child_process')
const path = require('node:path')
const readline = require('node:readline')

/** Windows as the system sees them, through a small Python program */
class Win {
  /** @param {string} script win.py, or clip.py, which also uses the clipboard */
  constructor(script = 'win.py') {
    this.waiting = new Map()
    this.nextId = 1
    this.process = spawn(process.env.PYTHON || 'python', ['-I', path.join(__dirname, script)], {
      stdio: ['pipe', 'pipe', 'inherit'],
    })
    readline.createInterface({ input: this.process.stdout }).on('line', line => {
      const { id, result, error } = JSON.parse(line)
      const { resolve, reject } = this.waiting.get(id)
      this.waiting.delete(id)
      error ? reject(new Error(error)) : resolve(result)
    })
  }

  call(command, args = {}) {
    const id = this.nextId++
    return new Promise((resolve, reject) => {
      this.waiting.set(id, { resolve, reject })
      this.process.stdin.write(JSON.stringify({ id, command, args }) + '\n')
    })
  }

  stop() {
    this.process.stdin.end()
  }
}

module.exports = { Win }

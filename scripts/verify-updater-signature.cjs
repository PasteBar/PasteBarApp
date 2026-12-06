#!/usr/bin/env node
// Checks the updater signatures of release files against the public key in src-tauri/tauri.conf.json,
// the key that installed PasteBar apps trust. A file signed with another key would never install as an update.
//
//   node scripts/verify-updater-signature.cjs <file> [<file> ...]
//
// Each <file> needs <file>.sig next to it. Exits with 1 when a signature is missing or does not verify.

const crypto = require('crypto')
const fs = require('fs')
const path = require('path')

const config = JSON.parse(
  fs.readFileSync(path.join(__dirname, '..', 'src-tauri', 'tauri.conf.json'), 'utf8')
)
// Strict, as the updater: only the base64 alphabet with its padding
const base64 = (value, what) => {
  const bytes = Buffer.from(value ?? '', 'base64')
  if (!value || bytes.toString('base64') !== value) throw new Error(`${what} is not valid base64`)
  return bytes
}
// Invalid UTF-8 is an error for the updater too
const utf8 = bytes => new TextDecoder('utf-8', { fatal: true }).decode(bytes)
// As Rust's str::lines(): split at LF, and drop one CR before it, nothing else
const lines = text => text.replace(/\n$/, '').split('\n').map(line => line.replace(/\r$/, ''))

const keyLines = lines(utf8(base64(config.plugins.updater.pubkey, 'the public key in tauri.conf.json')))
const key = base64(keyLines[1], 'the public key')
if (key.length !== 42 || key.subarray(0, 2).toString() !== 'Ed') {
  console.error('The public key in src-tauri/tauri.conf.json is not a minisign Ed25519 key.')
  process.exit(2)
}
const keyId = key.subarray(2, 10)
const publicKey = crypto.createPublicKey({
  key: { kty: 'OKP', crv: 'Ed25519', x: key.subarray(10).toString('base64url') },
  format: 'jwk',
})

const check = file => {
  if (!fs.existsSync(file)) return 'the file is missing'
  if (!fs.existsSync(`${file}.sig`)) return 'no .sig file'
  const envelope = base64(fs.readFileSync(`${file}.sig`, 'utf8'), 'the .sig file')
  const [untrustedLine, sigLine, trustedLine, globalLine] = lines(utf8(envelope))
  if (!untrustedLine?.startsWith('untrusted comment: ')) return 'no untrusted comment'
  if (!trustedLine?.startsWith('trusted comment: ')) return 'no trusted comment'
  const sig = base64(sigLine, 'the signature')
  const global = base64(globalLine, 'the global signature')
  if (sig.length !== 74 || global.length !== 64) return 'the signature has the wrong length'
  // ED: over the BLAKE2b-512 digest of the file (what Tauri makes); Ed: over the file itself (older)
  const algorithm = sig.subarray(0, 2).toString()
  if (algorithm !== 'ED' && algorithm !== 'Ed') return `unknown signature algorithm ${algorithm}`
  if (!sig.subarray(2, 10).equals(keyId)) return 'signed with another key'
  const data = fs.readFileSync(file)
  const signed = algorithm === 'ED' ? crypto.createHash('blake2b512').update(data).digest() : data
  if (!crypto.verify(null, signed, publicKey, sig.subarray(10))) return 'the signature does not match the file'
  const trusted = Buffer.from(trustedLine.slice('trusted comment: '.length), 'utf8')
  if (!crypto.verify(null, Buffer.concat([sig.subarray(10), trusted]), publicKey, global))
    return 'the trusted comment does not verify'
  return null
}

const files = process.argv.slice(2)
if (!files.length) {
  console.error('Usage: node scripts/verify-updater-signature.cjs <file> [<file> ...]')
  process.exit(2)
}
let failed = false
for (const file of files) {
  let error
  try {
    error = check(file)
  } catch (e) {
    error = e.message
  }
  console.log(`${error ? 'FAILED' : 'ok    '} ${path.basename(file)}${error ? `: ${error}` : ''}`)
  failed ||= Boolean(error)
}
process.exit(failed ? 1 : 0)

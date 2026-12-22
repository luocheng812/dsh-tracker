// Concatenate src/*.js (sorted by filename) into client.js. Plain browser JS, no bundler.
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')
const srcDir = path.join(root, 'src')
const parts = fs
  .readdirSync(srcDir)
  .filter((f) => f.endsWith('.js'))
  .sort()
const out = parts.map((f) => fs.readFileSync(path.join(srcDir, f), 'utf8').replace(/[\r\n]+$/, '')).join('\n\n') + '\n\n'
const target = path.join(root, 'client.js')
if (process.argv.includes('--check')) {
  const current = fs.existsSync(target) ? fs.readFileSync(target, 'utf8') : ''
  if (current !== out) {
    console.error('client.js is out of date. Run: npm run build')
    process.exit(1)
  }
  console.log('client.js is up to date:', Buffer.byteLength(out, 'utf8'), 'bytes')
} else {
  fs.writeFileSync(target, out, 'utf8')
  console.log('built client.js from', parts.length, 'parts:', Buffer.byteLength(out, 'utf8'), 'bytes')
}

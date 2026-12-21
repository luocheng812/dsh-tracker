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
fs.writeFileSync(path.join(root, 'client.js'), out, 'utf8')
console.log('built client.js from', parts.length, 'parts:', Buffer.byteLength(out, 'utf8'), 'bytes')

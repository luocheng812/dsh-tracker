// Static checks: required files exist, JSON parses, version/size limits look sane.
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')
const required = ['package.json', 'cordis.patch.yml', 'index.js', 'client.js', 'icon.svg', 'locale/zh.json', 'locale/en.json', 'README.md']
let failed = false
for (const rel of required) {
  const full = path.join(root, rel)
  if (!fs.existsSync(full)) {
    console.error('missing:', rel)
    failed = true
  }
}
const pkg = JSON.parse(fs.readFileSync(path.join(root, 'package.json'), 'utf8'))
for (const exp of ['index.js', 'client.js', 'icon.svg'])
  if (!fs.existsSync(path.join(root, exp))) {
    console.error('export target missing:', exp)
    failed = true
  }
const icon = fs.statSync(path.join(root, 'icon.svg')).size
if (icon > 256 * 1024) {
  console.error('icon too large:', icon)
  failed = true
}
for (const loc of ['locale/zh.json', 'locale/en.json']) {
  const meta = JSON.parse(fs.readFileSync(path.join(root, loc), 'utf8'))
  if (!meta.meta?.title || !meta.meta?.description) {
    console.error('meta missing in', loc)
    failed = true
  }
}
if (failed) process.exit(1)
console.log('package ok:', pkg.name, pkg.version, '| icon bytes', icon)

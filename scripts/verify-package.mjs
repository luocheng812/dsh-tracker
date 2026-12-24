// Static checks: required files exist, JSON parses, locale detail docs and preview exist, exports point at real files.
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')
const required = [
  'package.json',
  'tsconfig.json',
  'index.js',
  'dist/host/index.js',
  'dist/client/index.js',
  'cordis.patch.yml',
  'icon.svg',
  'locale/zh.json',
  'locale/en.json',
  'README.md',
  'README.en.md',
  'docs/DETAIL.md',
  'docs/DETAIL.zh.md',
  'docs/preview.svg'
]
let failed = false
for (const rel of required) {
  const full = path.join(root, rel)
  if (!fs.existsSync(full)) {
    console.error('missing:', rel)
    failed = true
  }
}
const pkg = JSON.parse(fs.readFileSync(path.join(root, 'package.json'), 'utf8'))
const exportTargets = [pkg.exports?.['.'], pkg.exports?.['./client'], pkg.icon]
for (const exp of exportTargets)
  if (!exp || !fs.existsSync(path.join(root, String(exp).replace(/^\.\//, '')))) {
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
  // A declared detail document must exist, stay inside the package and be exactly one image line.
  if (meta.meta.detail) {
    const docPath = path.join(root, meta.meta.detail)
    if (!docPath.startsWith(root + path.sep) || !fs.existsSync(docPath)) {
      console.error('detail doc missing:', loc, meta.meta.detail)
      failed = true
      continue
    }
    const lines = fs
      .readFileSync(docPath, 'utf8')
      .split(/\r?\n/)
      .filter((l) => l.trim())
    const match = lines.length === 1 ? /^!\[[^\]]+\]\(([^)]+)\)$/.exec(lines[0]) : null
    if (!match) {
      console.error('detail doc must be exactly one image line:', meta.meta.detail)
      failed = true
    } else if (!fs.existsSync(path.join(path.dirname(docPath), match[1]))) {
      console.error('detail image missing:', meta.meta.detail, match[1])
      failed = true
    }
  }
}
const files = Array.isArray(pkg.files) ? pkg.files : []
for (const rel of ['dist', 'docs', 'README.en.md', 'index.js'])
  if (!files.includes(rel)) {
    console.error('package files omits', rel)
    failed = true
  }
if (failed) process.exit(1)
console.log('package ok:', pkg.name, pkg.version, '| icon bytes', icon)

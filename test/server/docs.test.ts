/** Documentation structure guard: keep one source of truth and prevent the recurring drift. */
import fs from 'node:fs'
import path from 'node:path'
import { test } from 'node:test'
import assert from 'node:assert/strict'

const root = path.resolve(import.meta.dirname, '..', '..')
const read = (rel: string) => fs.readFileSync(path.join(root, rel), 'utf8')
const pkg = JSON.parse(read('package.json'))
const version: string = pkg.version

const DOC_INDEX = [
  'README.md',
  'README.en.md',
  'README.zh.md',
  'CHANGELOG.md',
  'docs/DOCS_STANDARD.md',
  'docs/API.md',
  'docs/ARCHITECTURE.md',
  'docs/ITERATION.md',
  'docs/VERIFICATION.md'
]

test('every indexed document exists; README navigation is the single documentation index', () => {
  for (const rel of DOC_INDEX) assert.ok(fs.existsSync(path.join(root, rel)), rel + ' is missing')
  const readme = read('README.md')
  for (const rel of [
    'README.zh.md',
    'README.en.md',
    'docs/API.md',
    'docs/ARCHITECTURE.md',
    'docs/ITERATION.md',
    'docs/VERIFICATION.md',
    'docs/DOCS_STANDARD.md',
    'CHANGELOG.md'
  ])
    assert.ok(
      readme.includes('](' + (rel.startsWith('docs/') || rel.startsWith('README') || rel === 'CHANGELOG.md' ? './' + rel : rel) + ')'),
      'README nav must link ' + rel
    )
  assert.equal(read('docs/DETAIL.md').trim().split('\n').length, 1)
  assert.equal(read('docs/DETAIL.zh.md').trim().split('\n').length, 1)
})

test('CHANGELOG is strictly descending, has exactly one Unreleased and no non-version H2 sections', () => {
  const lines = read('CHANGELOG.md').split('\n')
  const versions = lines.filter((l) => /^## (?:\[Unreleased\]|\[\d+\.\d+\.\d+\] - \d{4}-\d{2}-\d{2})/.test(l))
  assert.equal(versions[0], '## [Unreleased]')
  assert.equal(versions.filter((v) => v === '## [Unreleased]').length, 1)
  const released = versions.slice(1).map((v) => /^## \[(\d+\.\d+\.\d+)\] - (\d{4}-\d{2}-\d{2})/.exec(v)![1])
  assert.deepEqual(
    released,
    [...released].sort((a, b) => {
      const pa = a.split('.').map(Number),
        pb = b.split('.').map(Number)
      return pb[0] - pa[0] || pb[1] - pa[1] || pb[2] - pa[2]
    }),
    'version sections must be descending'
  )
  assert.equal(new Set(released).size, released.length, 'no duplicate version sections')
  const h2 = lines.filter((l) => /^## /.test(l))
  assert.deepEqual(h2, versions, 'CHANGELOG H2 sections are only Unreleased + version sections')
})

test('published version references agree with package.json#version', () => {
  for (const rel of ['README.md', 'README.en.md', 'docs/ARCHITECTURE.md', 'docs/VERIFICATION.md'])
    assert.ok(read(rel).includes(version), rel + ' must mention current version ' + version)
  // Historical versions in CHANGELOG are records, not current-version claims.
  assert.ok(read('CHANGELOG.md').includes('## [' + version + '] - '))
})

test('current test count lives only in VERIFICATION.md (outside of dated changelog records)', () => {
  const expected = /\*\*(\d+) 个：(\d+) 通过，(\d+) 跳过，0 失败\*\*/.exec(read('docs/VERIFICATION.md'))
  assert.ok(expected, 'VERIFICATION.md must state the current test count')
  assert.equal(Number(expected![2]) + Number(expected![3]), Number(expected![1]), 'pass + skipped must equal the total test count')
  const count = expected![1]
  // CHANGELOG's Unreleased notes may record the count at the time of the change; only the published sections are history.
  for (const rel of ['README.md', 'README.en.md', 'docs/API.md', 'docs/ARCHITECTURE.md', 'docs/ITERATION.md']) {
    const text = read(rel)
    assert.ok(
      !new RegExp('\\b' + count + ' (?:个测试|tests|个用例)').test(text) || rel === 'docs/VERIFICATION.md',
      rel + ' must not restate the current test count'
    )
  }
})

test('release process lives only in ITERATION.md; verification status has one owner', () => {
  assert.ok(read('docs/ITERATION.md').includes('## 发版与回滚'))
  assert.ok(!read('CHANGELOG.md').includes('## Release process'))
  assert.ok(read('docs/VERIFICATION.md').includes('唯一来源'))
  assert.ok(!/355 个测试|352 pass/.test(read('README.en.md')))
})

test('CHANGELOG uses only the six allowed H3 categories in non-decreasing order', () => {
  const allowed = ['Added', 'Changed', 'Deprecated', 'Removed', 'Fixed', 'Security']
  const lines = read('CHANGELOG.md').split('\n')
  let ranks: number[] = []
  const checkSection = () => {
    for (let i = 1; i < ranks.length; i++) assert.ok(ranks[i] > ranks[i - 1], 'H3 categories must be in fixed order within each version')
    ranks = []
  }
  for (const line of lines) {
    if (/^## /.test(line)) checkSection()
    else if (/^### /.test(line)) {
      const rank = allowed.indexOf(line.slice(4))
      assert.ok(rank >= 0, 'unexpected CHANGELOG H3: ' + line)
      ranks.push(rank)
    }
  }
  checkSection()
})

test('README.md and README.en.md have matching H2/H3 section counts and structure', () => {
  const sections = (rel: string) =>
    read(rel)
      .split('\n')
      .filter((l) => /^#{2,3} /.test(l))
      .map((l) => (/^### /.test(l) ? 3 : 2))
  const zh = sections('README.md')
  const en = sections('README.en.md')
  assert.deepEqual(en, zh, 'English README section levels must match the Chinese README one by one')
  assert.equal(zh.filter((n) => n === 2).length, en.filter((n) => n === 2).length)
  assert.equal(zh.filter((n) => n === 3).length, en.filter((n) => n === 3).length)
})

test('README navigation links the documentation standard', () => {
  assert.ok(read('README.md').includes('](./docs/DOCS_STANDARD.md)'))
})

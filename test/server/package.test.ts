/** #5: plugin detail metadata — usage lives in meta.description; DETAIL.md stays exactly one image line. */
import fs from 'node:fs'
import path from 'node:path'
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'

const root = path.resolve(import.meta.dirname, '..', '..')
const readMeta = (loc: string) => JSON.parse(fs.readFileSync(path.join(root, 'locale', loc + '.json'), 'utf8')).meta

test('locale meta.description carries usage, configuration, capabilities, platform list and limits', () => {
  const zh = readMeta('zh')
  const en = readMeta('en')
  for (const [lang, meta, words] of [
    ['zh', zh, ['设置', 'writeEnabled', 'agentWrites', 'ticketsEnabled', 'flow_start', '本地', 'GitHub', 'Gitee', '工蜂']],
    ['en', en, ['Settings', 'writeEnabled', 'agentWrites', 'ticketsEnabled', 'flow_start', 'local', 'GitHub', 'Gitee', 'Gongfeng']]
  ] as [string, any, string[]][]) {
    assert.ok(meta.description.length > 500, lang + ' description should explain usage, not just a one-liner')
    for (const word of words) assert.ok(meta.description.includes(word), lang + ' description should mention ' + word)
    assert.ok(meta.description.length < 4000, lang + ' description stays bounded')
  }
})

test('DETAIL documents remain exactly one image line and verify-package accepts the package', () => {
  for (const loc of ['zh', 'en']) {
    const meta = readMeta(loc)
    const lines = fs
      .readFileSync(path.join(root, meta.detail), 'utf8')
      .split(/\r?\n/)
      .filter((l) => l.trim())
    assert.equal(lines.length, 1, meta.detail + ' must stay a single image line')
    assert.match(lines[0], /^!\[[^\]]+\]\([^)]+\)$/)
    assert.ok(fs.existsSync(path.join(root, path.dirname(meta.detail), /\(([^)]+)\)$/.exec(lines[0])![1])))
  }
  const out = execFileSync(process.execPath, ['scripts/verify-package.mjs'], { cwd: root, encoding: 'utf8' })
  assert.match(out, /package ok: dsh-tracker/)
})

test('Host runtime declares a native Schemastery Config and the client declares official dependencies', async () => {
  const pkg = JSON.parse(fs.readFileSync(path.join(root, 'package.json'), 'utf8'))
  const { Config } = await import('../../src/host/config.ts')
  assert.equal(Config.type, 'object')
  const validate = (value: unknown): any => Config['~standard'].validate(value)
  assert.equal(validate({ writeEnabled: true }).value.writeEnabled, true)
  assert.ok(validate({ writeEnabled: 'yes' }).issues, 'wrong type is rejected by the schema')
  assert.deepEqual(validate({}).value, { writeEnabled: false, agentWrites: false, dryRun: false })
  assert.equal(pkg.peerDependencies['@deepseek-ai/schemastery'], '>=3.20.0 <4')
  assert.ok(pkg.dsh.client.inject.includes('@deepseek-ai/dsh-client-locale'))
  assert.ok(pkg.files.includes('README.zh.md'))
  assert.ok(fs.existsSync(path.join(root, 'README.zh.md')))
  const css = fs.readFileSync(path.join(root, 'src/client/styles.ts'), 'utf8')
  assert.equal((css.match(/#[0-9a-fA-F]{3,8}/g) || []).length, 0, 'stylesheet uses only --dsw-alias-* tokens')
})

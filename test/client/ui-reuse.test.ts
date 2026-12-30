/** UI reuse guard: local atoms must stay copied-and-attributed, never a forbidden runtime import. */
import fs from 'node:fs'
import path from 'node:path'
import { test } from 'node:test'
import assert from 'node:assert/strict'

const root = path.resolve(import.meta.dirname, '..', '..')
const read = (rel: string) => fs.readFileSync(path.join(root, rel), 'utf8')

test('client bundle never imports a Harness Client package at runtime', () => {
  const pkg = JSON.parse(read('package.json'))
  assert.deepEqual(pkg.dependencies ?? {}, {}, 'no bundled third-party runtime dependency')
  assert.deepEqual(pkg.dsh.client.external ?? [], [], 'no non-baseline module requests')
  const sources = ['src/client/App.ts', 'src/client/settings.ts', 'src/client/components/common.ts', 'src/client/i18n.ts']
  for (const rel of sources) {
    const source = read(rel)
      .replace(/^\s*\/\*[\s\S]*?\*\//, '')
      .replace(/^\s*\/\/.*$/gm, '')
    assert.ok(!/require\(['"]@deepseek-ai\/dsh-client/.test(source), rel + ' must not require a Harness Client package')
    assert.ok(!/from ['"]@deepseek-ai\/dsh-client/.test(source), rel + ' must not import a Harness Client package')
  }
})

test('copied atoms carry source attribution and only theme tokens', () => {
  const common = read('src/client/components/common.ts')
  assert.match(common, /Source attribution: @deepseek-ai\/dsh-client-ui-primitives@0\.3\.0-rc\.4 \(MIT\)/)
  assert.match(common, /use-clipboard-copy/)
  const css = read('src/client/styles.ts')
  assert.equal((css.match(/#[0-9a-fA-F]{3,8}/g) || []).length, 0, 'stylesheet uses only --dsw-alias-* tokens')
  assert.ok(css.includes('.dtr-set-switch[aria-checked='))
})

test('settings toggles follow the official Switch accessibility contract', () => {
  const settings = read('src/client/settings.ts')
  assert.match(settings, /role: 'switch'/)
  assert.match(settings, /'aria-checked': !!checked/)
  assert.match(settings, /'aria-label': label/)
  // Platform enable/disable still uses a native checkbox (a settings `<input>`); only the
  // toggleRow switches were migrated to the official Switch contract.
  assert.equal((settings.match(/dtr-set-check/g) || []).length, 1)
})

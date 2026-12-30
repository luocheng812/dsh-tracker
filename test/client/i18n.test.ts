/** Dictionary guard: zh/en must stay key-identical (official locale service requires baseline pair). */
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { ZH } from '../../src/client/i18n.zh.ts'
import { EN } from '../../src/client/i18n.en.ts'

test('zh and en dictionaries have identical keys', () => {
  const zk = Object.keys(ZH).sort()
  const ek = Object.keys(EN).sort()
  assert.deepEqual(ek, zk)
  assert.ok(zk.length > 400)
})

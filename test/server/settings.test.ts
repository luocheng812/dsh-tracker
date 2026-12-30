/** Settings backend: GET/POST /settings, token handling (never reads values back), validation. */
import os from 'node:os'
import path from 'node:path'
process.env.TRACKER_STATE_DIR = path.join(os.tmpdir(), 'dsh-tracker-settings-test-' + process.pid)
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { createRoutes } from '../../src/host/routes/index.ts'
import { PLATFORM_IDS, PLATFORM_META } from '../../src/shared/platforms-meta.ts'

const BASE = 'http://x/api/dsh-tracker/settings'

function setup({ config = {}, credentials = undefined, editor = undefined, entry = { id: 'dsh-tracker' } }: any = {}) {
  const routes = createRoutes({
    ctx: {
      get(name: string) {
        if (name === 'credentials') return credentials ?? null
        if (name === 'configEditor') return editor ?? null
        return null
      },
      fiber: { entry }
    },
    config,
    loadAccounts: async () => []
  }).routes
  const route = routes.find((r) => r.path.endsWith('/settings'))!
  return route
}

test('GET settings reports config values, token presence and writability without token values', async () => {
  const seen: string[] = []
  const credentials = {
    async describe(ref: string) {
      seen.push(ref)
      return ref === 'TRACKER_GITHUB_TOKEN'
        ? { configured: true, source: 'file', writable: true, masked: 'ghp_…abcd' }
        : { configured: false, writable: true }
    },
    async set() {},
    async unset() {}
  }
  const editor = {
    edit() {
      throw new Error('must not edit on GET')
    }
  }
  const route = setup({
    config: {
      writeEnabled: true,
      dryRun: false,
      allowRepos: ['alice/demo'],
      allowHosts: ['api.enterprise.example'],
      localRoots: ['D:/Projects'],
      github: { tokenRef: 'TRACKER_GITHUB_TOKEN' }
    },
    credentials,
    editor
  })
  const res = await route.fetch(new Request(BASE))
  assert.equal(res.status, 200)
  const { value } = await res.json()
  assert.equal(value.values.writeEnabled, true)
  assert.deepEqual(value.values.allowRepos, ['alice/demo'])
  assert.deepEqual(value.values.allowHosts, ['api.enterprise.example'])
  assert.deepEqual(value.values.localRoots, ['D:/Projects'])
  assert.equal(value.values.github.tokenRef, 'TRACKER_GITHUB_TOKEN')
  assert.equal(value.values.gitee.tokenRef, 'TRACKER_GITEE_TOKEN')
  assert.equal(value.values.gongfeng.tokenRef, 'TRACKER_GONGFENG_TOKEN')
  assert.equal(value.tokens.github.configured, true)
  assert.equal(value.tokens.github.source, 'file')
  assert.equal(value.tokens.github.masked, 'ghp_…abcd')
  assert.equal(value.tokens.gitee.configured, false)
  assert.equal(value.tokens.gongfeng.configured, false)
  assert.deepEqual(value.writable, { config: true, tokens: true })
  assert.deepEqual(seen.sort(), ['TRACKER_GITEE_TOKEN', 'TRACKER_GITHUB_TOKEN', 'TRACKER_GONGFENG_TOKEN'])
  assert.equal(JSON.stringify(value).includes('tokenValue'), false)
  assert.equal('github.token' in value.values, false)
  // Third platform is exposed to the settings UI with its defaults.
  assert.deepEqual(Object.keys(value.tokens).sort(), ['gitee', 'github', 'gongfeng'])
  assert.deepEqual(
    value.platforms,
    PLATFORM_IDS.map((id) => ({ id, label: PLATFORM_META[id].label, defaultApiBase: PLATFORM_META[id].defaultApiBase }))
  )
  assert.equal(value.defaults.apiBase.gongfeng, 'https://git.woa.com/api/v3')
  assert.equal(value.defaults.tokenRefs.gongfeng, 'TRACKER_GONGFENG_TOKEN')
  assert.equal(value.defaults.envNames.gongfeng, 'GONGFENG_TOKEN')
  assert.ok(value.platforms.some((p: any) => p.id === 'gongfeng' && p.label && p.defaultApiBase === 'https://git.woa.com/api/v3'))
})

test('GET settings degrades cleanly when no credentials/config editor exist', async () => {
  const route = setup({ config: {} })
  const res = await route.fetch(new Request(BASE))
  assert.equal(res.status, 200)
  const { value } = await res.json()
  assert.deepEqual(value.writable, { config: false, tokens: false })
  assert.equal(value.tokens.github.configured, false)
  assert.equal(value.values.writeEnabled, false)
  assert.equal(value.values.dryRun, false)
})

test('POST settings validates config and saves policy through configEditor.edit', async () => {
  const edits: any[] = []
  const editor = {
    async edit(entry: any, change: any) {
      edits.push({ entry, next: change({ writeEnabled: false, allowRepos: [], preserved: 'yes' }, {}) })
    }
  }
  const route = setup({ config: { writeEnabled: false }, editor })
  // Use a root that is absolute on the platform running this test (CI runs Linux and Windows).
  const localRoot = process.platform === 'win32' ? 'C:/tmp/one' : '/tmp/one'
  const res = await route.fetch(
    new Request(BASE, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({
        writeEnabled: true,
        dryRun: true,
        allowRepos: ['alice/demo', 'alice/demo', ' '],
        allowHosts: ['API.Example.com'],
        localRoots: [localRoot, localRoot],
        gitee: { enabled: false, apiBase: 'https://gitee.example/api/v5' }
      })
    })
  )
  assert.equal(res.status, 200)
  const { value } = await res.json()
  assert.equal(value.saved, true)
  assert.equal(edits.length, 1)
  assert.equal(edits[0].next.writeEnabled, true)
  assert.equal(edits[0].next.dryRun, true)
  assert.deepEqual(edits[0].next.allowRepos, ['alice/demo'])
  assert.deepEqual(edits[0].next.allowHosts, ['api.example.com'])
  assert.deepEqual(edits[0].next.localRoots, [path.resolve(localRoot)])
  assert.equal(edits[0].next.preserved, 'yes')
  assert.equal(edits[0].next.gitee.enabled, false)
  assert.equal(edits[0].next.gitee.apiBase, 'https://gitee.example/api/v5')
  assert.ok(value.changed.includes('writeEnabled'))
})

test('POST settings accepts gongfeng platform config and token', async () => {
  const edits: any[] = []
  const setCalls: any[] = []
  const credentials = {
    async set(ref: string, v: string) {
      setCalls.push([ref, v])
    },
    async unset() {},
    async describe() {
      return { configured: false, writable: true }
    }
  }
  const editor = {
    async edit(_entry: any, change: any) {
      edits.push(change({}, {}))
    }
  }
  const route = setup({ config: {}, credentials, editor })
  const res = await route.fetch(
    new Request(BASE, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ gongfeng: { enabled: true, apiBase: 'https://git.woa.com/api/v3/' }, tokens: { gongfeng: 'gf_secret_value' } })
    })
  )
  assert.equal(res.status, 200)
  const body = await res.text()
  assert.equal(body.includes('gf_secret_value'), false)
  assert.deepEqual(setCalls, [['TRACKER_GONGFENG_TOKEN', 'gf_secret_value']])
  assert.equal(edits[0].gongfeng.enabled, true)
  assert.equal(edits[0].gongfeng.apiBase, 'https://git.woa.com/api/v3')
  const { value } = JSON.parse(body)
  assert.ok(value.changed.includes('tokens.gongfeng'))
  assert.ok(value.changed.includes('gongfeng'))
})

test('POST settings stores tokens via credentials.set and never echoes them back', async () => {
  const setCalls: any[] = []
  const credentials = {
    async set(ref: string, value: string) {
      setCalls.push([ref, value])
    },
    async unset() {},
    async describe() {
      return { configured: true, source: 'file', writable: true, masked: '***' }
    }
  }
  const route = setup({ config: {}, credentials })
  const secret = 'ghp_test_secret_1234567890'
  const res = await route.fetch(
    new Request(BASE, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ tokens: { github: secret } })
    })
  )
  assert.equal(res.status, 200)
  const body = await res.text()
  assert.equal(body.includes(secret), false)
  assert.deepEqual(setCalls, [['TRACKER_GITHUB_TOKEN', secret]])
  const { value } = JSON.parse(body)
  assert.deepEqual(value.changed, ['tokens.github'])
})

test('POST settings can clear a token via credentials.unset', async () => {
  const unsets: string[] = []
  const credentials = {
    async set() {},
    async unset(ref: string) {
      unsets.push(ref)
    },
    async describe() {
      return { configured: false, writable: true }
    }
  }
  const route = setup({ config: {}, credentials })
  const res = await route.fetch(
    new Request(BASE, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ clearTokens: ['gitee'] }) })
  )
  assert.equal(res.status, 200)
  assert.deepEqual(unsets, ['TRACKER_GITEE_TOKEN'])
})

test('POST settings rejects invalid payloads with 400 and does not call the editor', async () => {
  let edits = 0
  const editor = {
    async edit() {
      edits++
    }
  }
  const route = setup({ config: {}, editor })
  const bad = async (body: any, msg?: RegExp) => {
    const res = await route.fetch(
      new Request(BASE, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) })
    )
    assert.equal(res.status, 400, JSON.stringify(body))
    const j = await res.json()
    assert.equal(j.error.code, 'invalid')
    if (msg) assert.match(j.error.message, msg)
  }
  await bad({ writeEnabled: 'yes' }, /writeEnabled/)
  await bad({ allowRepos: ['not-a-repo'] }, /allowRepos/)
  await bad({ allowHosts: ['https://evil.example/x'] }, /allowHosts/)
  await bad({ github: { apiBase: 'ftp://x' } }, /apiBase/)
  await bad({ github: { tokenRef: 'bad ref' } }, /tokenRef/)
  await bad({ gongfeng: { apiBase: 'ftp://x' } }, /apiBase/)
  await bad({ tokens: { github: 'a b' } }, /tokens\.github/)
  await bad({ tokens: { gongfeng: 'a b' } }, /tokens\.gongfeng/)
  await bad({ clearTokens: ['bitbucket'] }, /clearTokens/)
  await bad({}, /nothing to save/)
  assert.equal(edits, 0)
})

test('POST settings returns clear errors when no editor/credentials are available', async () => {
  const route = setup({ config: {} })
  const a = await route.fetch(
    new Request(BASE, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ writeEnabled: true }) })
  )
  assert.equal(a.status, 400)
  assert.equal((await a.json()).error.code, 'unsupported')
  const b = await route.fetch(
    new Request(BASE, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ tokens: { github: 'x' } })
    })
  )
  assert.equal(b.status, 400)
  assert.equal((await b.json()).error.code, 'unsupported')
})

test('POST settings rejects cross-site requests (CSRF guard)', async () => {
  const route = setup({ config: {}, editor: { async edit() {} } })
  const res = await route.fetch(
    new Request(BASE, {
      method: 'POST',
      headers: { 'content-type': 'application/json', 'sec-fetch-site': 'cross-site' },
      body: JSON.stringify({ writeEnabled: true })
    })
  )
  assert.equal(res.status, 403)
})

test('GET settings reports agentWrites and POST validates/saves it as a boolean', async () => {
  const seen: any[] = []
  const editor = {
    async edit(_entry: any, change: any) {
      seen.push(change({ writeEnabled: true }, {}))
    }
  }
  const route = setup({ config: { writeEnabled: true, agentWrites: true }, editor })
  const got = await (await route.fetch(new Request(BASE))).json()
  assert.equal(got.value.values.agentWrites, true)
  const bad = await route.fetch(
    new Request(BASE, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ agentWrites: 'yes' }) })
  )
  assert.equal(bad.status, 400)
  assert.match((await bad.json()).error.message, /agentWrites must be a boolean/)
  assert.equal(seen.length, 0)
  const ok = await route.fetch(
    new Request(BASE, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ agentWrites: false }) })
  )
  assert.equal(ok.status, 200)
  assert.equal(seen.length, 1)
  assert.equal(seen[0].agentWrites, false)
})

test('GET/POST settings expose ticket fields and validate ticketRepo/timeout input', async () => {
  const seen: any[] = []
  const editor = {
    async edit(_entry: any, change: any) {
      seen.push(change({ writeEnabled: true }, {}))
    }
  }
  const route = setup({
    config: {
      writeEnabled: true,
      ticketsEnabled: true,
      ticketAutoPr: true,
      ticketAutoRun: true,
      ticketLabels: ['dsh-fix'],
      ticketMentions: ['@bot'],
      ticketRepos: ['github:alice/demo'],
      ticketPreset: 'standard',
      ticketTimeoutSec: 600
    },
    editor
  })
  const got = await (await route.fetch(new Request(BASE))).json()
  assert.equal(got.value.values.ticketsEnabled, true)
  assert.equal(got.value.values.ticketAutoRun, true)
  assert.equal(got.value.values.ticketTimeoutSec, 600)
  assert.deepEqual(got.value.values.ticketRepos, ['github:alice/demo'])
  const bad = await route.fetch(
    new Request(BASE, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ ticketTimeoutSec: 5 }) })
  )
  assert.equal(bad.status, 400)
  assert.match((await bad.json()).error.message, /ticketTimeoutSec/)
  assert.equal(seen.length, 0)
  const badRepo = await route.fetch(
    new Request(BASE, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ ticketRepos: ['not-a-repo'] })
    })
  )
  assert.equal(badRepo.status, 400)
  const ok = await route.fetch(
    new Request(BASE, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({
        ticketsEnabled: true,
        ticketAutoRun: false,
        ticketAutoPr: false,
        ticketLabels: ['dsh-fix', ' bug '],
        ticketMentions: ['@bot'],
        ticketRepos: ['github:alice/demo'],
        ticketTimeoutSec: 900
      })
    })
  )
  assert.equal(ok.status, 200)
  assert.equal(seen.length, 1)
  assert.equal(seen[0].ticketsEnabled, true)
  assert.equal(seen[0].ticketTimeoutSec, 900)
  assert.deepEqual(seen[0].ticketLabels, ['dsh-fix', 'bug'])
  // ticketAutoRun is offered in the settings UI and parsed by the Host, so it must persist too.
  assert.equal(seen[0].ticketAutoRun, false)
})

test('ticketAutoRun=true survives a settings save (previously parsed but dropped from the saved patch)', async () => {
  const seen: any[] = []
  const editor = {
    async edit(_entry: any, change: any) {
      seen.push(change({ writeEnabled: true }, {}))
    }
  }
  const route = setup({ config: { ticketsEnabled: true }, editor })
  const res = await route.fetch(
    new Request(BASE, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ ticketAutoRun: true }) })
  )
  assert.equal(res.status, 200)
  assert.equal(seen[0].ticketAutoRun, true)
  assert.ok(seen[0].ticketAutoRun === true)
})

test('a combined token+policy save with no config editor writes no token (no partial apply)', async () => {
  let tokenWrites = 0
  const credentials = {
    async set() {
      tokenWrites++
    },
    async unset() {
      tokenWrites++
    }
  }
  const route = setup({ config: {}, credentials, editor: undefined })
  const res = await route.fetch(
    new Request(BASE, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ tokens: { github: 'ghp_secret_value' }, writeEnabled: true })
    })
  )
  assert.equal(res.status, 400)
  const body = await res.json()
  assert.equal(body.error.code, 'unsupported')
  assert.equal(tokenWrites, 0, 'tokens must not be written when the policy half cannot be saved')
})

test('settings accept nested Gongfeng project paths in allowRepos and ticketRepos, reject unsafe ones', async () => {
  const edits: any[] = []
  const editor = {
    async edit(_entry: any, change: any) {
      edits.push(change({ allowRepos: [], ticketRepos: [] }, {}))
    }
  }
  const route = setup({ config: {}, editor })
  const nested = 'gTenpayLctTeam/customer-service/fullm-biz/fullm-data-access'
  const res = await route.fetch(
    new Request(BASE, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({
        allowRepos: [nested, 'alice/demo'],
        ticketRepos: ['gongfeng:' + nested, 'github:alice/demo']
      })
    })
  )
  assert.equal(res.status, 200)
  assert.deepEqual(edits[0].allowRepos, [nested, 'alice/demo'])
  assert.deepEqual(edits[0].ticketRepos, ['gongfeng:' + nested, 'github:alice/demo'])
  for (const body of [
    { allowRepos: ['a/../b'] },
    { allowRepos: ['a/b?x=1'] },
    { allowRepos: ['a\\b/c'] },
    { ticketRepos: ['github:alice/demo/extra'] },
    { ticketRepos: ['gongfeng:a/../b'] },
    { ticketRepos: ['not-a-repo'] }
  ]) {
    const bad = await route.fetch(
      new Request(BASE, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) })
    )
    assert.equal(bad.status, 400, JSON.stringify(body))
  }
})

test('POST settings saves router/concurrency/help-timeout keys and validates them', async () => {
  const edits: any[] = []
  const editor = {
    async edit(entry: any, change: any) {
      edits.push({ entry, next: change({ ticketTimeoutSec: 1200, preserved: 'yes' }, {}) })
    }
  }
  const route = setup({ config: {}, editor })
  const res = await route.fetch(
    new Request(BASE, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({
        ticketMaxConcurrent: 4,
        ticketRouterEnabled: true,
        ticketRouterSessionId: '',
        ticketRouterCwd: '',
        ticketRouterPreset: 'standard',
        ticketLeadSessionId: 'session-lead',
        ticketHelpTimeoutSec: 1800,
        ticketHelpTimeoutAction: 'cancel'
      })
    })
  )
  assert.equal(res.status, 200)
  const { value } = await res.json()
  assert.equal(value.saved, true)
  const next = edits[0].next
  assert.equal(next.ticketMaxConcurrent, 4)
  assert.equal(next.ticketRouterEnabled, true)
  assert.equal(next.ticketLeadSessionId, 'session-lead')
  assert.equal(next.ticketHelpTimeoutSec, 1800)
  assert.equal(next.ticketHelpTimeoutAction, 'cancel')
  assert.equal(next.preserved, 'yes')

  const bad = await route.fetch(
    new Request(BASE, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ ticketMaxConcurrent: 99 })
    })
  )
  assert.equal(bad.status, 400)
  const bad2 = await route.fetch(
    new Request(BASE, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ ticketHelpTimeoutAction: 'bogus' })
    })
  )
  assert.equal(bad2.status, 400)
})

test('GET/POST settings expose the CI wait gate keys, validate their ranges and save them', async () => {
  const seen: any[] = []
  const editor = {
    async edit(_entry: any, change: any) {
      seen.push(change({ writeEnabled: true }, {}))
    }
  }
  const route = setup({
    config: {
      writeEnabled: true,
      ticketWaitForChecks: true,
      ticketChecksTimeoutSec: 900,
      ticketChecksIntervalSec: 20
    },
    editor
  })
  const got = await (await route.fetch(new Request(BASE))).json()
  assert.equal(got.value.values.ticketWaitForChecks, true)
  assert.equal(got.value.values.ticketChecksTimeoutSec, 900)
  assert.equal(got.value.values.ticketChecksIntervalSec, 20)
  const bad = async (body: any, re: RegExp) => {
    const res = await route.fetch(
      new Request(BASE, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) })
    )
    assert.equal(res.status, 400, JSON.stringify(body))
    assert.match((await res.json()).error.message, re)
  }
  await bad({ ticketWaitForChecks: 'yes' }, /ticketWaitForChecks must be a boolean/)
  await bad({ ticketChecksTimeoutSec: 5 }, /ticketChecksTimeoutSec/)
  await bad({ ticketChecksTimeoutSec: 99999 }, /ticketChecksTimeoutSec/)
  await bad({ ticketChecksIntervalSec: 1 }, /ticketChecksIntervalSec/)
  await bad({ ticketChecksIntervalSec: 9999 }, /ticketChecksIntervalSec/)
  assert.equal(seen.length, 0)
  const ok = await route.fetch(
    new Request(BASE, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ ticketWaitForChecks: true, ticketChecksTimeoutSec: 120, ticketChecksIntervalSec: 15 })
    })
  )
  assert.equal(ok.status, 200)
  assert.equal(seen.length, 1)
  assert.equal(seen[0].ticketWaitForChecks, true)
  assert.equal(seen[0].ticketChecksTimeoutSec, 120)
  assert.equal(seen[0].ticketChecksIntervalSec, 15)
  const { EDITABLE_KEYS } = await import('../../src/host/services/settings.ts')
  for (const key of ['ticketWaitForChecks', 'ticketChecksTimeoutSec', 'ticketChecksIntervalSec']) assert.ok(EDITABLE_KEYS.includes(key))
})

import { policyOf } from '../../src/host/services/policy.ts'
import { writeAllowed, assertWritePolicy } from '../../src/host/services/writegateway.ts'
/** Host routes + registry + config resolution tests (ported from test/routes.test.mjs). */
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { createRoutes, splitProject } from '../../src/host/routes/index.ts'
import { createRegistry, CAPABILITY_MATRIX } from '../../src/host/platforms/registry.ts'
import { resolveAccounts, resolveToken, resolveAccountsWithCli, readGhToken } from '../../src/host/services/config.ts'

function makeCtx(): any {
  const routes: any[] = []
  const ctx = {
    get(name: string) {
      if (name === 'connection')
        return {
          fetch: {
            register(route: any) {
              routes.push(route)
              return async () => {}
            }
          }
        }
      return null
    }
  }
  return { ctx, routes }
}

const fakeFetch = (async (url: any) => {
  const u = String(url)
  if (u.endsWith('/user')) return new Response(JSON.stringify({ login: 'alice' }), { status: 200 })
  if (u.includes('/user/repos'))
    return new Response(JSON.stringify([{ id: 1, full_name: 'alice/demo', html_url: 'u', default_branch: 'main', private: false }]), {
      status: 200
    })
  if (u.includes('/issues?'))
    return new Response(
      JSON.stringify([
        { id: 5, number: 5, title: 'Hi', body: '', state: 'open', labels: [], milestone: null, html_url: 'h', user: { login: 'alice' } }
      ]),
      {
        status: 200
      }
    )
  return new Response('{}', { status: 200 })
}) as unknown as typeof fetch

test('status lists connected accounts and policy', async () => {
  const { ctx } = makeCtx()
  const { routes } = createRoutes({
    ctx,
    config: { writeEnabled: false },
    loadAccounts: async () => [{ platform: 'github', token: 't' }],
    fetchImpl: fakeFetch
  })
  const status = routes.find((r) => r.path.endsWith('/status'))!
  const res = await status.fetch(new Request('http://x/api/dsh-tracker/status'))
  const json: any = await res.json()
  assert.equal(json.ok, true)
  assert.equal(json.value.accounts[0].login, 'alice')
  assert.equal(json.value.policy.writeEnabled, false)
  assert.equal(JSON.stringify(json).includes('"token"'), false, 'status must not expose token fields')
  assert.ok(!JSON.stringify(json).includes('"t"'))
  assert.equal(json.value.accounts[0].token, undefined)
  // Intentional change: /status also advertises the full PLATFORM_IDS list (github, gitee, gongfeng).
  assert.deepEqual(json.value.platforms, ['github', 'gitee', 'gongfeng'])
  assert.ok(json.value.capabilities.gongfeng, 'gongfeng capabilities are advertised')
})

test('writes are rejected while writeEnabled is false', async () => {
  const { ctx } = makeCtx()
  const { routes } = createRoutes({ ctx, config: {}, loadAccounts: async () => [{ platform: 'github', token: 't' }], fetchImpl: fakeFetch })
  const create = routes.find((r) => r.path.endsWith('/issue/create'))!
  const res = await create.fetch(
    new Request('http://x/api/dsh-tracker/issue/create', {
      method: 'POST',
      body: JSON.stringify({ platform: 'github', project: 'alice/demo', title: 'T' })
    })
  )
  assert.equal(res.status, 403)
  const json: any = await res.json()
  assert.equal(json.error.code, 'forbidden')
})

test('write allowed only for allowRepos when configured', async () => {
  const { ctx } = makeCtx()
  let called = 0
  const fetchImpl = (async (url: any, init: any) => {
    if (String(url).includes('/issues') && init?.method === 'POST') {
      called++
      return new Response(JSON.stringify({ id: 1, number: 1, title: 'T', state: 'open', labels: [], milestone: null }), { status: 201 })
    }
    return fakeFetch(url, init)
  }) as unknown as typeof fetch
  const { routes } = createRoutes({
    ctx,
    config: { writeEnabled: true, allowRepos: ['alice/other'] },
    loadAccounts: async () => [{ platform: 'github', token: 't' }],
    fetchImpl
  })
  const create = routes.find((r) => r.path.endsWith('/issue/create'))!
  const res = await create.fetch(
    new Request('http://x/api/dsh-tracker/issue/create', {
      method: 'POST',
      body: JSON.stringify({ platform: 'github', project: 'alice/demo', title: 'T' })
    })
  )
  assert.equal(res.status, 403)
  assert.equal(called, 0)
})

test('splitProject rejects invalid paths', () => {
  assert.deepEqual(splitProject('github', 'a/b'), { platform: 'github', host: 'github.com', path: 'a/b', id: 'a/b', owner: 'a', repo: 'b' })
  assert.throws(() => splitProject('gitee', 'noslash'))
})

test('capability matrix covers all three platforms', () => {
  assert.deepEqual(Object.keys(CAPABILITY_MATRIX).sort(), ['gitee', 'github', 'gongfeng'])
  assert.ok(CAPABILITY_MATRIX.gitee.reviewVerdicts.includes('force'))
})

test('registry reports unsupported platform without throwing', () => {
  // gongfeng is now a first-class platform; an unknown id still degrades to a problem.
  const reg = createRegistry([{ platform: 'bitbucket' as any, token: 'x' }])
  assert.equal(reg.adapters.length, 0)
  assert.equal(reg.problems[0].code, 'unsupported')
})

test('registry with no accounts reports the all-three-platforms unconfigured message', () => {
  const reg = createRegistry([])
  assert.equal(reg.adapters.length, 0)
  assert.equal(reg.problems.length, 1)
  assert.equal(reg.problems[0].code, 'unauthorized')
  assert.equal(reg.problems[0].message, 'no GitHub, Gitee or Gongfeng account is configured')
})

test('registry builds all three adapters with tokens', () => {
  const reg = createRegistry([
    { platform: 'github', token: 'a' },
    { platform: 'gitee', token: 'b' },
    { platform: 'gongfeng', token: 'c' }
  ])
  assert.deepEqual(reg.platforms.sort(), ['gitee', 'github', 'gongfeng'])
})

test('resolveToken reads credentials.resolve and falls back to env', async () => {
  const ctx = {
    get: (name: string) =>
      name === 'credentials'
        ? { resolve: async (ref: string) => (ref === 'TRACKER_GITHUB_TOKEN' ? { value: 'from-cred', source: 'stored' } : undefined) }
        : null
  }
  assert.equal(
    await resolveToken(ctx, { platform: 'github', tokenRef: 'TRACKER_GITHUB_TOKEN', envName: 'GITHUB_TOKEN_NOT_SET' } as any),
    'from-cred'
  )
  process.env.DSH_TRACKER_TEST_TOKEN = 'from-env'
  assert.equal(
    await resolveToken(ctx, { platform: 'github', tokenRef: 'MISSING_REF', envName: 'DSH_TRACKER_TEST_TOKEN' } as any),
    'from-env'
  )
  delete process.env.DSH_TRACKER_TEST_TOKEN
})

test('resolveAccounts only includes platforms with tokens', async () => {
  process.env.DSH_TRACKER_TEST_ROUTE_TOKEN = 'a'
  const ctx = {
    get: (name: string) =>
      name === 'credentials'
        ? {
            resolve: async (ref: string) => (ref === 'CUSTOM_GITHUB_REF' ? { value: process.env.DSH_TRACKER_TEST_ROUTE_TOKEN } : undefined)
          }
        : null
  }
  const accounts = await resolveAccounts(ctx, {
    github: { tokenRef: 'CUSTOM_GITHUB_REF' },
    gitee: { enabled: false },
    gongfeng: { enabled: false }
  })
  delete process.env.DSH_TRACKER_TEST_ROUTE_TOKEN
  assert.equal(accounts.length, 1)
  assert.equal(accounts[0].platform, 'github')
})

test('plaintext token fields in plugin config are ignored', async () => {
  const ctx = { get: () => null }
  const accounts = await resolveAccounts(ctx, {
    github: { token: 'must-not-be-read', enabled: true },
    gitee: { token: 'also-ignored', enabled: true }
  })
  assert.equal(
    accounts.some((a) => a.platform === 'github' && a.token === 'must-not-be-read'),
    false
  )
  assert.equal(
    accounts.some((a) => a.platform === 'gitee' && a.token === 'also-ignored'),
    false
  )
})

test('resolveAccountsWithCli falls back to gh token when configured', async (t) => {
  if (!readGhToken()) {
    t.skip('no GitHub CLI login available on this machine')
    return
  }
  const ctx = { get: () => null }
  const accounts = await resolveAccountsWithCli(ctx, { github: { enabled: true } })
  assert.ok(
    accounts.some((a) => a.platform === 'github'),
    'expected github account from gh keyring'
  )
  assert.ok(accounts[0].token.length > 0)
})

test('readGhToken returns empty for a nonexistent explicit command', () => {
  assert.equal(readGhToken('Z:/no-such-gh-command.exe'), '')
})

test('empty allowRepos denies writes by default; wildcard opts back in', async () => {
  const deny = policyOf({ writeEnabled: true })
  assert.equal(writeAllowed(deny, 'alice/demo'), false)
  assert.throws(() => assertWritePolicy(deny, 'github', 'alice/demo'), /no writable repositories configured/)
  const all = policyOf({ writeEnabled: true, allowRepos: ['*'] })
  assert.equal(writeAllowed(all, 'anything/goes'), true)
  const exact = policyOf({ writeEnabled: true, allowRepos: ['alice/demo'] })
  assert.equal(writeAllowed(exact, 'alice/demo'), true)
  assert.equal(writeAllowed(exact, 'bob/other'), false)
})

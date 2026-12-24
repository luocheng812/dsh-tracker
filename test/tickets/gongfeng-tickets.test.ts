/** Gongfeng support in the ticket engine: repo list parsing, refs host, prompt wording, poll triggers. */
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { ticketPolicy, ticketRepoList } from '../../src/host/domain/ticket-policy.ts'
import { createTicket, pollTicketRepo, buildWorkerPrompt } from '../../src/host/services/tickets.ts'
import { buildFlow } from '../../src/host/domain/flows.ts'

test('ticketRepoList accepts every platform in PLATFORM_IDS, including gongfeng, and defaults to github', () => {
  const list = ticketRepoList({
    ticketRepos: ['alice/demo', 'github:alice/demo', 'gitee:alice/demo', 'gongfeng:alice/demo', 'gitlab:alice/demo']
  })
  assert.deepEqual(list, [
    { platform: 'github', project: 'alice/demo' },
    { platform: 'github', project: 'alice/demo' },
    { platform: 'gitee', project: 'alice/demo' },
    { platform: 'gongfeng', project: 'alice/demo' },
    { platform: 'github', project: 'gitlab:alice/demo' }
  ])
  // ticketPolicy itself keeps the raw repo strings
  assert.deepEqual(ticketPolicy({ ticketRepos: ['gongfeng:alice/demo'] }).repos, ['gongfeng:alice/demo'])
})

test('createTicket accepts gongfeng: project validation still applies and mention approval still works', async () => {
  const state = path.join(os.tmpdir(), 'dsh-tracker-gongfeng-ticket-' + process.pid)
  fs.rmSync(state, { recursive: true, force: true })
  try {
    const ctx = { get: () => null, __stateDir: state }
    const config = { ticketsEnabled: true }
    await assert.rejects(() => createTicket(ctx, config, { platform: 'gongfeng', project: 'alice/de?mo', title: 't' }), /owner\/repo/)
    const created = await createTicket(ctx, config, {
      platform: 'gongfeng',
      project: 'alice/demo',
      title: 'Gongfeng ticket',
      number: 7,
      triggerKey: 'flow:gongfeng:alice/demo#7'
    })
    assert.equal(created.ticket.platform, 'gongfeng')
    assert.equal(created.ticket.state, 'queued')
    assert.equal(created.ticket.approved, true)
    const mention = await createTicket(ctx, config, {
      platform: 'gongfeng',
      project: 'alice/demo',
      title: 'M',
      trigger: 'mention',
      number: 8,
      commentId: 'n1'
    })
    assert.equal(mention.ticket.requiresApproval, true)
    assert.equal(mention.ticket.approved, false)

    // Nested Gongfeng groups are valid for tickets (GitHub stays owner/repo only).
    const nested = 'gTenpayLctTeam/customer-service/fullm-biz/fullm-data-access'
    const nestedTicket = await createTicket(ctx, config, {
      platform: 'gongfeng',
      project: nested,
      title: 'Nested group ticket',
      triggerKey: 'flow:gongfeng:' + nested + '#9'
    })
    assert.equal(nestedTicket.ticket.project, nested)
    assert.equal(nestedTicket.ticket.state, 'queued')
    await assert.rejects(() => createTicket(ctx, config, { platform: 'github', project: nested, title: 't' }), /owner\/repo/)
  } finally {
    fs.rmSync(state, { recursive: true, force: true })
  }
})

test('buildWorkerPrompt: flow-issue trust-boundary text mentions 工蜂 and does not claim auto-close on Gongfeng', () => {
  const prompt = buildWorkerPrompt(
    {
      id: 'tkt-1',
      platform: 'gongfeng',
      project: 'alice/demo',
      number: 5,
      title: 'Fix',
      issueUrl: '',
      instruction: 'body',
      instructionSource: 'flow-issue',
      trigger: 'manual'
    },
    { path: 'x', branch: 'ticket/tkt-1', baseSha: 'abc' }
  )
  assert.match(prompt, /来源与信任边界/)
  assert.match(prompt, /GitHub\/Gitee\/工蜂/)
  assert.doesNotMatch(
    buildWorkerPrompt(
      { id: 'tkt-1', trigger: 'manual', instruction: 'x', title: 't', platform: 'github', project: 'a/b' },
      { path: 'x', branch: 'b', baseSha: 'abc' }
    ),
    /来源与信任边界/
  )
})

test('pollTicketRepo on gongfeng: adapter is called with the gongfeng host, labels and mentions are enqueued with a gongfeng key', async () => {
  const state = path.join(os.tmpdir(), 'dsh-tracker-gongfeng-poll-' + process.pid)
  fs.rmSync(state, { recursive: true, force: true })
  try {
    const ctx = { get: () => null, __stateDir: state }
    const config = {
      ticketsEnabled: true,
      writeEnabled: true,
      allowRepos: ['*'],
      ticketLabels: ['dsh-fix'],
      ticketMentions: ['@dsh'],
      ticketRepos: ['gongfeng:alice/demo']
    }
    const calls: string[] = []
    const adapter = {
      platform: 'gongfeng',
      host: 'git.woa.com',
      async verifyAuth() {
        return { login: 'bot-user' }
      },
      async listIssues(ref: any, options: any) {
        calls.push('listIssues:' + ref.host + ':' + ref.path + ':' + options.state)
        return {
          items: [
            {
              number: 12,
              title: 'Gw bug',
              body: 'details',
              state: 'open',
              labels: [{ name: 'dsh-fix' }],
              author: { login: 'bob' },
              webUrl: 'https://git.woa.com/alice/demo/issues/12',
              isPull: false
            }
          ],
          page: { nextPage: null }
        }
      },
      async listIssueComments(ref: any, number: any) {
        calls.push('listIssueComments:' + ref.host + ':' + number)
        return {
          items: [{ id: 'note-1', body: '@dsh please look', author: { login: 'carol' }, createdAt: '2026-12-23T00:00:00Z', webUrl: '' }],
          page: { nextPage: null }
        }
      }
    }
    const deps = { getRegistry: async () => ({ byPlatform: (p: string) => (p === 'gongfeng' ? adapter : null) }) }
    const first = await pollTicketRepo(ctx, config, { platform: 'gongfeng', project: 'alice/demo' }, deps)
    assert.equal(first.created, 2)
    assert.equal(first.scanned, 1)
    assert.ok(calls.includes('listIssues:git.woa.com:alice/demo:open'), 'ref host comes from platform metadata: ' + calls.join(','))
    assert.ok(calls.includes('listIssueComments:git.woa.com:12'))
    const second = await pollTicketRepo(ctx, config, { platform: 'gongfeng', project: 'alice/demo' }, deps)
    assert.equal(second.created, 0, 'dedupe via seen map across polls')
    const data = JSON.parse(fs.readFileSync(path.join(state, 'tickets.json'), 'utf8'))
    const keys = data.tickets.map((t: any) => t.triggerKey).sort()
    assert.deepEqual(keys, ['label:gongfeng:alice/demo#12:dsh-fix', 'mention:gongfeng:alice/demo#12:cnote-1'])
    assert.ok(data.tickets.every((t: any) => t.platform === 'gongfeng'))
  } finally {
    fs.rmSync(state, { recursive: true, force: true })
  }
})

test('pollTicketRepo rejects unknown platforms before any adapter call', async () => {
  const ctx = { get: () => null, __stateDir: path.join(os.tmpdir(), 'dsh-tracker-gongfeng-bad-' + process.pid) }
  let called = 0
  const deps = {
    getRegistry: async () => ({
      byPlatform: () => {
        called++
        return null
      }
    })
  }
  await assert.rejects(
    () => pollTicketRepo(ctx, { ticketsEnabled: true, writeEnabled: true }, { platform: 'gitlab', project: 'alice/demo' }, deps),
    (error: any) => error.code === 'invalid'
  )
  assert.equal(called, 0)
})

test('buildFlow reports gongfeng platform and project from a gongfeng ticket', () => {
  const flow = buildFlow({
    id: 'tkt-g',
    platform: 'gongfeng',
    project: 'alice/demo',
    number: '3',
    title: 'Gw',
    state: 'queued',
    trigger: 'manual',
    history: []
  })
  assert.equal(flow.platform, 'gongfeng')
  assert.equal(flow.stage, 'queued')
  assert.equal(flow.issue.number, '3')
})

test('runTicket end to end on gongfeng: autoPr creates MR without Closes #N and posts the result note', async () => {
  const { execFileSync } = await import('node:child_process')
  const { runTicket } = await import('../../src/host/services/tickets.ts')
  const { clearScanCache } = await import('../../src/host/services/localgit.ts')
  const git = (dir: string, args: string[]): string =>
    execFileSync('git', ['-C', dir, ...args], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] }).trim()
  const json = (body: unknown, status = 200): Response =>
    new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } })
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'dsh-tracker-gongfeng-run-'))
  const state = root + '-state'
  fs.rmSync(state, { recursive: true, force: true })
  try {
    const repo = path.join(root, 'demo')
    fs.mkdirSync(repo, { recursive: true })
    // Pin the initial branch: git's init.defaultBranch is master on some machines and main on others.
    git(repo, ['init', '-q', '-b', 'main'])
    git(repo, ['config', 'user.email', 'test@example.com'])
    git(repo, ['config', 'user.name', 'Tester'])
    fs.writeFileSync(path.join(repo, 'README.md'), '# demo\n')
    git(repo, ['add', '.'])
    git(repo, ['commit', '-q', '-m', 'init demo'])
    const bare = path.join(root, 'demo-remote.git')
    fs.mkdirSync(bare, { recursive: true })
    git(bare, ['init', '--bare', '-q'])
    git(repo, ['remote', 'add', 'origin', bare])
    clearScanCache()
    // Fake DSH sessionController: a worker that edits a file and finishes its turn.
    const sessions = new Map<string, any>()
    const controller = {
      async create(request: any) {
        sessions.set(request.sessionId, { cwd: request.cwd, events: [] })
        return { sessionId: request.sessionId }
      },
      async resolveAgent(sessionId: string) {
        const rec = sessions.get(sessionId)
        return {
          agent: {
            session: {
              seq: 0,
              async readEvents() {
                return rec.events
              }
            },
            cancel() {}
          }
        }
      },
      async prompt(request: any) {
        const rec = sessions.get(request.sessionId)
        fs.writeFileSync(path.join(rec.cwd, 'FIX.txt'), 'fixed\n')
        rec.events.push({ type: 'assistant/message', data: { message: { content: [{ type: 'text', text: 'Fixed.' }] } } })
        rec.events.push({ type: 'turn/end', data: { reason: { kind: 'completed' } } })
        return { accepted: true }
      }
    }
    const ctx = { __stateDir: state, get: (name: string) => (name === 'sessionController' ? controller : null) }
    const config = {
      ticketsEnabled: true,
      writeEnabled: true,
      allowRepos: ['*'],
      agentWrites: true,
      ticketAutoPr: true,
      ticketRepos: ['gongfeng:alice/demo'],
      localRoots: [root],
      ticketTimeoutSec: 60
    }
    const { ticket } = await createTicket(ctx, config, {
      platform: 'gongfeng',
      project: 'alice/demo',
      title: 'Fix gw bug',
      number: 5,
      instruction: 'Please fix',
      dir: repo
    })
    const calls: string[] = []
    let mrBody: any = null
    const fetchImpl = async (url: any, init: any = {}) => {
      const u = String(url)
      const method = init.method ?? 'GET'
      calls.push(method + ' ' + u)
      if (method === 'POST' && u.endsWith('/projects/alice%2Fdemo/merge_requests')) {
        mrBody = JSON.parse(String(init.body))
        return json(
          {
            iid: 77,
            id: 9077,
            title: 'MR',
            state: 'opened',
            source_branch: 'ticket/x',
            target_branch: 'main',
            web_url: 'https://git.woa.com/alice/demo/merge_requests/77'
          },
          201
        )
      }
      if (method === 'GET' && u.includes('/projects/alice%2Fdemo/issues?') && u.includes('iid=5')) {
        return json([{ iid: 5, id: 9005, title: 'Fix gw bug', state: 'opened' }])
      }
      if (method === 'POST' && u.endsWith('/projects/alice%2Fdemo/issues/9005/notes')) {
        return json({ id: 55, web_url: 'https://git.woa.com/alice/demo/issues/5#note_55' }, 201)
      }
      if (u.endsWith('/user')) return json({ username: 'alice' })
      return json({})
    }
    const done = await runTicket(ctx, config, ticket.id, { loadAccounts: async () => [{ platform: 'gongfeng', token: 't' }], fetchImpl })
    assert.equal(done.state, 'done', 'error: ' + (done.error || '') + ' | warning: ' + (done.warning || ''))
    assert.equal(done.prNumber, 77)
    assert.ok(done.commentUrl.includes('note_55'), 'result note recorded: ' + done.commentUrl)
    assert.ok(mrBody, 'MR was created')
    assert.equal(mrBody.title, 'ticket ' + ticket.id + ': Fix gw bug')
    assert.equal(mrBody.source_branch, done.worktree.branch)
    assert.equal(mrBody.target_branch, 'main')
    assert.doesNotMatch(String(mrBody.description), /Closes #5/, 'non-GitHub platforms never get GitHub auto-close text')
    assert.match(String(mrBody.description), /Fixed\./)
    // Writes went through the gongfeng adapter endpoints, never github.com.
    assert.ok(
      calls.some((c) => c === 'POST https://git.woa.com/api/v3/projects/alice%2Fdemo/merge_requests'),
      calls.join('\n')
    )
    assert.ok(
      calls.some((c) => c.startsWith('POST https://git.woa.com/api/v3/projects/alice%2Fdemo/issues/9005/notes')),
      calls.join('\n')
    )
    assert.equal(
      calls.some((c) => c.includes('api.github.com') || c.includes('gitee.com')),
      false
    )
  } finally {
    fs.rmSync(root, { recursive: true, force: true })
    fs.rmSync(state, { recursive: true, force: true })
    clearScanCache()
  }
})

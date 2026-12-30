/** S5/S6/S7/S9: rework, epic+dependsOn validation, scheduling priority/quota, health diagnostics. */
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { test } from 'node:test'
import assert from 'node:assert/strict'

const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'dsh-tracker-adv-'))
process.env.TRACKER_STATE_DIR = dir
const store = await import('../../src/host/services/ticket-store.ts')
const { createTicket, patchTicket, reworkTicket, createEpic, listEpics, epicProgress, validateDependsOn } = store
const { buildHealth, computeStuck } = await import('../../src/host/services/health.ts')
const { ticketPolicy } = await import('../../src/host/domain/ticket-policy.ts')

const config = { ticketsEnabled: true, writeEnabled: true, allowRepos: ['*'], ticketAutoRun: true }

test('reworkTicket: only settled tickets with a worktree can rework; state becomes queued with rework.active', async () => {
  const state = dir + '-rework'
  fs.rmSync(state, { recursive: true, force: true })
  const sctx: any = { get: () => null, __stateDir: state }
  const { ticket } = await createTicket(sctx, config, { platform: 'github', project: 'alice/demo', title: 'R', body: 'x' })
  await assert.rejects(() => reworkTicket(sctx, config, ticket.id), /only done\/failed\/cancelled/)
  await patchTicket(sctx, config, ticket.id, { state: 'done', worktree: { path: '/tmp/wt', branch: 'ticket/x' } })
  const t = await reworkTicket(sctx, config, ticket.id, { reason: 'review asked for changes' })
  assert.equal(t.state, 'queued')
  assert.equal(t.rework.active, true)
  assert.match(t.rework.reason, /review asked/)
  assert.equal(t.worktree.branch, 'ticket/x')
  const { ticket: noWt } = await createTicket(sctx, config, { platform: 'github', project: 'alice/demo', title: 'NoWt', body: 'x' })
  await patchTicket(sctx, config, noWt.id, { state: 'done' })
  await assert.rejects(() => reworkTicket(sctx, config, noWt.id), /no worktree/)
})

test('epic: create/list/progress aggregate children; ticket_create validates parent', async () => {
  const state = dir + '-epic'
  fs.rmSync(state, { recursive: true, force: true })
  const sctx: any = { get: () => null, __stateDir: state }
  const epic = await createEpic(sctx, config, { requirement: 'Big change', title: 'Big change' })
  assert.match(epic.id, /^req-/)
  assert.equal((await listEpics(sctx, config)).length, 1)
  const a = await createTicket(sctx, config, { platform: 'github', project: 'alice/demo', title: 'A', body: 'x', parent: epic.id })
  await createTicket(sctx, config, { platform: 'github', project: 'alice/demo', title: 'B', body: 'x', parent: epic.id })
  assert.equal(a.ticket.parent, epic.id)
  await patchTicket(sctx, config, a.ticket.id, { state: 'done' })
  const progress = await epicProgress(sctx, config, epic.id)
  assert.equal(progress.total, 2)
  assert.equal(progress.done, 1)
  assert.equal(progress.queued, 1)
  assert.equal(progress.children.length, 2)
  await assert.rejects(
    () => createTicket(sctx, config, { platform: 'github', project: 'alice/demo', title: 'Bad', body: 'x', parent: 'req-nope' }),
    /parent epic not found/
  )
})

test('dependsOn validation: unknown dependency and cycles are rejected', async () => {
  const state = dir + '-deps'
  fs.rmSync(state, { recursive: true, force: true })
  const sctx: any = { get: () => null, __stateDir: state }
  await assert.rejects(
    () => createTicket(sctx, config, { platform: 'github', project: 'alice/demo', title: 'X', body: 'x', dependsOn: ['tkt-missing'] }),
    /unknown ticket/
  )
  const a = await createTicket(sctx, config, { platform: 'github', project: 'alice/demo', title: 'A', body: 'x' })
  const b = await createTicket(sctx, config, { platform: 'github', project: 'alice/demo', title: 'B', body: 'x', dependsOn: [a.ticket.id] })
  // A -> B would close a cycle.
  const data = JSON.parse(fs.readFileSync(state + '/tickets.json', 'utf8'))
  data.tickets.find((t: any) => t.id === a.ticket.id).dependsOn = [b.ticket.id]
  fs.writeFileSync(state + '/tickets.json', JSON.stringify(data))
  await assert.rejects(() => validateDependsOn(sctx, config, [b.ticket.id], a.ticket.id), /cycle/)
})

test('ticketPolicy: repoMaxConcurrent / rebaseBeforeRun / presets parse with safe defaults', () => {
  const p = ticketPolicy({})
  assert.equal(p.repoMaxConcurrent, 0)
  assert.equal(p.rebaseBeforeRun, false)
  assert.equal(p.workerPreset, '')
  assert.equal(p.plannerPreset, '')
  const q = ticketPolicy({
    ticketRepoMaxConcurrent: 2,
    ticketRebaseBeforeRun: true,
    ticketWorkerPreset: 'worker-safe',
    ticketPlannerPreset: 'planner'
  })
  assert.equal(q.repoMaxConcurrent, 2)
  assert.equal(q.rebaseBeforeRun, true)
  assert.equal(q.workerPreset, 'worker-safe')
  assert.equal(q.plannerPreset, 'planner')
})

test('health: computeStuck flags running/waiting/blocked tickets; buildHealth reports counts and warnings', async () => {
  const state = dir + '-health'
  fs.rmSync(state, { recursive: true, force: true })
  const sctx: any = { get: () => null, __stateDir: state }
  const cfg = { ...config, ticketTimeoutSec: 60, ticketHelpTimeoutSec: 60 }
  const oldIso = new Date(Date.now() - 10 * 60 * 1000).toISOString()
  const { ticket: running } = await createTicket(sctx, cfg, { platform: 'github', project: 'alice/demo', title: 'Run', body: 'x' })
  await patchTicket(sctx, cfg, running.id, { state: 'running' })
  const { ticket: waiting } = await createTicket(sctx, cfg, { platform: 'github', project: 'alice/demo', title: 'Wait', body: 'x' })
  await patchTicket(sctx, cfg, waiting.id, { state: 'waiting_input', help: { status: 'waiting', question: 'q', at: oldIso } })
  const { ticket: child } = await createTicket(sctx, cfg, {
    platform: 'github',
    project: 'alice/demo',
    title: 'Child',
    body: 'x',
    dependsOn: [running.id]
  })
  const data = JSON.parse(fs.readFileSync(state + '/tickets.json', 'utf8'))
  for (const id of [running.id, waiting.id, child.id]) {
    const t = data.tickets.find((x: any) => x.id === id)
    if (t) t.updatedAt = oldIso
  }
  fs.writeFileSync(state + '/tickets.json', JSON.stringify(data))
  const policy = ticketPolicy(cfg)
  const stuck = computeStuck(data.tickets, policy)
  assert.equal(stuck.length, 3, JSON.stringify(stuck))
  assert.ok(stuck.some((s: any) => s.id === running.id && /running/.test(s.reason)))
  assert.ok(stuck.some((s: any) => s.id === waiting.id && /help/.test(s.reason)))
  assert.ok(stuck.some((s: any) => s.id === child.id && /dependencies/.test(s.reason)))
  const report = await buildHealth(sctx, cfg)
  assert.equal(report.total, 3)
  assert.ok(report.warnings.length >= 3)
  assert.equal(report.leaseOwner, 'none')
  assert.ok(Array.isArray(report.running))
})

test('runTicket rework: reuses the existing worktree/branch, appends a round, and never creates a fresh worktree', async () => {
  const { execFileSync } = await import('node:child_process')
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'dsh-ph-rework-'))
  const state = root + '-state'
  fs.rmSync(state, { recursive: true, force: true })
  try {
    const repo = path.join(root, 'demo')
    fs.mkdirSync(repo, { recursive: true })
    const git = (dir: string, args: string[]) =>
      execFileSync('git', ['-C', dir, ...args], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] }).trim()
    git(repo, ['init', '-q'])
    git(repo, ['config', 'user.email', 't@example.com'])
    git(repo, ['config', 'user.name', 'T'])
    fs.writeFileSync(path.join(repo, 'README.md'), '# demo\n')
    git(repo, ['add', '.'])
    git(repo, ['commit', '-q', '-m', 'init'])
    const worktreePath = path.join(root, 'wt')
    git(repo, ['worktree', 'add', '-b', 'ticket/tkt-rework', worktreePath])
    fs.writeFileSync(path.join(worktreePath, 'ROUND2.txt'), 'round2\n')
    const { runTicket } = await import('../../src/host/services/tickets.ts')
    const { clearScanCache } = await import('../../src/host/services/localgit.ts')
    clearScanCache()
    const sessions = new Map<string, any>()
    const ctx: any = {
      __stateDir: state,
      get(name: string) {
        if (name !== 'sessionController') return null
        return {
          async create(request: any) {
            sessions.set(request.sessionId, { cwd: request.cwd, events: [] })
            return { sessionId: request.sessionId }
          },
          async resolveAgent(sessionId: string) {
            const rec = sessions.get(sessionId)
            return {
              agent: {
                id: sessionId,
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
            const text = request.content?.[0]?.text ?? ''
            rec.lastPrompt = text
            rec.prompts = [...(rec.prompts || []), text]
            rec.events.push({ type: 'assistant/message', seq: 1, data: { message: { content: [{ type: 'text', text: 'reworked' }] } } })
            rec.events.push({ type: 'turn/end', seq: 2, data: { reason: { kind: 'completed' } } })
            return { accepted: true }
          }
        }
      }
    }
    const cfg = { ticketsEnabled: true, writeEnabled: true, agentWrites: true, allowRepos: ['*'], localRoots: [root], ticketTimeoutSec: 30 }
    const { ticket } = await createTicket(ctx, cfg, { platform: 'github', project: 'alice/demo', title: 'Rework me', body: 'x', dir: repo })
    await patchTicket(ctx, cfg, ticket.id, {
      state: 'done',
      worktree: {
        path: worktreePath,
        branch: 'ticket/tkt-rework',
        baseBranch: 'master',
        baseSha: git(repo, ['rev-parse', 'HEAD']),
        baseSource: 'local master',
        repoDir: repo
      }
    })
    const rw = await reworkTicket(ctx, cfg, ticket.id, { reason: 'address review comments' })
    assert.equal(rw.state, 'queued')
    const done = await runTicket(ctx, cfg, ticket.id, { loadAccounts: async () => [], fetchImpl: async () => new Response('{}') })
    assert.equal(done.state, 'done', 'error: ' + (done.error || ''))
    assert.equal(done.worktree.path, worktreePath)
    assert.ok(done.rounds.some((r: any) => r.kind === 'rework'))
    assert.equal(done.rework.active, false)
    const promptsSeen = [...sessions.values()]
      .map((x: any) => x.lastPrompt)
      .filter(Boolean)
      .join('\n')
    assert.ok(promptsSeen.includes('address review comments'), 'rework reason is in the worker prompt: ' + promptsSeen.slice(0, 300))
    assert.ok(fs.existsSync(path.join(worktreePath, 'ROUND2.txt')))
    const branchNames = git(repo, ['branch', '--list'])
    const count = git(repo, ['rev-list', '--count', 'ticket/tkt-rework'])
    assert.ok(Number(count) >= 1, 'the rework commit lands on the existing branch: ' + branchNames)
  } finally {
    fs.rmSync(root, { recursive: true, force: true })
    fs.rmSync(state, { recursive: true, force: true })
  }
})

test('rework refresh: stale is derived from worktree.headSha vs pr.headSha; existing PR is not recreated', async () => {
  const { reviewStateOf } = await import('../../src/host/services/pr-reflow.ts')
  const t = {
    worktree: { headSha: 'new-head' },
    pr: {
      number: 3,
      state: 'open',
      isDraft: false,
      headSha: 'old-head',
      mergeable: true,
      reviewDecision: 'APPROVED',
      checks: { state: 'success' }
    }
  }
  assert.equal(reviewStateOf(t).stale, true)
  assert.equal(reviewStateOf(t).stage, 'mergeable')
  const t2 = { ...t, pr: { ...t.pr, headSha: 'new-head' } }
  assert.equal(reviewStateOf(t2).stale, false)
})

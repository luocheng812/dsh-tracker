/** Anydev execution backend end-to-end: mocked exec-host runs git on the host; local fs must stay untouched. */
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { execFileSync } from 'node:child_process'
import { test } from 'node:test'
import assert from 'node:assert/strict'

const state = path.join(os.tmpdir(), 'dsh-tracker-anydev-e2e-' + process.pid)
process.env.TRACKER_STATE_DIR = state
const { createTicket, runTicket } = await import('../../src/host/services/tickets.ts')

function git(dir: string, args: string[]): string {
  return execFileSync('git', ['-C', dir, ...args], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] }).trim()
}

function makeRepo(root: string, name: string): string {
  const dir = path.join(root, name)
  fs.mkdirSync(dir, { recursive: true })
  git(dir, ['init', '-q'])
  git(dir, ['config', 'user.email', 'test@example.com'])
  git(dir, ['config', 'user.name', 'Tester'])
  fs.writeFileSync(path.join(dir, 'README.md'), '# ' + name + '\n')
  git(dir, ['add', '.'])
  git(dir, ['commit', '-q', '-m', 'init ' + name])
  return dir
}

function fakeExecHost() {
  const calls: any[] = []
  const run = async (handle: string, args: any) => {
    calls.push({ handle, args })
    const argv: string[] = args.argv
    if (argv[0] === 'bash' && argv[1] === '-lc') {
      const cmd = String(argv[2] || '')
      const m = cmd.match(/^cd '([^']+)' && (.+)$/)
      if (!m) return { exitCode: 2, stdout: '', stderr: 'unsupported shell' }
      try {
        const out = execFileSync('bash', ['-lc', m[2]], { cwd: m[1], encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] })
        return { exitCode: 0, stdout: String(out), stderr: '' }
      } catch (e: any) {
        return { exitCode: e.status ?? 1, stdout: String(e.stdout || ''), stderr: String(e.stderr || '') }
      }
    }
    try {
      const out = execFileSync(argv[0], argv.slice(1), { cwd: args.cwd, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] })
      return { exitCode: 0, stdout: String(out), stderr: '' }
    } catch (e: any) {
      return { exitCode: e.status ?? 1, stdout: String(e.stdout || ''), stderr: String(e.stderr || '') }
    }
  }
  return { run, calls }
}

function remoteCtx(exec: any, opts: { hosts?: any[] } = {}) {
  const sessions = new Map()
  const allowed: any[] = []
  const current: any[] = []
  const presets: string[] = []
  const controller = {
    async create(req: any) {
      sessions.set(req.sessionId, { cwd: req.cwd, events: [], remoteWorktree: null })
      return { sessionId: req.sessionId }
    },
    async resolveAgent(id: string) {
      const rec = sessions.get(id)
      return {
        agent: {
          id,
          session: {
            seq: 0,
            async readEvents(from = 0) {
              return rec.events.slice(from)
            }
          },
          cancel() {}
        }
      }
    },
    async prompt(req: any) {
      const rec = sessions.get(req.sessionId)
      // find the remote worktree recorded by the test through the global marker
      if ((globalThis as any).__remoteWorktree) {
        await exec.run('anydev-test', {
          argv: ['bash', '-lc', "cd '" + (globalThis as any).__remoteWorktree + "' && echo remote-fix > REMOTE.txt"]
        })
      }
      rec.events.push({ type: 'assistant/message', seq: 1, data: { message: { content: [{ type: 'text', text: 'Done' }] } } })
      rec.events.push({ type: 'turn/end', seq: 2, data: { reason: { kind: 'completed' } } })
      return { accepted: true }
    }
  }
  const ctx = {
    get(name: string) {
      if (name === 'sessionController') return controller
      if (name === 'execHosts')
        return {
          list: () => opts.hosts ?? [{ handle: 'anydev-test' }],
          handle: (h: string) => h,
          define: () => (handle: string, args: any) => exec.run(handle, args)
        }
      if (name === 'execHostOption') return { createWorkspace: async () => ({ path: '/placeholder/remote-worktree' }) }
      if (name === 'execHostPolicy')
        return {
          setAllowedHosts: (_s: any, hosts: any[]) => allowed.push(hosts),
          setCurrentHost: async (_a: any, host: any) => current.push(host)
        }
      if (name === 'permissionPresets')
        return {
          setPreset: async (r: any) => {
            presets.push(r.preset)
            return { currentValue: r.preset }
          }
        }
      return undefined
    },
    __stateDir: state
  }
  return { ctx, sessions, allowed, current, presets }
}

/** Track the remote worktree the backend creates so the mock worker can edit there. */
function trackRemoteWorktree() {
  ;(globalThis as any).__remoteWorktree = null
  const watch = setInterval(() => {
    const root = (globalThis as any).__remoteRoot
    if (!root) return
    const wt = path.join(root, '.dsh-worktrees')
    if (fs.existsSync(wt)) {
      const entries = fs.readdirSync(wt)
      if (entries.length) (globalThis as any).__remoteWorktree = path.join(wt, entries[0])
    }
  }, 5)
  return () => clearInterval(watch)
}

test('anydev backend runs worktree/verify/commit on the execution host and never touches local fs', async () => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'dsh-anydev-e2e-root-'))
  const stop = trackRemoteWorktree()
  try {
    const remoteRepo = makeRepo(root, 'remote-demo')
    ;(globalThis as any).__remoteRoot = remoteRepo
    const exec = fakeExecHost()
    const { ctx, allowed, current, sessions } = remoteCtx(exec)
    const config = {
      ticketsEnabled: true,
      writeEnabled: true,
      agentWrites: true,
      allowRepos: ['*'],
      ticketVerifyCommand: 'echo verify-ok',
      ticketRepos: ['github:alice/demo'],
      localRoots: [root]
    }
    const { ticket } = await createTicket(ctx, config, {
      platform: 'github',
      project: 'alice/demo',
      title: 'Remote fix',
      instruction: 'fix',
      execution: { backend: 'anydev', envId: 'e1', execHandle: 'anydev-test', cwd: remoteRepo }
    })
    assert.equal(ticket.execution.backend, 'anydev')
    // pre-set the known worktree path: ticket id is generated at create time
    ;(globalThis as any).__remoteWorktree = path.join(remoteRepo, '.dsh-worktrees', ticket.id)
    const done = await runTicket(ctx, config, ticket.id, {
      loadAccounts: async () => [{ platform: 'github', token: 't' }],
      fetchImpl: async () => new Response('{}')
    })
    assert.equal(done.state, 'done', 'error: ' + (done.error || ''))
    assert.equal(done.worktree.remote, true)
    assert.ok(String(done.worktree.path).startsWith(remoteRepo), 'worktree on the remote repo')
    assert.ok(fs.existsSync(path.join(done.worktree.path, 'REMOTE.txt')), 'remote change made')
    assert.ok(git(done.worktree.path, ['log', '-1', '--format=%s']).includes('tkt-'))
    assert.equal(done.verification.ok, true)
    assert.equal(done.verification.command, 'echo verify-ok')
    assert.equal(allowed.length, 1)
    assert.deepEqual(allowed[0][0], { kind: 'exec-host', id: 'anydev-test', cwd: remoteRepo })
    assert.equal(current.length, 1)
    assert.equal(current[0].kind, 'exec-host')
    assert.ok(sessions.size === 1)
    const argv = exec.calls.map((c: any) => c.args.argv.join(' '))
    assert.ok(
      argv.some((a: string) => a.startsWith('git worktree add')),
      'remote worktree add'
    )
    assert.ok(
      argv.some((a: string) => a.startsWith('git -c user.name=dsh-tracker')),
      'remote commit'
    )
    assert.ok(
      argv.some((a: string) => a.includes('echo verify-ok')),
      'remote verify'
    )
    assert.equal(fs.existsSync(path.join(state, 'worktrees', ticket.id)), false, 'no local worktree')
    assert.equal(
      git(remoteRepo, ['status', '--porcelain'])
        .split('\n')
        .filter((l) => l && l !== '?? .dsh-worktrees/')
        .join(''),
      '',
      'main remote checkout untouched'
    )
  } finally {
    stop()
    ;(globalThis as any).__remoteRoot = null
    ;(globalThis as any).__remoteWorktree = null
    fs.rmSync(root, { recursive: true, force: true })
  }
})

test('anydev backend fails explicitly when the host is not registered (never falls back to local)', async () => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'dsh-anydev-e2e-fail-'))
  try {
    const remoteRepo = makeRepo(root, 'remote-demo')
    const exec = fakeExecHost()
    const { ctx } = remoteCtx(exec, { hosts: [] })
    const config = {
      ticketsEnabled: true,
      writeEnabled: true,
      agentWrites: true,
      allowRepos: ['*'],
      ticketRepos: ['github:alice/demo'],
      localRoots: [root]
    }
    const { ticket } = await createTicket(ctx, config, {
      platform: 'github',
      project: 'alice/demo',
      title: 'Remote no host',
      instruction: 'fix',
      execution: { backend: 'anydev', envId: 'e1', execHandle: 'anydev-test', cwd: remoteRepo }
    })
    const settled = await runTicket(ctx, config, ticket.id, {
      loadAccounts: async () => [{ platform: 'github', token: 't' }],
      fetchImpl: async () => new Response('{}')
    })
    assert.equal(settled.state, 'failed')
    assert.match(String(settled.error), /not registered/)
    assert.equal(fs.existsSync(path.join(state, 'worktrees', ticket.id)), false, 'no local fallback worktree')
    assert.equal(exec.calls.length, 0, 'no remote git call either')
  } finally {
    fs.rmSync(root, { recursive: true, force: true })
  }
})

test('unsandboxed anydev ticket runs the worker with danger-full-access preset (default stays workspace-write)', async () => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'dsh-anydev-unsb-'))
  try {
    const remoteRepo = makeRepo(root, 'remote-unsb')
    const exec = fakeExecHost()
    const { ctx, presets } = remoteCtx(exec)
    const config = {
      ticketsEnabled: true,
      writeEnabled: true,
      agentWrites: true,
      allowRepos: ['*'],
      ticketRepos: ['github:alice/demo'],
      localRoots: [root]
    }
    const mk = (id: string, unsandboxed?: boolean) =>
      createTicket(ctx, config, {
        platform: 'github',
        project: 'alice/demo',
        title: 'unsb ' + id,
        instruction: 'fix',
        execution: {
          backend: 'anydev',
          envId: 'e1',
          execHandle: 'anydev-test',
          cwd: remoteRepo,
          ...(unsandboxed ? { unsandboxed: true } : {})
        }
      })
    const { ticket: plain } = await mk('plain')
    await runTicket(ctx, config, plain.id, {
      loadAccounts: async () => [{ platform: 'github', token: 't' }],
      fetchImpl: async () => new Response('{}')
    })
    assert.ok(presets.includes('workspace-write'), 'default anydev worker uses workspace-write')
    const { ticket: unsb } = await mk('unsb', true)
    await runTicket(ctx, config, unsb.id, {
      loadAccounts: async () => [{ platform: 'github', token: 't' }],
      fetchImpl: async () => new Response('{}')
    })
    assert.ok(presets.includes('danger-full-access'), 'unsandboxed anydev worker uses danger-full-access')
  } finally {
    fs.rmSync(root, { recursive: true, force: true })
  }
})

test('runTicket refuses to start an anydev ticket when the environment is no longer running (never falls back to local)', async () => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'dsh-anydev-notrun-'))
  try {
    const remoteRepo = makeRepo(root, 'remote-notrun')
    const exec = fakeExecHost()
    const { ctx } = remoteCtx(exec)
    const anyCtx: any = ctx
    const originalGet = anyCtx.get.bind(anyCtx)
    anyCtx.get = (name: string) => {
      if (name === 'connection') {
        return {
          browserPeer: { kind: 'owner' },
          createSharedFetchHandler: () => ({
            fetch: async () =>
              new Response(
                JSON.stringify({
                  ok: true,
                  value: { found: true, auth: 'authenticated', envId: 'e1', status: 'stopped', execHandle: 'anydev-test', execHost: false }
                }),
                { status: 200 }
              )
          })
        }
      }
      return originalGet(name)
    }
    const config = {
      ticketsEnabled: true,
      writeEnabled: true,
      agentWrites: true,
      allowRepos: ['*'],
      ticketRepos: ['github:alice/demo'],
      localRoots: [root]
    }
    const { ticket } = await createTicket(ctx, config, {
      platform: 'github',
      project: 'alice/demo',
      title: 'stopped env',
      instruction: 'fix',
      execution: { backend: 'anydev', envId: 'e1', execHandle: 'anydev-test', cwd: remoteRepo }
    })
    assert.match(String(ticket.executionWarning), /stopped/)
    await runTicket(ctx, config, ticket.id, {
      loadAccounts: async () => [{ platform: 'github', token: 't' }],
      fetchImpl: async () => new Response('{}')
    })
    const after = await (await import('../../src/host/services/tickets.ts')).getTicket(ctx, config, ticket.id)
    assert.equal(after.state, 'failed')
    assert.match(String(after.error), /stopped, not running/)
  } finally {
    fs.rmSync(root, { recursive: true, force: true })
  }
})

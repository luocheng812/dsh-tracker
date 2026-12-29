/** Planner agent: per-project planner session, prompt shape, submitPlan. */
import { test } from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'

const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'dsh-tracker-planner-'))
const { plannerPrompt, ensurePlanner, submitPlan, readPlanners } = await import('../../src/host/services/planner.ts')

function fakeCtl() {
  const sessions = new Map<string, any>()
  const prompts: any[] = []
  return {
    prompts,
    sessions,
    async create(req: any) {
      sessions.set(req.sessionId, { cwd: req.cwd })
      return { sessionId: req.sessionId }
    },
    async resolveAgent(id: string) {
      if (!sessions.has(id)) throw new Error('not found')
      return { agent: { id, session: { seq: 0 } } }
    },
    async prompt(req: any) {
      prompts.push(req)
      return { accepted: true }
    }
  }
}

test('plannerPrompt lists requirement and targets', () => {
  const p = plannerPrompt({ requirement: 'add feature X', targets: [{ platform: 'github', project: 'alice/demo' }] })
  assert.match(p, /add feature X/)
  assert.match(p, /github:alice\/demo/)
  assert.match(p, /ticket_create/)
})

test('ensurePlanner creates one planner session per project and reuses it', async () => {
  const ctl = fakeCtl()
  const ctx = { __stateDir: dir, get: (name: string) => (name === 'sessionController' ? ctl : undefined) }
  const config = { ticketsEnabled: true }
  const a = await ensurePlanner(ctx, config, 'github:alice/demo')
  const b = await ensurePlanner(ctx, config, 'github:alice/demo')
  const c = await ensurePlanner(ctx, config, 'github:alice/other')
  assert.equal(a, b)
  assert.notEqual(a, c)
  const planners = await readPlanners(ctx, config)
  assert.equal(Object.keys(planners).length, 2)
})

test('submitPlan queues the planner prompt and returns ids', async () => {
  const ctl = fakeCtl()
  const ctx = { __stateDir: dir, get: (name: string) => (name === 'sessionController' ? ctl : undefined) }
  const config = { ticketsEnabled: true }
  const res = await submitPlan(ctx, config, { requirement: 'do X', targets: [{ platform: 'github', project: 'alice/demo' }] })
  assert.match(res.plannerSessionId, /^session-planner-/)
  assert.equal(ctl.prompts.length, 1)
  assert.equal(ctl.prompts[0].sessionId, res.plannerSessionId)
  assert.match(String(ctl.prompts[0].content[0].text), /do X/)
  await assert.rejects(() => submitPlan(ctx, config, { requirement: '  ' }), /requirement text is required/)
})

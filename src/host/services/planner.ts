/**
 * Planning agent: a dedicated DSH session per project (platform:project) that turns a requirement
 * into concrete tracker tickets. The planner is a normal session (with the tracker tool) whose
 * prompt asks it to break the requirement down and call tracker ticket_create — one ticket per
 * target repo/task. Sessions are persisted per project in <stateDir>/planners.json so different
 * projects use different planners.
 */
import { promises as fs } from 'node:fs'
import path from 'node:path'
import { randomUUID } from 'node:crypto'
import { PlatformError } from '../platforms/errors.ts'
import { stateDir } from './governance.ts'
import { ticketPolicy } from '../domain/ticket-policy.ts'

export interface PlannerSession {
  sessionId: string
  cwd: string
  createdAt: string
  updatedAt: string
}

function plannersFile(ctx: any, config: any): string {
  return path.join(stateDir(ctx, config), 'planners.json')
}

export async function readPlanners(ctx: any, config: any = {}): Promise<Record<string, PlannerSession>> {
  try {
    const raw = await fs.readFile(plannersFile(ctx, config), 'utf8')
    const parsed = JSON.parse(raw)
    return parsed && typeof parsed === 'object' ? parsed : {}
  } catch {
    return {}
  }
}

async function writePlanners(ctx: any, config: any, next: Record<string, PlannerSession>): Promise<void> {
  await fs.mkdir(stateDir(ctx, config), { recursive: true })
  await fs.writeFile(plannersFile(ctx, config), JSON.stringify(next, null, 2))
}

function ctrl(ctx: any): any {
  try {
    return typeof ctx?.get === 'function' ? ctx.get('sessionController') : ctx?.sessionController
  } catch {
    return undefined
  }
}

/** The planner prompt for one requirement + its target repos. */
export function plannerPrompt(input: {
  requirement: string
  targets: Array<{ platform: string; project: string }>
  baseBranch?: string
  epicId?: string
  epicSummary?: string
}): string {
  const targets = input.targets.map((t) => '- ' + t.platform + ':' + t.project).join('\n')
  return [
    '# Planning task',
    '',
    'Break the following requirement into concrete tracker tickets, then create them with the tracker tool (action="ticket_create").',
    'You are the planning agent: you do NOT edit code. You only produce well-scoped tickets.',
    '',
    '## Requirement',
    input.requirement,
    '',
    '## Target repositories',
    targets || '- (none specified; choose from the requirement)',
    '',
    ...(input.epicId
      ? [
          '## Parent epic',
          'Every ticket_create call MUST include parent: "' + input.epicId + '" so the requirement is grouped under this epic.',
          ''
        ]
      : []),
    '',
    '## Rules',
    '1. Prefer one ticket per target repo when the change spans repos; for a single-repo requirement, one ticket per independent task.',
    '2. Each ticket_create call must include platform, project, title, body (the concrete instruction: what to change, acceptance criteria), and dir (an absolute local path inside localRoots when the repo is local).',
    '3. Do not run ticket_run yourself and do not execute any code changes. Just create the tickets (queued), then reply with a short list of created ticket ids and why each exists.',
    '4. If a target repo is not writable/allowlisted, say so instead of retrying endlessly.',
    '5. Keep tickets small enough for one worker session.',
    '6. If one ticket must finish before another starts (e.g. a shared API change before a frontend change), pass dependsOn: [ticketId, ...] when creating the later ticket. Dependencies are enforced by the queue pump (a ticket auto-starts only when all its dependencies are done).',
    ''
  ].join('\n')
}

/**
 * Ensure a planner session for one project key exists. Different projects get different planner
 * sessions (a planner is reused when still resolvable).
 */
export async function ensurePlanner(ctx: any, config: any, projectKey: string): Promise<string> {
  const controller = ctrl(ctx)
  if (!controller || typeof controller.create !== 'function') {
    throw new PlatformError('unavailable', 'DSH sessionController is unavailable; cannot start a planning agent')
  }
  const planners = await readPlanners(ctx, config)
  const existing = planners[projectKey]
  if (existing && typeof controller.resolveAgent === 'function') {
    try {
      const r = await controller.resolveAgent(existing.sessionId)
      if (r && r.agent) return existing.sessionId
    } catch {}
  }
  const cwd = path.join(stateDir(ctx, config), 'planners', projectKey.replace(/[^A-Za-z0-9_-]+/g, '_'))
  try {
    await fs.mkdir(cwd, { recursive: true })
  } catch {}
  const newId = 'session-planner-' + randomUUID().slice(0, 8)
  const policy = ticketPolicy(config)
  await controller.create({ sessionId: newId, cwd, agentPreset: policy.plannerPreset || policy.preset })
  const now = new Date().toISOString()
  planners[projectKey] = { sessionId: newId, cwd, createdAt: now, updatedAt: now }
  await writePlanners(ctx, config, planners)
  return newId
}

/**
 * Submit a requirement to the project's planner session. Returns the planner session id and
 * the requestId; the planner will create tickets asynchronously (the caller polls tickets).
 */
export async function submitPlan(
  ctx: any,
  config: any = {},
  input: { requirement?: string; targets?: Array<{ platform: string; project: string }>; epicId?: string } = {}
): Promise<{ plannerSessionId: string; requestId: string; targetCount: number; epicId?: string }> {
  const requirement = String(input.requirement ?? '')
    .trim()
    .slice(0, 8000)
  if (!requirement) throw new PlatformError('invalid', 'requirement text is required for ticket_plan')
  const targets = (Array.isArray(input.targets) ? input.targets : [])
    .filter((t) => t && t.platform && t.project)
    .map((t) => ({ platform: String(t.platform), project: String(t.project) }))
  const key = targets.length ? targets.map((t) => t.platform + ':' + t.project).join('+') : 'default'
  const plannerSessionId = await ensurePlanner(ctx, config, key)
  const controller = ctrl(ctx)
  const requestId = 'plan-' + Date.now()
  await controller.prompt(
    {
      requestId,
      sessionId: plannerSessionId,
      mode: 'queue',
      content: [{ type: 'text', text: plannerPrompt({ requirement, targets, epicId: input.epicId }) }]
    },
    new AbortController().signal
  )
  return { plannerSessionId, requestId, targetCount: targets.length, ...(input.epicId ? { epicId: input.epicId } : {}) }
}

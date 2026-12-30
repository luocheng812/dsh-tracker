/** Ticket-engine tool actions: durable tickets + per-ticket worker sessions (opt-in via ticketsEnabled). */
import { policyOf } from '../services/policy.ts'
import { runAsAgent, assertWritePolicy } from '../services/writegateway.ts'
import { createWriteGateway } from '../services/writegateway.ts'
import { startFlow } from '../services/flow-start.ts'
import { PlatformError } from '../platforms/errors.ts'
import { sendTicketMessage } from '../services/session-message.ts'
import { requestHelp, answerHelp } from '../services/tickets.ts'
import { readRouterState, ensureRouter } from '../services/router.ts'
import { refreshTicketPr } from '../services/pr-reflow.ts'
import { buildHealth } from '../services/health.ts'
import { buildAttentionInbox } from '../services/inbox.ts'
import {
  requireHumanAction,
  requireTicketWorker,
  requireAnswerer,
  requireCancelAllowed,
  resolveLeadTarget,
  requireOrchestratorOrHuman
} from '../services/caller.ts'
import { submitPlan } from '../services/planner.ts'
import { safeBaseRef } from '../domain/ticket-policy.ts'
import { loadFlow } from '../domain/flows.ts'
import { buildRegistry } from '../services/policy.ts'
import { resolveAccountsWithCli } from '../services/config.ts'
import {
  ticketPolicy,
  ticketRepoList,
  unmetDependencies,
  reworkTicket,
  createEpic,
  listEpics,
  epicProgress,
  listTickets,
  getTicket,
  createTicket,
  cancelTicket,
  retryTicket,
  queueTicketRun,
  pollTicketRepo,
  pollTicketTriggers,
  runningTicket,
  needsApproval,
  approveTicket,
  archiveTicketSessions
} from '../services/tickets.ts'

/** Ticket-engine tool actions: run through the same HTTP routes as the UI. */
async function requireTicketAction(ctx: any, config: any, exec: any, action: string): Promise<void> {
  if (
    [
      'ticket_create',
      'ticket_run',
      'ticket_message',
      'ticket_retry',
      'ticket_rework',
      'ticket_refresh',
      'ticket_poll',
      'flow_start',
      'ticket_epic'
    ].includes(action)
  ) {
    return requireOrchestratorOrHuman(ctx, config, exec, action)
  }
  return requireHumanAction(ctx, config, exec, action)
}

export async function runTrackerTickets(
  action: string,
  args: any,
  exec: any,
  { ctx, config = {}, loadAccounts, fetchImpl = globalThis.fetch }: any
): Promise<string> {
  const policy = ticketPolicy(config)
  const gov = policyOf(config)
  if (action === 'ticket_sessions_archive') {
    await requireHumanAction(ctx, config, exec, 'ticket_sessions_archive')
    if (!gov.agentWrites) {
      throw new PlatformError(
        'forbidden',
        'agent writes are disabled: set agentWrites=true to archive ticket sessions from the tracker tool'
      )
    }
    const value = await archiveTicketSessions(ctx, config, { dryRun: args?.dryRun === true })
    const lines = [
      '# 历史工单会话归档',
      '',
      value.dryRun ? '（dryRun：只列出，未执行）' : '已执行（仅本地状态，不写远端）',
      '会话总数: ' + value.total,
      value.executed ? '归档成功: ' + value.archived + ' · 失败: ' + value.failed : '',
      ''
    ]
    for (const id of value.ids ?? value.results.map((r: any) => r.sessionId))
      lines.push(
        '- ' + id + (value.executed ? (value.results.find((r: any) => r.sessionId === id)?.archived ? ' · archived' : ' · failed') : '')
      )
    if (!(value.ids ?? value.results).length) lines.push('(无)')
    return lines.filter(Boolean).join('\n')
  }

  if (action === 'tickets') {
    const value = await listTickets(ctx, config, { state: String(args.state ?? ''), limit: args.limit })
    const lines = [
      '# 工单队列',
      '',
      '工单引擎: ' +
        (policy.enabled ? '已开启' : '关闭（ticketsEnabled=false）') +
        ' · autoPr: ' +
        (policy.autoPr ? 'on' : 'off') +
        ' · 正在运行: ' +
        (runningTicket() ?? '无'),
      '',
      '共 ' + value.total + ' 张'
    ]
    for (const t of value.items) {
      lines.push(
        '- ' +
          t.id +
          ' [' +
          t.state +
          '] ' +
          t.trigger +
          ' · ' +
          t.platform +
          ':' +
          t.project +
          (t.number ? ' #' + t.number : '') +
          ' · ' +
          t.title +
          (t.error ? ' · error: ' + String(t.error).slice(0, 100) : '')
      )
    }
    if (!value.items.length) lines.push('(空)')
    return lines.join('\n')
  }
  if (action === 'ticket') {
    const id = String(args.ticketId ?? '')
    if (!id) throw new PlatformError('invalid', 'ticketId is required for action=ticket')
    const t = await getTicket(ctx, config, id)
    const lines = [
      '# 工单 ' + t.id,
      '',
      '- 状态: ' + t.state,
      '- 来源: ' + t.trigger + ' · ' + t.platform + ':' + t.project + (t.number ? ' #' + t.number : ''),
      '- 标题: ' + t.title,
      t.state === 'queued' && t.requiresApproval && t.approved !== true
        ? '- 待确认: 这条 @提及 工单来自外部评论，需人工确认后 ticket_run 才会启动 worker'
        : '',
      t.workerSandbox ? '- Worker 沙箱: ' + t.workerSandbox : '',
      t.issueUrl ? '- Issue: ' + t.issueUrl : '',
      t.sessionId ? '- Worker 会话: ' + t.sessionId : '',
      t.execution
        ? '- 执行位置: ' +
          (t.execution.backend === 'anydev'
            ? 'anydev' +
              (t.execution.envId ? ' · ' + t.execution.envId : '') +
              (t.execution.execHandle ? ' · ' + t.execution.execHandle : '') +
              (t.execution.envStatus ? ' · 环境状态: ' + t.execution.envStatus : '') +
              (t.execution.expectedStopTime ? ' · 休眠时间: ' + t.execution.expectedStopTime : '')
            : 'local')
        : '',
      t.executionWarning ? '- 执行提醒: ' + t.executionWarning : '',
      t.execution && t.execution.baseBranch ? '- 基线分支: ' + t.execution.baseBranch : '',
      Array.isArray(t.dependsOn) && t.dependsOn.length ? '- 依赖: ' + t.dependsOn.join(', ') : '',
      t.help
        ? '- 求助: [' +
          (t.help.status || '') +
          '] ' +
          (t.help.question || '') +
          (t.help.blocking ? '（阻塞）' : '') +
          (t.help.answer && t.help.answer.text ? ' → 已答: ' + String(t.help.answer.text).slice(0, 200) : '')
        : '',
      t.worktree && t.worktree.branch ? '- 分支: ' + t.worktree.branch + '（' + t.worktree.path + '）' : '',
      t.prNumber ? '- PR: #' + t.prNumber + ' ' + (t.prUrl ?? '') : '',
      t.verification
        ? '- 验收: ' +
          (t.verification.ok ? '通过' : '失败') +
          ' · ' +
          t.verification.command +
          (t.verification.ok ? '' : ' · ' + String(t.verification.reason ?? '') + ' · ' + String(t.verification.output ?? '').slice(0, 300))
        : '',
      t.error ? '- 错误: ' + t.error : '',
      t.warning ? '- 提醒: ' + t.warning : ''
    ]
    const clean = lines.filter(Boolean)
    if (t.summary) clean.push('', '## Worker 总结', '', String(t.summary).slice(0, 4000))
    if (t.history && t.history.length) {
      clean.push('', '## 历史')
      for (const h of t.history.slice(-20)) clean.push('- ' + h.at.slice(0, 19).replace('T', ' ') + ' [' + h.state + '] ' + h.note)
    }
    return clean.join('\n')
  }
  if (action === 'flow') return runFlowRead(args, { ctx, config, loadAccounts, fetchImpl })
  if (!policy.enabled)
    throw new PlatformError(
      'forbidden',
      'ticket engine is disabled: set ticketsEnabled=true in the dsh-tracker config (DSH 设置 → 项目追踪 → 工单引擎)'
    )
  const isDry = args.dryRun === true || gov.dryRun === true
  // Stopping a worker is a safety action: ticket_cancel is NOT behind agentWrites / writeEnabled.
  if (action === 'ticket_cancel') {
    const id = String(args.ticketId ?? '')
    if (!id) throw new PlatformError('invalid', 'ticketId is required for action=ticket_cancel')
    await requireCancelAllowed(ctx, config, exec, id)
    const current = await getTicket(ctx, config, id)
    if (isDry) {
      return (
        '# ticket_cancel · dry-run（未改变工单状态）\n\n- ticketId: ' +
        id +
        '\n- state: ' +
        current.state +
        '\n- 去掉 dryRun 后才会真正取消'
      )
    }
    const t = await cancelTicket(ctx, config, id)
    return '# ticket_cancel · ' + t.id + '\n\n- state: ' + t.state
  }
  // Every other ticket-mutating action is an agent write: agentWrites on top of the same gate the HTTP routes use.
  if (!gov.agentWrites) {
    throw new PlatformError(
      'forbidden',
      'agent writes are disabled: set agentWrites=true in the dsh-tracker config (DSH 设置 → 项目追踪 → 允许 DSH agent 通过 tracker 写操作) to let the agent create/run/retry/poll tickets. Until then use read ticket actions only, or ask the user to act in the Project tracker UI.'
    )
  }
  if (action === 'flow_start') {
    await requireTicketAction(ctx, config, exec, action)
    const number = String(args.number ?? '')
    if (!/^\d+$/.test(number)) throw new PlatformError('invalid', 'number (issue number) is required for flow_start')
    if (args.baseRef !== undefined && args.baseRef !== null && args.baseRef !== '' && !safeBaseRef(args.baseRef)) {
      throw new PlatformError('invalid', 'baseRef must be a plain branch/remote ref like origin/main')
    }
    const actor = { agent: exec?.agent?.id ? String(exec.agent.id) : undefined, callId: exec?.callId ? String(exec.callId) : undefined }
    const policy = policyOf(config)
    const gateway = createWriteGateway({ ctx, config, policy })
    const registry = async () =>
      buildRegistry(await (loadAccounts ? loadAccounts() : resolveAccountsWithCli(ctx, config)), policy, { fetchImpl })
    const value = await runAsAgent(actor, () =>
      startFlow(
        { ctx, config, registry, gateway, audit: gateway.audit },
        {
          platform: args.platform,
          project: args.project,
          number,
          dir: args.dir,
          baseRef: args.baseRef,
          run: args.run === true,
          ...(isDry ? { dryRun: true } : {})
        }
      )
    )
    if (value?.dryRun === true) {
      return '# flow_start · dry-run（未写队列，未启动 worker）\n\n```json\n' + JSON.stringify(value.plan, null, 2) + '\n```'
    }
    const flow = value.flow
    return [
      '# flow_start · ' + (value.replayed ? '已存在（同一 issue 的 flow 已去重）' : '已创建并排队'),
      '',
      '- ticketId: ' + value.ticketId,
      '- issue: ' + flow.platform + ':' + flow.project + ' #' + flow.number + ' · ' + flow.title,
      '- stage: ' + flow.stage + (value.started ? ' · worker 已开始（后台）' : ' · 待 ticket_run 启动 worker'),
      '- 去重键: flow:<platform>:<project>#<number>',
      '',
      '## 下一步',
      ...flow.nextSteps.map((x: string) => '- ' + x),
      '',
      '用 flow(ticketId) 看实时阶段（issue / 分支 / worktree / 会话 / PR / readiness / timeline）。'
    ].join('\n')
  }
  if (action === 'ticket_create') {
    await requireTicketAction(ctx, config, exec, action)
    assertWritePolicy(gov, String(args.platform ?? ''), String(args.project ?? ''))
    if (args.baseRef !== undefined && args.baseRef !== null && args.baseRef !== '' && !safeBaseRef(args.baseRef)) {
      throw new PlatformError('invalid', 'baseRef must be a plain branch/remote ref like origin/main')
    }
    const created = await createTicket(ctx, config, {
      platform: args.platform,
      project: args.project,
      title: args.title,
      instruction: args.body ?? args.instruction ?? '',
      number: args.number,
      dir: args.dir,
      baseRef: args.baseRef,
      trigger: 'manual',
      issueUrl: args.issueUrl ?? '',
      execution: args.execution,
      dependsOn: args.dependsOn,
      ...(args.parent ? { parent: args.parent } : {}),
      ...(args.priority !== undefined ? { priority: args.priority } : {}),
      dryRun: isDry
    })
    if (created.dryRun === true) {
      return (
        '# ticket_create · dry-run（未写入队列，未启动 worker）' +
        '\n\n- state: plan' +
        '\n- ' +
        created.plan.platform +
        ':' +
        created.plan.project +
        (created.plan.number ? ' #' + created.plan.number : '') +
        ' · ' +
        created.plan.title +
        (args.run === true ? '\n- run=true 在 dry-run 下被忽略；去掉 dryRun 才会真正建单' : '') +
        '\n- 去掉 dryRun 后才会真正创建工单'
      )
    }
    const { ticket, replayed } = created
    let started = false
    if (!replayed && args.run === true && ticket.state === 'queued') {
      started = queueTicketRun(ctx, config, ticket.id).scheduled === true
    }
    return (
      '# ticket_create · ' +
      (replayed ? '已存在（重复触发已去重）' : '已创建') +
      '\n\n- ticketId: ' +
      ticket.id +
      '\n- state: ' +
      ticket.state +
      '\n- ' +
      ticket.platform +
      ':' +
      ticket.project +
      (ticket.number ? ' #' + ticket.number : '') +
      ' · ' +
      ticket.title +
      (started ? '\n- 后台 worker 已排队；用 ticket(ticketId) 查看结果' : '\n- 用 ticket_run(ticketId) 启动 worker')
    )
  }
  if (action === 'ticket_run') {
    await requireTicketAction(ctx, config, exec, action)
    const id = String(args.ticketId ?? '')
    if (!id) throw new PlatformError('invalid', 'ticketId is required for action=ticket_run')
    const t = await getTicket(ctx, config, id)
    assertWritePolicy(gov, String(t.platform ?? ''), String(t.project ?? ''))
    if (t.state !== 'queued') throw new PlatformError('conflict', 'ticket ' + id + ' is ' + t.state + ', not queued')
    if (args.force !== true) {
      const unmet = await unmetDependencies(ctx, config, id)
      if (unmet.length)
        throw new PlatformError(
          'conflict',
          'ticket ' + id + ' depends on incomplete ticket(s): ' + unmet.join(', ') + ' (use force: true to run anyway)'
        )
    }
    if (isDry) {
      return (
        '# ticket_run · dry-run（未启动 worker）\n\n- ticketId: ' +
        id +
        '\n- state: ' +
        t.state +
        (needsApproval(t) ? '\n- requiresApproval: true（mention 触发；调用 ticket_run 即视为确认）' : '') +
        '\n- 去掉 dryRun 后才会真正运行'
      )
    }
    // ticket_run is the explicit approval step for a mention-triggered ticket.
    if (needsApproval(t)) await approveTicket(ctx, config, id)
    const scheduling = queueTicketRun(ctx, config, id)
    return (
      '# ticket_run · 已排队\n\n- ticketId: ' +
      id +
      '\n- scheduled: ' +
      (scheduling.scheduled === true ? 'true (已接受进入后台执行；结果以工单状态为准)' : 'false') +
      '\n- worker 会在后台的独立 DSH 会话 + git worktree 中执行；用 ticket(ticketId) 或 tickets 查看状态。\n- 可随时用 ticket_cancel(ticketId) 取消。'
    )
  }
  if (action === 'ticket_plan') {
    await requireTicketAction(ctx, config, exec, action)
    const requirement = String(args.requirement ?? args.body ?? args.message ?? '').trim()
    if (!requirement) throw new PlatformError('invalid', 'requirement is required for action=ticket_plan')
    const targets = Array.isArray(args.targets) ? args.targets : []
    for (const target of targets) assertWritePolicy(gov, String(target?.platform ?? ''), String(target?.project ?? ''))
    if (isDry) {
      return '# ticket_plan · dry-run（未启动规划）\n\n- requirement: ' + requirement.slice(0, 200) + '\n- targets: ' + targets.length
    }
    let epicId: string | undefined = args.epicId ? String(args.epicId) : undefined
    if (epicId) {
      const existing = await epicProgress(ctx, config, epicId)
      if (!existing) throw new PlatformError('not_found', 'epic not found: ' + epicId)
    } else {
      const epic = await createEpic(ctx, config, { title: args.title || requirement.slice(0, 60), requirement, targets })
      epicId = epic.id
    }
    const result = await submitPlan(ctx, config, { requirement, targets, epicId })
    return (
      '# ticket_plan · 已提交规划\n\n- plannerSessionId: ' +
      result.plannerSessionId +
      '\n- requestId: ' +
      result.requestId +
      '\n- targetCount: ' +
      result.targetCount +
      '\n- epicId: ' +
      epicId +
      '\n- 规划 agent 会把需求拆成 ticket 并创建（带 parent 归属该 epic）；用 ticket_epic 查看进度。'
    )
  }
  if (action === 'ticket_help') {
    const id = String(args.ticketId ?? '')
    if (!id) throw new PlatformError('invalid', 'ticketId is required for action=ticket_help')
    await requireTicketWorker(ctx, config, exec, id)
    const t = await getTicket(ctx, config, id)
    assertWritePolicy(gov, String(t.platform ?? ''), String(t.project ?? ''))
    if (isDry) {
      return '# ticket_help · dry-run（未记录求助）\n\n- ticketId: ' + id + '\n- state: ' + t.state + '\n- 去掉 dryRun 后才会记录求助'
    }
    const result = await requestHelp(ctx, config, id, {
      question: args.question,
      options: args.options,
      blocking: args.blocking,
      context: args.context
    })
    return (
      '# ticket_help · 已记录\n\n- ticketId: ' +
      id +
      '\n- state: ' +
      (result.ticket?.state ?? '') +
      '\n- routed: ' +
      (result.routed ? 'true → router ' + (result.routerSessionId ?? '') : 'false' + (result.error ? ' (' + result.error + ')' : '')) +
      '\n- 已进入等待：用 ticket_answer(ticketId, answer) 回答，或由 Router 自动回答。'
    )
  }
  if (action === 'ticket_answer') {
    const id = String(args.ticketId ?? '')
    if (!id) throw new PlatformError('invalid', 'ticketId is required for action=ticket_answer')
    await requireAnswerer(ctx, config, exec)
    const t = await getTicket(ctx, config, id)
    assertWritePolicy(gov, String(t.platform ?? ''), String(t.project ?? ''))
    if (isDry) {
      return '# ticket_answer · dry-run（未回答）\n\n- ticketId: ' + id + '\n- state: ' + t.state + '\n- 去掉 dryRun 后才会回答'
    }
    const result = await answerHelp(ctx, config, id, String(args.answer ?? args.message ?? ''), { by: args.by ? String(args.by) : 'agent' })
    return (
      '# ticket_answer · 已记录并注入\n\n- ticketId: ' +
      id +
      '\n- state: ' +
      (result.ticket?.state ?? '') +
      '\n- 答案会在 worker 的下一输入边界生效。'
    )
  }
  if (action === 'ticket_router') {
    // Lazy creation: reading Router info ensures the session exists when enabled.
    if (policy.router.enabled && !policy.router.sessionId) {
      try {
        await ensureRouter(ctx, config)
      } catch {}
    }
    const state = await readRouterState(ctx, config)
    const lead = await resolveLeadTarget(ctx, config)
    return (
      '# ticket_router' +
      '\n\n- enabled: ' +
      (policy.router.enabled ? 'true' : 'false') +
      '\n- sessionId: ' +
      (policy.router.sessionId || state?.sessionId || '（未创建）') +
      '\n- leadSessionId: ' +
      (policy.router.leadSessionId || '（未配置）') +
      '\n- cwd: ' +
      (state?.cwd || policy.router.cwd || '（默认）') +
      (state?.previousSessionId ? '\n- 旧 Router 会话已被替换: ' + state.previousSessionId + '（' + (state.replacedAt || '') + '）' : '') +
      (policy.router.leadSessionId ? '' : '\n- 未配置 ticketLeadSessionId：Router 升级给人会失败，只记录') +
      (lead.configured && !lead.resolvable ? '\n- 警告：lead 会话当前不可解析（' + (lead.reason || 'unknown') + '）；升级会失败' : '')
    )
  }
  if (action === 'ticket_message') {
    await requireTicketAction(ctx, config, exec, action)
    const id = String(args.ticketId ?? '')
    if (!id) throw new PlatformError('invalid', 'ticketId is required for action=ticket_message')
    const t = await getTicket(ctx, config, id)
    assertWritePolicy(gov, String(t.platform ?? ''), String(t.project ?? ''))
    if (isDry) {
      return '# ticket_message · dry-run（未发送 steer）\n\n- ticketId: ' + id + '\n- state: ' + t.state + '\n- 去掉 dryRun 后才会真正发送'
    }
    const result = await sendTicketMessage(ctx, config, id, String(args.message ?? ''), {
      requestId: args.requestId ? String(args.requestId) : undefined
    })
    return (
      '# ticket_message · steer 已入队\n\n- ticketId: ' +
      result.ticketId +
      '\n- sessionId: ' +
      result.sessionId +
      '\n- messageId: ' +
      result.messageId +
      '\n- accepted: ' +
      (result.accepted ? 'true' : 'false') +
      '\n- 仅表示进入目标 inbox；不保证已被读取或回复；不打断当前工具执行。'
    )
  }
  if (action === 'ticket_retry') {
    await requireTicketAction(ctx, config, exec, action)
    const id = String(args.ticketId ?? '')
    if (!id) throw new PlatformError('invalid', 'ticketId is required for action=ticket_retry')
    const current = await getTicket(ctx, config, id)
    assertWritePolicy(gov, String(current.platform ?? ''), String(current.project ?? ''))
    if (isDry) {
      return '# ticket_retry · dry-run（未重新入队）\n\n- ticketId: ' + id + '\n- state: ' + current.state + '\n- 去掉 dryRun 后才会重试'
    }
    const t = await retryTicket(ctx, config, id)
    let started = false
    if (args.run === true) {
      // retry run=true is also an explicit approval for a mention ticket.
      if (needsApproval(t)) await approveTicket(ctx, config, t.id)
      started = queueTicketRun(ctx, config, t.id).scheduled === true
    }
    return (
      '# ticket_retry · ' +
      t.id +
      '\n\n- state: ' +
      t.state +
      (started ? '\n- 后台 worker 已排队' : '\n- 用 ticket_run(ticketId) 启动 worker')
    )
  }
  if (action === 'ticket_poll') {
    await requireTicketAction(ctx, config, exec, action)
    if (args.platform && args.project) {
      assertWritePolicy(gov, String(args.platform), String(args.project))
    } else {
      for (const repo of ticketRepoList(config)) assertWritePolicy(gov, repo.platform, repo.project)
    }
    if (isDry) {
      return (
        '# ticket_poll · dry-run（未扫描、未入队）\n\n- target: ' +
        (args.platform || args.project ? String(args.platform ?? '') + ':' + String(args.project ?? '') : '所有 ticketRepos') +
        '\n- 去掉 dryRun 后才会真正扫描触发'
      )
    }
    const result: any =
      args.platform && args.project
        ? await pollTicketRepo(ctx, config, { platform: String(args.platform), project: String(args.project) })
        : await pollTicketTriggers(ctx, config)
    let tickets: string[] = []
    if (Array.isArray(result.repos)) {
      for (const repo of result.repos) if (repo.tickets) tickets.push(...repo.tickets)
    } else if (result.tickets) tickets = result.tickets
    if (args.run === true) for (const id of tickets) queueTicketRun(ctx, config, id)
    return (
      '# ticket_poll\n\n- 新入队: ' +
      (tickets.length || result.created || 0) +
      (tickets.length ? '\n' + tickets.map((id) => '- ' + id).join('\n') : '') +
      (args.run === true && tickets.length ? '\n- 后台 worker 已排队' : '') +
      '\n\n' +
      JSON.stringify(result, null, 2).slice(0, 3000)
    )
  }
  if (action === 'ticket_rework') {
    await requireTicketAction(ctx, config, exec, action)
    const id = String(args.ticketId ?? '')
    if (!id) throw new PlatformError('invalid', 'ticketId is required for action=ticket_rework')
    const current = await getTicket(ctx, config, id)
    assertWritePolicy(gov, String(current.platform ?? ''), String(current.project ?? ''))
    if (isDry) return '# ticket_rework · dry-run（未重新入队）\n\n- ticketId: ' + id + '\n- state: ' + current.state
    const t = await reworkTicket(ctx, config, id, { reason: args.reason ? String(args.reason) : '' })
    let started = false
    if (args.run === true) started = queueTicketRun(ctx, config, t.id).scheduled === true
    return (
      '# ticket_rework · ' +
      t.id +
      '\n\n- state: ' +
      t.state +
      '\n- 将在原 worktree/分支上继续；' +
      (started ? '后台 worker 已排队' : '用 ticket_run(ticketId) 启动 worker')
    )
  }
  if (action === 'ticket_epic') {
    if (args.requirement) {
      await requireTicketAction(ctx, config, exec, action)
      if (Array.isArray(args.targets)) {
        for (const target of args.targets) assertWritePolicy(gov, String(target?.platform ?? ''), String(target?.project ?? ''))
      } else if (!gov.writeEnabled) {
        throw new PlatformError('forbidden', 'writes are disabled: set writeEnabled=true in the plugin config')
      }
      const created = await createEpic(ctx, config, { title: args.title, requirement: String(args.requirement), targets: args.targets })
      return '# epic · 已创建\n\n- epicId: ' + created.id + '\n- title: ' + created.title
    }
    const id = String(args.epicId ?? '')
    if (id) {
      const progress = await epicProgress(ctx, config, id)
      if (!progress) throw new PlatformError('not_found', 'epic not found: ' + id)
      return (
        '# epic ' +
        id +
        ' · ' +
        progress.epic.title +
        '\n\n- total: ' +
        progress.total +
        ' · done: ' +
        progress.done +
        ' · failed: ' +
        progress.failed +
        ' · running: ' +
        progress.running +
        ' · waiting_input: ' +
        progress.waitingInput +
        ' · queued: ' +
        progress.queued +
        (progress.children.length ? '\n' + progress.children.map((c: any) => '- ' + c.id + ' [' + c.state + '] ' + c.title).join('\n') : '')
      )
    }
    const epics = await listEpics(ctx, config)
    if (!epics.length) return '# epics\n\n(空)'
    return '# epics\n\n' + epics.map((e: any) => '- ' + e.id + ' · ' + e.title).join('\n')
  }
  if (action === 'ticket_refresh') {
    await requireTicketAction(ctx, config, exec, action)
    const id = String(args.ticketId ?? '')
    if (!id) throw new PlatformError('invalid', 'ticketId is required for action=ticket_refresh')
    const current = await getTicket(ctx, config, id)
    assertWritePolicy(gov, String(current.platform ?? ''), String(current.project ?? ''))
    if (isDry) return '# ticket_refresh · dry-run（未刷新）\n\n- ticketId: ' + id
    const res = await refreshTicketPr(ctx, config, id, { loadAccounts, fetchImpl })
    return (
      '# ticket_refresh · ' +
      id +
      '\n\n- stage: ' +
      res.stage +
      '\n- stale: ' +
      (res.stale ? 'true' : 'false') +
      '\n- changed: ' +
      (res.changed ? 'true' : 'false')
    )
  }
  if (action === 'ticket_health') {
    const report = await buildHealth(ctx, config)
    return (
      '# ticket_health\n\n- enabled: ' +
      (report.enabled ? 'true' : 'false') +
      '\n- instanceId: ' +
      report.instanceId +
      ' · lease: ' +
      report.leaseOwner +
      ' · stateDirWritable: ' +
      report.stateDirWritable +
      '\n- tickets: ' +
      report.total +
      ' · running: ' +
      (report.running.join(', ') || 'none') +
      '\n- stuck: ' +
      (report.stuck.length ? report.stuck.map((x: any) => x.id + ' (' + x.reason + ')').join('; ') : 'none') +
      '\n- warnings: ' +
      (report.warnings.length ? '\n' + report.warnings.map((w: string) => '- ' + w).join('\n') : 'none')
    )
  }
  if (action === 'ticket_inbox') {
    const inbox = await buildAttentionInbox(ctx, config)
    return (
      '# ticket_inbox\n\n- unread: ' +
      inbox.unread +
      ' · total: ' +
      inbox.items.length +
      (inbox.items.length
        ? '\n' + inbox.items.map((it: any) => '- [' + it.kind + '] ' + it.ticketId + ' · ' + it.title + ' — ' + it.detail).join('\n')
        : '\n(空)')
    )
  }
  throw new PlatformError('invalid', 'unknown ticket action: ' + action)
}

/** Read the minimal flow view: flow(ticketId) or flow(platform, project, number). Never writes. */
async function runFlowRead(args: any, { ctx, config = {}, loadAccounts, fetchImpl = globalThis.fetch }: any): Promise<string> {
  let ticket: any = null
  if (args.ticketId) ticket = await getTicket(ctx, config, String(args.ticketId))
  else {
    const platform = String(args.platform ?? '')
    const project = String(args.project ?? '')
    const number = String(args.number ?? '')
    if (!platform || !project || !number)
      throw new PlatformError('invalid', 'flow needs ticketId, or platform + project + number (the issue)')
    const listed = await listTickets(ctx, config, { limit: 500 })
    ticket = listed.items.find((t: any) => t.platform === platform && t.project === project && String(t.number ?? '') === number) ?? null
  }
  if (!ticket) return '# flow\n\n没有对应的工单/flow。可先用 flow_start 从 open issue 开工（需要 ticketsEnabled + 写门）。'
  let adapter: any = null
  try {
    const accounts = await (loadAccounts ? loadAccounts() : resolveAccountsWithCli(ctx, config))
    adapter = buildRegistry(accounts, policyOf(config), { fetchImpl }).adapters.find((a) => a.platform === ticket.platform) ?? null
  } catch {}
  const flow = await loadFlow(adapter, ticket)
  const checks = ticket.checks && typeof ticket.checks === 'object' ? ticket.checks : null
  const checksState = String(checks?.state ?? '')
  // Stage (#7): while the PR is open and the CI wait gate has not settled (or failed/timed out),
  // surface a dedicated checks stage. Merge stays a human decision, never an automatic step.
  const derivedStage =
    checks && ticket.prNumber && ['pending', 'none'].includes(checksState)
      ? 'checks-waiting'
      : checks && ['failure', 'error', 'timeout', 'cancelled'].includes(checksState)
        ? 'checks-failed'
        : flow.stage
  const lines = [
    '# flow ' + (flow.ticketId ?? '') + ' · ' + derivedStage,
    '',
    '- issue: ' +
      (flow.number ? flow.platform + ':' + flow.project + ' #' + flow.number : '(none)') +
      (flow.issue?.state ? ' · ' + flow.issue.state : ''),
    '- title: ' + flow.title,
    '- ticket: ' + flow.state + ' · trigger ' + (flow.ticket.trigger ?? '?') + ' · attempts ' + (flow.ticket.attempts ?? 0),
    flow.branch ? '- branch: ' + flow.branch + (flow.worktree?.path ? ' · worktree ' + flow.worktree.path : '') : '',
    flow.sessionId ? '- session: ' + flow.sessionId : '',
    flow.ticket.verification
      ? '- verification: ' +
        (flow.ticket.verification.ok ? 'passed' : 'failed') +
        ' · ' +
        flow.ticket.verification.command +
        (flow.ticket.verification.ok ? '' : ' · ' + String(flow.ticket.verification.reason ?? ''))
      : '',
    flow.pr
      ? '- PR #' +
        flow.pr.number +
        ' · ' +
        (flow.pr.state ?? 'state unknown') +
        (flow.pr.isDraft ? ' (draft)' : '') +
        (flow.pr.mergeable != null ? ' · mergeable ' + flow.pr.mergeable : '')
      : '- PR: (none yet)',
    checks
      ? '- CI: ' +
        checksState +
        ' · ' +
        (Array.isArray(checks.checks) ? checks.checks.length : 0) +
        ' 项' +
        (checks.timedOut ? ' · timedOut' : '') +
        (checks.cancelled ? ' · cancelled' : '') +
        (checks.at ? ' · ' + String(checks.at).slice(0, 19).replace('T', ' ') : '') +
        (checks.error ? ' · ' + String(checks.error).slice(0, 200) : '')
      : '',
    checks && Array.isArray(checks.checks) && checks.checks.length
      ? '## CI 检查\n' +
        checks.checks
          .slice(0, 20)
          .map((c: any) => '- [' + String(c?.conclusion || c?.status || '?') + '] ' + String(c?.name ?? '') + (c?.url ? ' · ' + c.url : ''))
          .join('\n')
      : '',
    flow.readiness
      ? '- readiness: ' +
        (flow.readiness.ready ? (flow.readiness.uncertain ? 'no known blockers (unknowns present)' : 'ready (advisory)') : 'blocked') +
        (flow.readiness.blockers.length ? ' · blockers: ' + flow.readiness.blockers.join(', ') : '') +
        (flow.readiness.warnings.length ? ' · warnings: ' + flow.readiness.warnings.join(', ') : '')
      : '',
    flow.ticket.cleanup ? '- cleanup: ' + JSON.stringify(flow.ticket.cleanup) : '',
    flow.ticket.error ? '- error: ' + flow.ticket.error : '',
    flow.ticket.warning ? '- warning: ' + flow.ticket.warning : ''
  ].filter(Boolean)
  lines.push('', '## 下一步（建议，不自动执行）', ...flow.nextSteps.map((s: string) => '- ' + s))
  if (flow.timeline && flow.timeline.length)
    lines.push(
      '',
      '## Timeline',
      ...flow.timeline.map((h: any) => '- ' + String(h.at).slice(0, 19).replace('T', ' ') + ' [' + h.state + '] ' + h.note)
    )
  return lines.join('\n')
}

/**
 * dsh-tracker — Host half.
 *
 * Registers owner-authenticated HTTP routes on the DSH connection service, a `tracker` agent tool
 * (read actions; write actions only when writeEnabled and agentWrites are both explicitly enabled),
 * and a runtime skill. Reads GitHub, Gitee and Gongfeng through their REST APIs with tokens supplied
 * by the DSH credentials store; never prints a token and never writes unless writeEnabled is set.
 * All registrations are scoped to this plugin's effect and unwind on unload.
 */
import { installRoutes } from './routes/index.ts'
import { createTrackerTool } from './tools/index.ts'
import { registerTrackerSkill } from './services/skill.ts'
import { ticketPolicy, pollTicketTriggers, queueTicketRun, recoverTickets, pumpTickets } from './services/tickets.ts'
import { refreshAndAutoRework } from './services/pr-reflow.ts'
import { heartbeatInstanceLease, releaseInstanceLease } from './services/state-lease.ts'

export { Config } from './config.ts'

export const name = 'dsh-tracker'
export const inject = ['connection']

export function apply(ctx: any, config: any = {}): void {
  installRoutes(ctx, config ?? {})
  const cfg = config ?? {}
  const ticketCfg = ticketPolicy(cfg)
  // Background maintenance (60s): refresh open PR facts for settled tickets (read-only platform calls).
  if (ticketCfg.enabled && typeof ctx.effect === 'function') {
    ctx.effect(() => {
      const timer = setInterval(() => {
        void refreshAndAutoRework(ctx, cfg).catch(() => {})
      }, 60000)
      if (typeof timer.unref === 'function') timer.unref()
      return () => clearInterval(timer)
    }, 'dsh-tracker: pr reflow')
  }
  // Optional M2 ticket poller: only when enabled + ticketRepos configured; 60s cadence.
  if (ticketCfg.enabled && ticketCfg.repos.length && typeof ctx.effect === 'function') {
    ctx.effect(() => {
      const timer = setInterval(() => {
        void pollTicketTriggers(ctx, cfg)
          .then(async (result: any) => {
            if (!ticketCfg.autoRun) return
            for (const repo of result.repos ?? []) for (const id of repo.tickets ?? []) await queueTicketRun(ctx, cfg, id)
          })
          .catch(() => {})
      }, 60000)
      if (typeof timer.unref === 'function') timer.unref()
      return () => clearInterval(timer)
    }, 'dsh-tracker: ticket poller')
  }
  // M2 ticket engine ticker (15s): startup recovery once, then pump queued tickets when ticketAutoRun is on.
  if (ticketCfg.enabled && typeof ctx.effect === 'function') {
    ctx.effect(() => {
      let disposed = false
      const tick = () => {
        if (disposed) return
        void heartbeatInstanceLease(ctx, cfg).catch(() => {})
        void pumpTickets(ctx, cfg).catch(() => {})
      }
      void recoverTickets(ctx, cfg, { resume: cfg.ticketResumeOnRestart === true })
        .then((result: any) => {
          if (!disposed && Array.isArray(result?.recovered) && result.recovered.length > 0) tick()
        })
        .catch(() => {})
      const timer = setInterval(tick, 15000)
      if (typeof timer.unref === 'function') timer.unref()
      return () => {
        disposed = true
        clearInterval(timer)
        void releaseInstanceLease(ctx, cfg).catch(() => {})
      }
    }, 'dsh-tracker: ticket engine')
  }
  // The tool registry is optional: routes still work in a composition without agents.
  if (typeof ctx.inject === 'function') {
    ctx.inject(['tools'], (toolCtx: any) => {
      toolCtx.effect(() => {
        const dispose = toolCtx.tools.register(createTrackerTool(ctx, cfg))
        return () => {
          try {
            dispose?.()
          } catch {}
        }
      }, 'dsh-tracker: tool')
    })
    // Optional: teach agents how to use the tool through DSH's skill catalog.
    ctx.inject(['skills'], (skillCtx: any) => {
      skillCtx.effect(() => {
        const dispose = registerTrackerSkill(skillCtx.skills)
        return () => {
          try {
            dispose?.()
          } catch {}
        }
      }, 'dsh-tracker: skill')
    })
  }
}

export default { name, inject, apply }

/**
 * dsh-project-hub — Host half.
 *
 * Registers owner-authenticated HTTP routes on the DSH connection service, a `project_hub`
 * agent tool (read actions; write actions only when writeEnabled and agentWrites are both
 * explicitly enabled) and a runtime skill. The plugin reads GitHub and Gitee through their
 * REST APIs with tokens supplied by the DSH credentials store; it never prints a token and
 * never writes unless writeEnabled is explicitly set in the plugin config. All registrations
 * are scoped to this plugin's effect and unwind on unload.
 */
import { installRoutes } from './lib/routes.js'
import { createProjectHubTool } from './lib/tools.js'
import { registerProjectHubSkill } from './lib/skill.js'
import { ticketPolicy, pollTicketTriggers, queueTicketRun, recoverTickets, pumpTickets } from './lib/tickets.js'

export const name = 'dsh-project-hub'
export const inject = ['connection']

export function apply(ctx, config = {}) {
  installRoutes(ctx, config ?? {})
  // Optional M2 ticket poller: only when enabled + ticketRepos configured; 60s cadence.
  // When ticketAutoRun is also on, newly triggered tickets start their worker session right away.
  const ticketCfg = ticketPolicy(config ?? {})
  if (ticketCfg.enabled && ticketCfg.repos.length && typeof ctx.effect === 'function') {
    ctx.effect(() => {
      const timer = setInterval(() => {
        void pollTicketTriggers(ctx, config ?? {})
          .then(async (result) => {
            if (!ticketCfg.autoRun) return
            for (const repo of result.repos ?? []) for (const id of repo.tickets ?? []) await queueTicketRun(ctx, config ?? {}, id)
          })
          .catch(() => {})
      }, 60000)
      if (typeof timer.unref === 'function') timer.unref()
      return () => clearInterval(timer)
    }, 'dsh-project-hub: ticket poller')
  }
  // M2 ticket engine ticker (15s): startup recovery once, then pump queued tickets when ticketAutoRun is on.
  // ctx.effect unwinds it on unload; unref keeps the process free to exit.
  if (ticketCfg.enabled && typeof ctx.effect === 'function') {
    ctx.effect(() => {
      let disposed = false
      const tick = () => {
        if (disposed) return
        void pumpTickets(ctx, config ?? {}).catch(() => {})
      }
      void recoverTickets(ctx, config ?? {})
        .then((result) => {
          if (!disposed && Array.isArray(result?.recovered) && result.recovered.length > 0) tick()
        })
        .catch(() => {})
      const timer = setInterval(tick, 15000)
      if (typeof timer.unref === 'function') timer.unref()
      return () => {
        disposed = true
        clearInterval(timer)
      }
    }, 'dsh-project-hub: ticket engine')
  }
  // The tool registry is optional: routes still work in a composition without agents.
  if (typeof ctx.inject === 'function') {
    ctx.inject(['tools'], (toolCtx) => {
      toolCtx.effect(() => {
        const dispose = toolCtx.tools.register(createProjectHubTool(ctx, config ?? {}))
        return () => {
          try {
            dispose?.()
          } catch {}
        }
      }, 'dsh-project-hub: tool')
    })
    // Optional: teach agents how to use the tool through DSH's skill catalog.
    ctx.inject(['skills'], (skillCtx) => {
      skillCtx.effect(() => {
        const dispose = registerProjectHubSkill(skillCtx.skills)
        return () => {
          try {
            dispose?.()
          } catch {}
        }
      }, 'dsh-project-hub: skill')
    })
  }
}

export default { name, inject, apply }

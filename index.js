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

export const name = 'dsh-project-hub'
export const inject = ['connection']

export function apply(ctx, config = {}) {
  installRoutes(ctx, config ?? {})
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

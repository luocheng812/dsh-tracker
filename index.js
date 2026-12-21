/**
 * dsh-project-hub — Host half.
 *
 * Registers owner-authenticated HTTP routes on the DSH connection service. The
 * plugin reads GitHub and Gitee through their REST APIs with tokens supplied by
 * the DSH credentials store; it never prints a token and never writes unless
 * writeEnabled is explicitly set in the plugin config. All registrations are
 * scoped to this plugin's effect and unwind on unload.
 */
import { installRoutes } from './lib/routes.js'

export const name = 'dsh-project-hub'
export const inject = ['connection']

export function apply(ctx, config = {}) {
  installRoutes(ctx, config ?? {})
}

export default { name, inject, apply }

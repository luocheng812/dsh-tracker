/** Native Schemastery Config schema: DSH validates the profile row before `apply` runs. */
import z from '@deepseek-ai/schemastery'

/** Runtime plugin configuration (all fields optional; defaults live in services). */
export interface ConfigShape {
  writeEnabled?: boolean
  agentWrites?: boolean
  dryRun?: boolean
}

/** Unknown keys are preserved (schemastery objects merge them), so validation adds safety without deleting user config. */
export const Config = z.object({
  writeEnabled: z.boolean().default(false).description('Allow any remote write at all.'),
  agentWrites: z.boolean().default(false).description('Let the tracker agent tool use write actions.'),
  dryRun: z.boolean().default(false).description('Preview writes without executing them.')
})

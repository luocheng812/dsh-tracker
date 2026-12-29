/**
 * Remote job runner for a ticket whose execution backend is anydev.
 *
 * All file and process work runs through the DSH exec-host remote function API:
 * ctx.execHosts.define(fn, { result }) returns a runner; calling it with the execution-host
 * handle executes fn inside the daemon on the anydev machine with host.fs / host.exec, while
 * state, decisions and the agent loop stay local.
 */
import { PlatformError } from '../platforms/errors.ts'
import type { ResolvedExecution } from './execution-context.ts'

export interface RemoteCommandResult {
  exitCode: number
  stdout: string
  stderr: string
}

/** Minimal schema accepted by ExecHostRegistry.define's result validation (avoids a zod dependency here). */
function resultSchema<T>(check: (value: unknown) => value is T) {
  return {
    safeParse(value: unknown): { success: true; data: T } | { success: false; error: { message: string } } {
      return check(value) ? { success: true, data: value } : { success: false, error: { message: 'unexpected exec-host result shape' } }
    }
  }
}

function isRemoteCommandResult(value: unknown): value is RemoteCommandResult {
  if (!value || typeof value !== 'object') return false
  const r = value as any
  return typeof r.exitCode === 'number' && typeof r.stdout === 'string' && typeof r.stderr === 'string'
}

/**
 * Self-contained remote function: run one program (no shell) on the execution host, return exit
 * facts and bounded output. It receives only args + host (ExecHostContext), never closes over host state.
 */
async function runRemoteCommand(args: { argv: string[]; cwd?: string; timeoutMs?: number }, host: any): Promise<RemoteCommandResult> {
  if (!Array.isArray(args?.argv) || args.argv.length === 0) throw new Error('argv is required')
  if (typeof host?.exec !== 'function') throw new Error('exec-host context has no exec()')
  const cwd = typeof args.cwd === 'string' && args.cwd ? args.cwd : host.cwd
  let timeoutTimer: any = null
  try {
    if (args.timeoutMs && args.timeoutMs > 0) {
      timeoutTimer = setTimeout(() => {
        throw new Error('remote command timed out')
      }, args.timeoutMs)
    }
    const res = await host.exec(args.argv, { cwd })
    return {
      exitCode: typeof res?.exitCode === 'number' ? res.exitCode : -1,
      stdout: typeof res?.stdout === 'string' ? res.stdout : '',
      stderr: typeof res?.stderr === 'string' ? res.stderr : ''
    }
  } catch (error: any) {
    return { exitCode: -1, stdout: '', stderr: String(error?.message ?? error).slice(0, 4000) }
  } finally {
    if (timeoutTimer) clearTimeout(timeoutTimer)
  }
}

/** Lazily define (per registry) one runner; defines do not contact hosts and are cheap to reuse. */
const RUNNERS = new WeakMap<object, ReturnType<any>>()

export function remoteRunner(
  ctx: any
): (handle: string, args: { argv: string[]; cwd?: string; timeoutMs?: number }, signal?: AbortSignal) => Promise<RemoteCommandResult> {
  const registry = typeof ctx?.get === 'function' ? ctx.get('execHosts') : ctx?.execHosts
  if (!registry || typeof registry.define !== 'function') {
    throw new PlatformError('unavailable', 'DSH execution-host registry is unavailable; cannot run remote commands')
  }
  let runner = RUNNERS.get(registry)
  if (!runner) {
    runner = registry.define(runRemoteCommand, { result: resultSchema(isRemoteCommandResult) })
    RUNNERS.set(registry, runner)
  }
  return (handle, args, signal) => runner(registry.handle(handle), args, { signal: signal ?? new AbortController().signal })
}

/** Run one command on the resolved anydev execution host; non-zero exit becomes an unavailable error. */
export async function execOnHost(
  ctx: any,
  resolved: ResolvedExecution,
  argv: string[],
  options: { cwd?: string; timeoutMs?: number; signal?: AbortSignal } = {}
): Promise<RemoteCommandResult> {
  if (!resolved.execHandle) throw new PlatformError('unavailable', 'ticket has no execution host handle')
  const run = remoteRunner(ctx)
  const res = await run(resolved.execHandle, { argv, cwd: options.cwd ?? resolved.cwd, timeoutMs: options.timeoutMs }, options.signal)
  if (res.exitCode !== 0) {
    const detail = (res.stderr || res.stdout || '').replace(/\s+/g, ' ').trim().slice(0, 300)
    throw new PlatformError('unavailable', 'remote ' + argv[0] + ' failed (exit ' + res.exitCode + '): ' + detail)
  }
  return res
}

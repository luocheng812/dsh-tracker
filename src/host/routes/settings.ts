/** Settings route: GET describes the current policy/tokens; POST saves policy and tokens. */
import { describeSettings, saveSettings } from '../services/settings.ts'
import { PREFIX, jsonResponse, type RouteContext } from './context.ts'

export function registerSettingsRoutes(r: RouteContext): void {
  const { routes, ctx, config, wrap, readJson, audit } = r
  routes.push({
    path: `${PREFIX}/settings`,
    methods: ['GET', 'POST'],
    requestBody: 'buffered',
    fetch: wrap(async (request) => {
      if (request.method === 'GET') {
        return jsonResponse({ ok: true, value: await describeSettings(ctx, config) })
      }
      const body = await readJson(request)
      try {
        const value = await saveSettings(ctx, config, body)
        await audit({
          action: 'settings.update',
          platform: Array.isArray(body?.clearTokens) ? body.clearTokens.join(',') : '',
          project: '',
          outcome: 'ok',
          summary: 'changed: ' + value.changed.join(', ')
        })
        return jsonResponse({ ok: true, value })
      } catch (error: any) {
        await audit({
          action: 'settings.update',
          platform: '',
          project: '',
          outcome: 'error',
          code: String(error?.code ?? 'unavailable'),
          summary: String(error?.message ?? error).slice(0, 300)
        })
        throw error
      }
    })
  })
}

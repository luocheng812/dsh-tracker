/** anydev-link: in-process dispatch to dsh-anydev's resolve route (mocked connection). */
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { anydevResolve } from '../../src/host/services/anydev-link.ts'

function connectionWith(handler: (url: string) => Response | Promise<Response>) {
  const peer = { id: 'browser-peer' }
  return {
    browserPeer: peer,
    createSharedFetchHandler: (channel: string) => ({
      channel,
      fetch: async (request: Request, p: any) => {
        assert.equal(p, peer)
        return handler(new URL(request.url).pathname + new URL(request.url).search)
      }
    })
  }
}

test('anydevResolve dispatches to the resolve route and normalizes the env', async () => {
  let seen = ''
  const ctx = {
    get: (name: string) =>
      name === 'connection'
        ? connectionWith((url) => {
            seen = url
            return new Response(
              JSON.stringify({
                ok: true,
                value: {
                  found: true,
                  auth: 'authenticated',
                  envId: 'evnIns-e1',
                  name: 'any58',
                  status: 'running',
                  execHandle: 'anydev-klausluo-any58.devcloud.woa.com',
                  execHost: true,
                  expectedStopTime: '2030-01-01 08:00:00',
                  cwd: '/root'
                }
              }),
              { status: 200 }
            )
          })
        : undefined
  }
  const res = await anydevResolve(ctx, { envId: 'evnIns-e1' })
  assert.equal(seen, '/api/dsh-anydev/resolve?envId=evnIns-e1')
  assert.equal(res.found, true)
  assert.equal(res.env!.execHandle, 'anydev-klausluo-any58.devcloud.woa.com')
  assert.equal(res.env!.execHost, true)
  assert.equal(res.env!.expectedStopTime, '2030-01-01 08:00:00')
})

test('anydevResolve degrades gracefully when anydev is absent (404), unauthenticated, or connection missing', async () => {
  const missing = {
    get: (name: string) => (name === 'connection' ? connectionWith(() => new Response('not found', { status: 404 })) : undefined)
  }
  const r1 = await anydevResolve(missing, { envId: 'evnIns-e1' })
  assert.equal(r1.found, false)
  assert.match(r1.reason!, /not installed|not registered/)
  const unauth = {
    get: (name: string) =>
      name === 'connection'
        ? connectionWith(
            () =>
              new Response(
                JSON.stringify({ ok: true, value: { found: false, auth: 'unauthenticated', reason: 'anydev is not authenticated' } })
              )
          )
        : undefined
  }
  const r2 = await anydevResolve(unauth, { envId: 'evnIns-e1' })
  assert.equal(r2.found, false)
  assert.match(r2.reason!, /not authenticated/)
  const none = { get: () => undefined }
  const r3 = await anydevResolve(none, { envId: 'evnIns-e1' })
  assert.equal(r3.found, false)
  assert.match(r3.reason!, /connection service is unavailable/)
  const empty = await anydevResolve(none, {})
  assert.equal(empty.found, false)
  assert.match(empty.reason!, /envId or execHandle/)
})

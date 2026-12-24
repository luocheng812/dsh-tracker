/** Drive the generated browser client against a mocked Host API in jsdom + real React. */
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { JSDOM } from 'jsdom'
import React from 'react'

const rootDir = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..')
const clientSource = fs.readFileSync(path.join(rootDir, 'dist', 'client', 'index.js'), 'utf8')

export function jsonResponse(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } })
}

export async function mountClient({ lang = 'zh', remoteDesktop = null, localeTag = null }: any = {}): Promise<any> {
  const dom = new JSDOM('<!doctype html><html lang="' + lang + '"><body><div id="root"></div></body></html>', {
    url: 'http://localhost/',
    pretendToBeVisual: true,
    runScripts: 'dangerously'
  })
  const { window } = dom
  // react-dom reads DOM globals at runtime; point them at this jsdom window.
  ;(globalThis as any).window = window
  ;(globalThis as any).document = window.document
  Object.defineProperty(globalThis, 'navigator', { value: window.navigator, configurable: true })
  ;(globalThis as any).HTMLElement = window.HTMLElement
  ;(globalThis as any).Node = window.Node
  ;(globalThis as any).Event = window.Event
  ;(globalThis as any).MouseEvent = window.MouseEvent
  ;(globalThis as any).KeyboardEvent = window.KeyboardEvent
  ;(globalThis as any).getComputedStyle = window.getComputedStyle.bind(window)
  // react-dom captures the DOM when it is first imported; import it only after the jsdom globals exist.
  const { createRoot } = await import('react-dom/client')
  ;(window as any).__ModuleLoader__ = {
    load(def: any) {
      ;(window as any).__dshTrackerModule = def
    }
  }
  const fetchCalls: any[] = []
  let handler: any = async () => jsonResponse({ ok: true, value: null })
  ;(window as any).fetch = async (url: any, init: any = {}) => {
    const u = String(url)
    fetchCalls.push({ url: u, method: init.method ?? 'GET', body: init.body ? JSON.parse(init.body) : undefined })
    return handler(u, { method: init.method ?? 'GET', body: init.body ? JSON.parse(init.body) : undefined })
  }
  ;(window as any).confirm = () => true
  window.eval(clientSource)
  const definition = (window as any).__dshTrackerModule
  if (!definition) throw new Error('client module did not register')
  const registrations: Record<string, any> = {}
  const registrationOptions: Record<string, any> = {}
  // Stand-in for DSH's official locale service (ctx.locale.register/bind/getLocale).
  const active = localeTag ?? lang
  const dicts: Record<string, Record<string, Record<string, string>>> = {}
  const locale = {
    register(ns: string, entries: Record<string, Record<string, string>>) {
      dicts[ns] = entries
      return () => {
        delete dicts[ns]
      }
    },
    bind(ns: string) {
      return (key: string) => dicts[ns]?.[active]?.[key] ?? dicts[ns]?.en?.[key] ?? key
    },
    getLocale() {
      return { active }
    },
    subscribe() {
      return () => {}
    },
    getSnapshot() {
      return { revision: 0 }
    }
  }
  const ctx: any = {
    locale,
    slots: {
      inject(_name: string, fn: any) {
        fn()
        return () => {}
      },
      register(desc: any, component: any) {
        registrations[desc.name] = component
        registrationOptions[desc.name] = desc
        return () => {}
      }
    },
    effect(fn: any) {
      return fn()
    },
    on(_event: string, _fn: any) {
      return () => {}
    },
    // Optional: stand-in for DSH's client ctx.inject(['remote.desktopFiles']).
    inject(_deps: any, fn: any) {
      if (!remoteDesktop) return
      fn({ ...this, effect: this.effect, remote: { desktopFiles: remoteDesktop } })
    }
  }
  const plugin = definition.factory((id: string) => {
    if (id === 'react') return React
    throw new Error('unexpected import ' + id)
  })
  plugin.apply(ctx)
  const Main = registrations.main
  if (!Main) throw new Error('main slot was not registered')
  ;(globalThis as any).IS_REACT_ACT_ENVIRONMENT = true
  const container = window.document.getElementById('root')!
  const root = createRoot(container)
  await React.act(async () => {
    root.render(React.createElement(Main))
  })
  async function flush() {
    for (let i = 0; i < 4; i++)
      await React.act(async () => {
        await new Promise((r) => setTimeout(r, 0))
      })
  }
  await flush()
  const ui: any = {
    window,
    container,
    root,
    registrations,
    registrationOptions,
    fetchCalls,
    async render(Component: any, props: any = {}) {
      await React.act(async () => {
        root.render(React.createElement(Component, props))
      })
      await flush()
    },
    setHandler(fn: any) {
      handler = fn
    },
    flush,
    text() {
      return container.textContent
    },
    buttons() {
      return [...container.querySelectorAll('button')]
    },
    button(label: string) {
      return [...container.querySelectorAll('button')].find((b) => b.textContent!.trim() === label || b.textContent!.includes(label))
    },
    async click(el: any) {
      if (!el) throw new Error('element to click was not found')
      await React.act(async () => {
        el.dispatchEvent(new window.MouseEvent('click', { bubbles: true }))
      })
      await flush()
    },
    async clickButton(label: string) {
      const b = this.button(label)
      if (!b)
        throw new Error(
          'button not found: ' +
            label +
            ' | have: ' +
            this.buttons()
              .map((x: any) => x.textContent!.trim())
              .join(' | ')
        )
      await this.click(b)
    },
    async setValue(el: any, value: any) {
      const proto =
        el.tagName === 'TEXTAREA'
          ? window.HTMLTextAreaElement.prototype
          : el.tagName === 'SELECT'
            ? window.HTMLSelectElement.prototype
            : window.HTMLInputElement.prototype
      const setter = Object.getOwnPropertyDescriptor(proto, 'value')!.set!
      await React.act(async () => {
        setter.call(el, value)
        el.dispatchEvent(new window.Event('input', { bubbles: true }))
        el.dispatchEvent(new window.Event('change', { bubbles: true }))
      })
    },
    async setSelect(el: any, value: any) {
      const setter = Object.getOwnPropertyDescriptor(window.HTMLSelectElement.prototype, 'value')!.set!
      await React.act(async () => {
        setter.call(el, value)
        el.dispatchEvent(new window.Event('change', { bubbles: true }))
      })
    },
    async unmount() {
      await React.act(async () => root.unmount())
      dom.window.close()
    }
  }
  return ui
}

export function routeTable(handlers: Record<string, any>): any {
  return async (url: string, init: any = {}) => {
    const u = new URL(url, 'http://localhost/')
    const name = u.pathname.replace(/^.*\/api\/dsh-tracker\//, '').replace(/^api\/dsh-tracker\//, '')
    const method = init.method ?? 'GET'
    const key = method + ' ' + name
    const fn = handlers[key] ?? handlers[name]
    if (!fn) return jsonResponse({ ok: false, error: { code: 'not_found', message: 'mock has no handler for ' + key } }, 404)
    const result = typeof fn === 'function' ? await fn(Object.fromEntries(u.searchParams), init.body) : fn
    if (result instanceof Response) return result
    return jsonResponse({ ok: true, value: result })
  }
}

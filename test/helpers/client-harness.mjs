/** Drive the generated browser client against a mocked Host API in jsdom + real React. */
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { JSDOM } from 'jsdom'
import React from 'react'

const rootDir = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..')
const clientSource = fs.readFileSync(path.join(rootDir, 'client.js'), 'utf8')

export function jsonResponse(body, status = 200) {
  return new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } })
}

export async function mountClient({ lang = 'zh', remoteDesktop = null } = {}) {
  const dom = new JSDOM('<!doctype html><html lang="' + lang + '"><body><div id="root"></div></body></html>', {
    url: 'http://localhost/',
    pretendToBeVisual: true,
    runScripts: 'dangerously'
  })
  const { window } = dom
  // react-dom reads DOM globals at runtime; point them at this jsdom window.
  globalThis.window = window
  globalThis.document = window.document
  Object.defineProperty(globalThis, 'navigator', { value: window.navigator, configurable: true })
  globalThis.HTMLElement = window.HTMLElement
  globalThis.Node = window.Node
  globalThis.Event = window.Event
  globalThis.MouseEvent = window.MouseEvent
  globalThis.KeyboardEvent = window.KeyboardEvent
  globalThis.getComputedStyle = window.getComputedStyle.bind(window)
  // react-dom captures the DOM when it is first imported; import it only after the jsdom globals exist.
  const { createRoot } = await import('react-dom/client')
  window.__ModuleLoader__ = {
    load(def) {
      window.__dshTrackerModule = def
    }
  }
  const fetchCalls = []
  let handler = async () => jsonResponse({ ok: true, value: null })
  window.fetch = async (url, init = {}) => {
    const u = String(url)
    fetchCalls.push({ url: u, method: init.method ?? 'GET', body: init.body ? JSON.parse(init.body) : undefined })
    return handler(u, { method: init.method ?? 'GET', body: init.body ? JSON.parse(init.body) : undefined })
  }
  window.confirm = () => true
  window.eval(clientSource)
  const definition = window.__dshTrackerModule
  if (!definition) throw new Error('client module did not register')
  const registrations = {}
  const registrationOptions = {}
  const ctx = {
    slots: {
      inject(name, fn) {
        fn()
        return () => {}
      },
      register(desc, component) {
        registrations[desc.name] = component
        registrationOptions[desc.name] = desc
        return () => {}
      }
    },
    effect(fn) {
      return fn()
    },
    // Optional: stand-in for DSH's client ctx.inject(['remote.desktopFiles']).
    inject(deps, fn) {
      if (!remoteDesktop) return
      fn({ ...this, effect: this.effect, remote: { desktopFiles: remoteDesktop } })
    }
  }
  const plugin = definition.factory((id) => {
    if (id === 'react') return React
    throw new Error('unexpected import ' + id)
  })
  plugin.apply(ctx)
  const Main = registrations.main
  if (!Main) throw new Error('main slot was not registered')
  globalThis.IS_REACT_ACT_ENVIRONMENT = true
  const container = window.document.getElementById('root')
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
  return {
    window,
    container,
    root,
    registrations,
    registrationOptions,
    fetchCalls,
    async render(Component, props = {}) {
      await React.act(async () => {
        root.render(React.createElement(Component, props))
      })
      await flush()
    },
    setHandler(fn) {
      handler = fn
    },
    flush,
    text() {
      return container.textContent
    },
    buttons() {
      return [...container.querySelectorAll('button')]
    },
    button(label) {
      return [...container.querySelectorAll('button')].find((b) => b.textContent.trim() === label || b.textContent.includes(label))
    },
    async click(el) {
      if (!el) throw new Error('element to click was not found')
      await React.act(async () => {
        el.dispatchEvent(new window.MouseEvent('click', { bubbles: true }))
      })
      await flush()
    },
    async clickButton(label) {
      const b = this.button(label)
      if (!b)
        throw new Error(
          'button not found: ' +
            label +
            ' | have: ' +
            this.buttons()
              .map((x) => x.textContent.trim())
              .join(' | ')
        )
      await this.click(b)
    },
    async setValue(el, value) {
      const proto =
        el.tagName === 'TEXTAREA' ? window.HTMLTextAreaElement.prototype : el.tagName === 'SELECT' ? window.HTMLSelectElement.prototype : window.HTMLInputElement.prototype
      const setter = Object.getOwnPropertyDescriptor(proto, 'value').set
      await React.act(async () => {
        setter.call(el, value)
        el.dispatchEvent(new window.Event('input', { bubbles: true }))
        el.dispatchEvent(new window.Event('change', { bubbles: true }))
      })
    },
    async setSelect(el, value) {
      const setter = Object.getOwnPropertyDescriptor(window.HTMLSelectElement.prototype, 'value').set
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
}

export function routeTable(handlers) {
  return async (url, init = {}) => {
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

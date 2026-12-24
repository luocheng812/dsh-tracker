/** Locale plumbing: dictionaries live in i18n.zh.ts / i18n.en.ts (single 437-key contract). */
import { ZH } from './i18n.zh.ts'
import { EN } from './i18n.en.ts'

export type Dict = Record<string, string>
export { ZH, EN }

/** Namespace registered with `ctx.locale.register` and bound through `ctx.locale.bind`. */
export const NS = 'dshTracker'

/**
 * The framework's locale face, installed by the client factory's apply().
 * `bind` returns a stable translate function reading the active locale at call time;
 * the renderer refreshes the injected `t` seat on every locale revision.
 */
let bound: ((key: string, params?: Record<string, unknown>) => string) | null = null

export function setTranslate(fn: (key: string, params?: Record<string, unknown>) => string): void {
  bound = fn
}

/** Active locale id from the DSH locale service (falls back to Chinese before apply runs). */
export function localeId(): string {
  return locale.tag
}

export const locale = { tag: 'zh' }

/** Translate through the official locale service; falls back to zh then the key. */
export function t(key: string): string {
  const value = bound ? bound(key) : undefined
  if (value !== undefined && value !== key) return value
  return ZH[key] ?? EN[key] ?? key
}

export function isEnglish(): boolean {
  return !/^zh/i.test(locale.tag)
}

export function stateLabel(value: string): string {
  const key = 'state.' + value
  const label = t(key)
  return label === key ? String(value) : label
}

export function pageLabel(n: number): string {
  return isEnglish() ? 'Page ' + n : '第 ' + n + ' 页'
}

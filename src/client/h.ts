/** Runtime React access injected by the module loader factory (the only runtime dependency is "react"). */
import type * as ReactTypes from 'react'

export let React: typeof ReactTypes = null as any
export let h: any = null

export function setReact(r: typeof ReactTypes): void {
  React = r
  h = r.createElement
}

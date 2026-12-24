/** Browser entry: register the tracker client with the DSH module loader. The only runtime import is react. */
import { factory } from './App.ts'
import { setReact } from './h.ts'

declare global {
  interface Window {
    __ModuleLoader__?: { load(def: { id: string; factory: (require: (id: string) => any) => any }): void }
  }
}

window.__ModuleLoader__?.load({
  id: 'dsh-tracker',
  factory: function (require: (id: string) => any) {
    // Resolve the host module table's react once; view code reads it through h.ts.
    const react = require('react')
    setReact(react)
    return factory(function (id: string) {
      if (id === 'react') return react
      return require(id)
    })
  }
})

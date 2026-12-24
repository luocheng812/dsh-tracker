/** Minimal typings for jsdom (the package ships no declaration file). */
declare module 'jsdom' {
  export class JSDOM {
    constructor(html?: string, options?: any)
    window: any
  }
}

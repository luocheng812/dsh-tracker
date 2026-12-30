/** Bridge to DSH client navigation services captured from the plugin factory context. */
let opener: ((sessionId: string) => any) | null = null

/** Set the session opener (called from the App factory when ctx.uiWorkspace is available). */
export function setSessionOpener(fn: ((sessionId: string) => any) | null): void {
  opener = fn
}

/** Open a DSH session (switch the main area to its conversation). Returns false when unavailable. */
export function openSession(sessionId: string): boolean {
  if (!opener || !sessionId) return false
  try {
    void opener(sessionId)
    return true
  } catch {
    return false
  }
}

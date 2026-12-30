/*
 * Errors the site catches and carries on from (P5-07): an email not sent, a search that failed.
 * They reach the log and nobody reads logs, so they are reported too. This module knows nothing
 * of Sentry: src/monitoring/server.ts takes the reports when it starts, and scripts, tests and
 * local runs, where nothing did, only log.
 */

export type Report = { error: unknown; message?: string }
type Reporter = (report: Report) => void

const KEY = Symbol.for('muakepedia.monitoring')
const shared = globalThis as { [KEY]?: Reporter }

export const setReporter = (reporter: Reporter | undefined) => {
  shared[KEY] = reporter
}

/** A refusal (wrong password, no access, not found) is an answer, not a fault. */
function refused(error: unknown): boolean {
  const status = (error as { status?: unknown } | null)?.status
  return error instanceof Error && typeof status === 'number' && status >= 400 && status < 500
}

export function report(error: unknown, message?: string): void {
  if (refused(error)) return
  try {
    shared[KEY]?.({ error, message })
  } catch {
    // Reporting must never be what breaks a request.
  }
}

/** The same fault again within `ms` is one report: an outage must not spend the month's quota. */
export function oncePer(ms: number, now: () => number = Date.now) {
  const last = new Map<string, number>()
  return (key: string): boolean => {
    const at = now()
    if (at - (last.get(key) ?? -Infinity) < ms) return false
    if (last.size >= 200) last.clear()
    last.set(key, at)
    return true
  }
}

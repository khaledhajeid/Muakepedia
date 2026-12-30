/*
 * Error reports from the browser (P5-07). Most visits have none, so the SDK (heavier than the
 * page's own scripts) is fetched on the first error and never before: until then this is two
 * listeners.
 */

const on = Boolean(process.env.NEXT_PUBLIC_SENTRY_DSN)

/** A fault in a loop must not send a report for each turn. */
const MAX_REPORTS = 5
let sent = 0

export function reportClientError(error: unknown): void {
  // Without an error object there is nothing to act on («Script error.», a cancelled load).
  if (!on || !(error instanceof Error) || error.name === 'AbortError') return
  // Errors rendered on the server were reported there; the browser gets only their number.
  if ('digest' in error || sent >= MAX_REPORTS) return
  sent += 1
  import('./browser').then(
    ({ send }) => send(error),
    // Offline, or a blocker: the reader's page matters more than our report.
    () => {},
  )
}

export function listenForErrors(): void {
  if (!on) return
  window.addEventListener('error', (event) => reportClientError(event.error))
  window.addEventListener('unhandledrejection', (event) => reportClientError(event.reason))
}

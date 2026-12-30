import * as Sentry from '@sentry/nextjs'

import { sentryOptions } from './options'
import { oncePer, setReporter } from './report'
import { scrubEvent } from './scrub'

/** The parts of the SDK that errors need. The rest instruments requests, queries and frameworks. */
const INTEGRATIONS = new Set([
  'EventFilters',
  'FunctionToString',
  'LinkedErrors',
  'Dedupe',
  'ContextLines',
  'OnUncaughtException',
  'OnUnhandledRejection',
  'DistDirRewriteFrames',
])

/** Keeps the function awake until the report has left (Vercel freezes it after the response). */
function untilSent() {
  const context = (globalThis as Record<symbol, unknown>)[Symbol.for('@vercel/request-context')] as
    { get?: () => { waitUntil?: (p: Promise<unknown>) => void } | undefined } | undefined
  context?.get?.()?.waitUntil?.(Sentry.flush(2000))
}

export function startMonitoring() {
  const first = oncePer(10 * 60_000)
  Sentry.init({
    ...sentryOptions,
    enableOpenTelemetrySetup: false,
    integrations: (defaults) => defaults.filter(({ name }) => INTEGRATIONS.has(name)),
    // Payload rejects with nothing at all when it can't start; the real reason comes beside it.
    ignoreErrors: [/^undefined$/],
    // Last, so that every road to a report passes it: an outage fails on every request.
    beforeSend(event) {
      const clean = scrubEvent(event)
      const words = clean.exception?.values?.map((e) => e.value).join('|') ?? clean.message
      return first(`${clean.transaction ?? ''}|${words}`) ? clean : null
    },
  })
  setReporter(({ error, message }) => {
    if (error instanceof Error) Sentry.captureException(error, { extra: { logged: message } })
    else {
      const words = error == null ? null : String(error)
      Sentry.captureMessage([message, words].filter(Boolean).join(': ') || 'Error', 'error')
    }
    untilSent()
  })
}

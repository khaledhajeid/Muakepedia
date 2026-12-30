import type { Instrumentation } from 'next'

/*
 * Error reports from the server (P5-07; docs/OPERATIONS.md «Monitoring»). Off without
 * `NEXT_PUBLIC_SENTRY_DSN`, and then the SDK isn't even loaded.
 */
const on = Boolean(process.env.NEXT_PUBLIC_SENTRY_DSN)

export async function register() {
  if (on && process.env.NEXT_RUNTIME === 'nodejs') {
    const { startMonitoring } = await import('./monitoring/server')
    startMonitoring()
  }
}

/** Errors nobody caught: pages, route handlers, server actions and the proxy. */
export const onRequestError: Instrumentation.onRequestError = async (...args) => {
  if (on && process.env.NEXT_RUNTIME === 'nodejs') {
    const { captureRequestError } = await import('@sentry/nextjs')
    captureRequestError(...args)
  }
}

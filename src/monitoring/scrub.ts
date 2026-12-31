import type { ErrorEvent } from '@sentry/nextjs'

/*
 * What an error report may carry out of the site (P5-07): the error, where in the code it
 * happened and on which page. The SDK is told to collect nothing about people (./options.ts);
 * this runs last, on what an error's own words may quote: a failed query lists the values it was
 * given, and links in emails carry one-time tokens.
 */

const MAX = 1000

export function scrubText(text: string): string {
  return (
    text
      // Drizzle: «Failed query: … params: every value of the row».
      .replace(/(\bparams:)[\s\S]*$/i, '$1 [removed]')
      // Postgres: «Key (email)=(someone@example.org) already exists».
      .replace(/=\([^)]*\)/g, '=([removed])')
      .replace(/[^\s@<>"'(),;:=/]+@[^\s@<>"'(),;:/]+\.[^\s@<>"'(),;:/]+/g, '[email]')
      // Reset and invite links hold the token in the path, newsletter links in the query.
      .replace(/(\/(?:reset|verify)\/)[^\s/?#"')]+/g, '$1[token]')
      .replace(/\?[^\s"')]*=[^\s"')]*/g, '?[query]')
      .replace(
        /\b(?:[0-9a-f]{32,}|[\w-]+\.[\w-]{16,}\.[\w-]{16,}|(?=[\w-]*\d)[\w-]{40,})/gi,
        '[token]',
      )
      .replace(/\b(Bearer|JWT)\s+\S+/gi, '$1 [token]')
      .slice(0, MAX)
  )
}

const clean = (value: unknown) => (typeof value === 'string' ? scrubText(value) : value)

/** An inline script's «file» is the page's own address, token and all; a bundle's is a file. */
const cleanFile = (file: string) =>
  file.includes('/_next/') || file.includes('/.next/') ? file : scrubText(file)

export function scrubEvent(event: ErrorEvent): ErrorEvent {
  const { request, contexts } = event
  delete event.user
  delete event.breadcrumbs
  delete event.server_name
  if (event.message) event.message = scrubText(event.message)
  if (event.logentry) event.logentry = { message: scrubText(event.logentry.message ?? '') }
  if (event.transaction) event.transaction = scrubText(event.transaction)
  for (const exception of event.exception?.values ?? []) {
    if (exception.value) exception.value = scrubText(exception.value)
    for (const frame of exception.stacktrace?.frames ?? []) {
      delete frame.vars
      if (frame.filename) frame.filename = cleanFile(frame.filename)
      if (frame.abs_path) frame.abs_path = cleanFile(frame.abs_path)
    }
  }
  if (request) {
    const agent = request.headers?.['User-Agent'] ?? request.headers?.['user-agent']
    event.request = {
      ...(request.method && { method: request.method }),
      ...(request.url && { url: scrubText(request.url.replace(/[?#].*$/, '')) }),
      ...(agent && { headers: { 'User-Agent': agent } }),
    }
  }
  const page = contexts?.nextjs
  if (typeof page?.request_path === 'string') {
    page.request_path = scrubText(page.request_path.replace(/[?#].*$/, ''))
  }
  if (event.extra) {
    event.extra = Object.fromEntries(Object.entries(event.extra).map(([k, v]) => [k, clean(v)]))
  }
  return event
}

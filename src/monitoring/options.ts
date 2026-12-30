import { scrubEvent } from './scrub'

/**
 * Shared by the server and the browser (P5-07). Errors only: no traces, replays or logs. And
 * nothing about people: every kind of collection the SDK offers is off, its defaults being on.
 */
export const sentryOptions = {
  dsn: process.env.NEXT_PUBLIC_SENTRY_DSN,
  dataCollection: {
    userInfo: false,
    cookies: false,
    // The browser's name and version, without which a fault in one browser can't be found.
    httpHeaders: { request: { allow: ['user-agent'] }, response: false },
    httpBodies: [],
    urlQueryParams: false,
    graphQL: { document: false, variables: false },
    genAI: { inputs: false, outputs: false },
    mcp: { inputs: false, outputs: false },
    databaseQueryData: false,
    queues: false,
    hostName: false,
    stackFrameVariables: false,
  },
  maxBreadcrumbs: 0,
  sendClientReports: false,
  // Errors keep their own words; the SDK would otherwise add host names to failed fetches.
  enhanceFetchErrorMessages: false as const,
  beforeSend: scrubEvent,
}

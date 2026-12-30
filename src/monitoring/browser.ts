import {
  captureException,
  dedupeIntegration,
  eventFiltersIntegration,
  functionToStringIntegration,
  httpContextIntegration,
  init,
  linkedErrorsIntegration,
} from '@sentry/nextjs'

import { sentryOptions } from './options'

/* The SDK in the browser. Only ./client.ts loads this, once something has gone wrong. */
init({
  ...sentryOptions,
  // No listeners of its own: ./client.ts has them, from before the SDK arrives.
  defaultIntegrations: false,
  integrations: [
    // Browser extensions and injected scripts fail on our pages too.
    eventFiltersIntegration(),
    functionToStringIntegration(),
    linkedErrorsIntegration(),
    dedupeIntegration(),
    httpContextIntegration(),
  ],
  allowUrls: [window.location.origin],
})

export const send = (error: unknown) => captureException(error)

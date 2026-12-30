'use client'

import { Analytics } from '@vercel/analytics/next'
import { SpeedInsights } from '@vercel/speed-insights/next'

/** The page alone: a query can hold a reader's search or the token from an email's link. */
export const withoutQuery = <E extends { url: string }>(event: E): E => ({
  ...event,
  url: event.url.replace(/[?#].*$/, ''),
})

/**
 * Visits and real page speed, INP among them (P5-07). No cookies and nothing kept about a
 * reader. Both scripts are served from the site's own address, after the page.
 */
export function Measures() {
  return (
    <>
      <Analytics beforeSend={withoutQuery} />
      <SpeedInsights beforeSend={withoutQuery} />
    </>
  )
}

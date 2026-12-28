import { createHmac } from 'node:crypto'

import type { Payload } from 'payload'

/*
 * Rate limit on the feedback, contact and newsletter endpoints, counted in the database (no
 * shared memory between Vercel functions): at most 3 messages in 10 minutes and 10 in a day
 * from one address, for each form (each collection counts its own; the newsletter counts the
 * addresses last requested from it). The address itself is never stored, only a keyed hash of it (HMAC with the Payload secret), which
 * nobody can read through the API, Super Admin included.
 */
export const LIMITS = [
  { windowMs: 10 * 60_000, max: 3 },
  { windowMs: 24 * 60 * 60_000, max: 10 },
] as const

const IP = /^[0-9a-fA-F:.]{2,45}$/

/** The caller's address from the headers Vercel sets (and overwrites against spoofing). */
export function clientIp(headers: Pick<Headers, 'get'>): string | null {
  const candidates = [headers.get('x-real-ip'), headers.get('x-forwarded-for')?.split(',')[0]].map(
    (v) => v?.trim(),
  )
  return candidates.find((v): v is string => !!v && IP.test(v)) ?? null
}

/** The stored stand-in for an address; requests with no address share one bucket. */
export function ipKey(ip: string | null, secret: string): string {
  return createHmac('sha256', secret)
    .update(ip ?? 'unknown')
    .digest('hex')
    .slice(0, 32)
}

/** Whether these counts, newest window first as in `LIMITS`, have reached a limit. */
export const reached = (counts: readonly number[]): boolean =>
  LIMITS.some((limit, i) => (counts[i] ?? 0) >= limit.max)

/** The collections an endpoint records its messages in, each with `ipKey` and `receivedAt`. */
export type LimitedCollection = 'feedback' | 'contact-messages' | 'newsletter-subscribers'

export async function overLimit(
  payload: Payload,
  key: string,
  now = new Date(),
  collection: LimitedCollection = 'feedback',
): Promise<boolean> {
  const counts = await Promise.all(
    LIMITS.map(async ({ windowMs }) => {
      const { totalDocs } = await payload.count({
        collection,
        overrideAccess: true,
        where: {
          ipKey: { equals: key },
          receivedAt: { greater_than: new Date(now.getTime() - windowMs).toISOString() },
        },
      })
      return totalDocs
    }),
  )
  return reached(counts)
}

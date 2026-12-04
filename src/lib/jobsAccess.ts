import { timingSafeEqual } from 'node:crypto'
import type { PayloadRequest } from 'payload'

import { isSuperAdmin } from '@/access/roles'

/*
 * Who may trigger `/api/payload-jobs/run` (scheduled publishing): Vercel's scheduler, which
 * sends `Authorization: Bearer $CRON_SECRET`, and the Super Admin after 2FA. Payload's default
 * lets any signed-in user run the queue.
 */

const MIN_SECRET_LENGTH = 16

export function cronAuthorized(
  header: string | null | undefined,
  secret = process.env.CRON_SECRET,
) {
  if (!secret || secret.length < MIN_SECRET_LENGTH || !header) return false
  const expected = Buffer.from(`Bearer ${secret}`)
  const given = Buffer.from(header)
  return given.length === expected.length && timingSafeEqual(given, expected)
}

const verified = (user: PayloadRequest['user']) =>
  (user as { _strategy?: string } | null)?._strategy === 'totp'

export const runJobs = ({ req }: { req: PayloadRequest }): boolean =>
  (isSuperAdmin(req.user) && verified(req.user)) ||
  cronAuthorized(req.headers?.get('authorization'))

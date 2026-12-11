import type { SanitizedConfig } from 'payload'

import { isSuperAdmin } from '@/access/roles'
import { verifiedStaff } from '@/access/tree'

/*
 * Scheduled tasks (P2-23's purge of review reports) make Payload add the `payload-jobs-stats`
 * global, where it keeps each schedule's last run. Its default access lets any signed-in
 * account read and change it, so a reviewer could move a run date ahead and keep the purge
 * from being queued. Payload adds the global while sanitizing the config, after plugins run,
 * so its access is replaced here, on the built config: the Super Admin, past 2FA. The jobs
 * runner writes it with access overridden.
 */

export const JOB_STATS_SLUG = 'payload-jobs-stats'

export function lockJobStats(config: SanitizedConfig): SanitizedConfig {
  const global = config.globals.find((g) => g.slug === JOB_STATS_SLUG)
  if (global) {
    const superAdmin = async (args: Parameters<typeof verifiedStaff>[0]) =>
      isSuperAdmin(args.req.user) && (await verifiedStaff(args))
    global.access = { ...global.access, read: superAdmin, update: superAdmin }
  }
  return config
}

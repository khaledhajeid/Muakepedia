import type { PayloadRequest, TaskConfig } from 'payload'

import { every } from '@/lib/schedule'

import { STANDARDS_SLUG } from './standards'
import { retentionCutoff, retentionYears } from './reports'

/*
 * Review reports are kept for the period the leadership sets (Doc 2 §6.3.6), in the
 * editorial standards («مدة الاحتفاظ بتقارير التحكيم», in years). Left blank, they are kept.
 * Each night the jobs runner deletes the reports submitted before the cutoff, with their
 * files; every deletion is in the audit log (system actor). The schedule runs through
 * `/api/payload-jobs/run`, which Vercel calls every 15 minutes (vercel.json).
 */

export async function purgeReports(req: PayloadRequest, now = new Date()): Promise<number> {
  const standards = (await req.payload.findGlobal({
    slug: STANDARDS_SLUG,
    depth: 0,
    overrideAccess: true,
    req,
  })) as { reportRetentionYears?: number | null }
  const years = retentionYears(standards.reportRetentionYears)
  if (years == null) return 0
  const { docs } = await req.payload.delete({
    collection: 'review-reports',
    where: { submittedAt: { less_than: retentionCutoff(now, years).toISOString() } },
    overrideAccess: true,
    req,
  })
  return docs.length
}

export const purgeReportsTask: TaskConfig<{ input: object; output: { deleted: number } }> = {
  slug: 'purgeReviewReports',
  schedule: every('0 2 * * *'),
  retries: 2,
  handler: async ({ req }) => ({ output: { deleted: await purgeReports(req) } }),
}

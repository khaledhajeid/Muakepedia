import type { DashboardConfig, WidgetInstance } from 'payload'

import { activeUser } from '@/access/roles'
import { ar } from '@/i18n/ar'

const t = ar.dashboard
const dir = '/components/admin/dashboard'

type Slug = Exclude<WidgetInstance['widgetSlug'], 'collections'>

/**
 * The admin dashboard (P2-13), on Payload's modular dashboard: each person can move, resize,
 * add and remove widgets, and their layout is kept in their preferences. Every widget checks
 * the viewer itself, so adding one by hand never shows more than the collections allow.
 */
export const dashboard: DashboardConfig = {
  widgets: [
    {
      slug: 'today',
      label: t.today.label,
      Component: `${dir}/TodayWidget#TodayWidget`,
      minWidth: 'medium',
    },
    {
      slug: 'latest-articles',
      label: t.latest.label,
      Component: `${dir}/LatestWidget#LatestWidget`,
      minWidth: 'small',
    },
    {
      slug: 'pending-revisions',
      label: t.pending.label,
      Component: `${dir}/PendingWidget#PendingWidget`,
      minWidth: 'small',
    },
    {
      slug: 'my-queue',
      label: t.queue.label,
      Component: `${dir}/QueueWidget#QueueWidget`,
      minWidth: 'small',
    },
    {
      slug: 'open-feedback',
      label: t.feedback.label,
      Component: `${dir}/FeedbackWidget#FeedbackWidget`,
      minWidth: 'small',
    },
    {
      slug: 'review-due',
      label: t.review.label,
      Component: `${dir}/ReviewDueWidget#ReviewDueWidget`,
      minWidth: 'small',
    },
    {
      slug: 'recent-activity',
      label: t.activity.label,
      Component: `${dir}/ActivityWidget#ActivityWidget`,
      minWidth: 'small',
    },
    {
      slug: 'production',
      label: t.production.label,
      Component: `${dir}/ProductionWidget#ProductionWidget`,
      minWidth: 'small',
    },
    {
      slug: 'quality',
      label: t.quality.label,
      Component: `${dir}/QualityWidget#QualityWidget`,
      minWidth: 'small',
    },
    {
      slug: 'launch',
      label: t.launch.label,
      Component: `${dir}/LaunchWidget#LaunchWidget`,
      minWidth: 'small',
    },
    {
      slug: 'audit',
      label: t.audit.label,
      Component: `${dir}/AuditWidget#AuditWidget`,
      minWidth: 'small',
    },
  ],
  /**
   * First visit (or "reset layout"): what waits on the person, then the latest articles and the
   * one thing their role follows. The reports stay a click away, in the dashboard's own edit mode.
   */
  defaultLayout: ({ req }) => {
    const role = activeUser(req.user)?.role
    if (!role) return []
    const half = (widgetSlug: Slug): WidgetInstance => ({ widgetSlug, width: 'medium' })
    return [
      { widgetSlug: 'today', width: 'full' },
      half('latest-articles'),
      half(
        role === 'superAdmin' ? 'launch' : role === 'reviewer' ? 'pending-revisions' : 'my-queue',
      ),
    ]
  },
}

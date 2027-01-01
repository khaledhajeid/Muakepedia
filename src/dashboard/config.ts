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
  /** First visit (or "reset layout"): what each role acts on first, then the collections. */
  defaultLayout: ({ req }) => {
    const role = activeUser(req.user)?.role
    const half = (widgetSlug: Slug): WidgetInstance => ({ widgetSlug, width: 'medium' })
    const layout: WidgetInstance[] =
      role === 'reviewer'
        ? [half('my-queue'), half('pending-revisions'), half('review-due'), half('recent-activity')]
        : role === 'editor'
          ? [
              half('pending-revisions'),
              half('my-queue'),
              half('open-feedback'),
              half('review-due'),
              half('recent-activity'),
              half('production'),
              half('quality'),
              half('audit'),
            ]
          : role === 'superAdmin'
            ? [
                half('pending-revisions'),
                half('open-feedback'),
                half('review-due'),
                half('production'),
                half('quality'),
                half('launch'),
                half('audit'),
                half('recent-activity'),
              ]
            : []
    return [...layout, { widgetSlug: 'collections', width: 'full' }]
  },
}

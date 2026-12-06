import type { WidgetServerProps } from 'payload'

import { AUDIT_SLUG } from '@/audit/AuditLog'
import { recentActivity } from '@/dashboard/data'
import { ar } from '@/i18n/ar'

import { adminRoute, articleHref, daysAgo, Empty, Row, Widget } from './shared'

const t = ar.dashboard.activity

/** The latest audit entries for a Super Admin; the latest saved articles for everyone else. */
export async function ActivityWidget({ req }: WidgetServerProps) {
  const activity = await recentActivity(req)
  if (!activity) return null
  const log = `${adminRoute(req)}/collections/${AUDIT_SLUG}`
  return (
    <Widget
      id="activity"
      title={t.label}
      footer={activity.kind === 'audit' ? { href: log, label: t.log } : undefined}
    >
      {!activity.items.length ? (
        <Empty>{t.none}</Empty>
      ) : activity.kind === 'audit' ? (
        <ul className="mk-widget__list">
          {activity.items.map((e) => (
            <Row key={e.id} href={`${log}/${e.id}`} title={e.summary}>
              {e.actorEmail} · {daysAgo(e.createdAt)}
            </Row>
          ))}
        </ul>
      ) : (
        <ul className="mk-widget__list">
          {activity.items.map((a) => (
            <Row key={a.id} href={articleHref(req, a.id)} title={a.titleAr}>
              {a.code} · {a.status === 'published' ? t.published : t.draft}
              {a.editor ? ` · ${t.by} ${a.editor.name}` : null} · {daysAgo(a.updatedAt)}
            </Row>
          ))}
        </ul>
      )}
    </Widget>
  )
}

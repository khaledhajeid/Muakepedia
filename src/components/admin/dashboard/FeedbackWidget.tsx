import type { WidgetServerProps } from 'payload'

import { openFeedback } from '@/dashboard/data'
import { ar } from '@/i18n/ar'

import { adminRoute, daysAgo, Empty, More, Row, Widget } from './shared'

const t = ar.dashboard.feedback
const f = ar.feedback

/**
 * Readers' messages not yet closed (P4-02), oldest first: the kind, who has it and how long it
 * has waited. What each viewer may read: the Super Admin all, an editor their scope's and theirs.
 */
export async function FeedbackWidget({ req }: WidgetServerProps) {
  const open = await openFeedback(req)
  if (!open) return null
  const { total, items } = open
  const listHref = `${adminRoute(req)}/collections/feedback?${new URLSearchParams({
    'where[status][not_equals]': 'closed',
  })}`
  return (
    <Widget
      id="feedback"
      title={t.label}
      count={total}
      footer={total ? { href: listHref, label: t.allLink } : undefined}
    >
      <p className="mk-widget__note">{t.note}</p>
      {items.length ? (
        <ul className="mk-widget__list">
          {items.map((m) => (
            <Row
              key={m.id}
              href={`${adminRoute(req)}/collections/feedback/${m.id}`}
              title={m.article}
            >
              {[
                f.kinds[m.kind],
                f.statuses[m.status],
                m.assignee ? m.assignee.name : t.unassigned,
                daysAgo(m.receivedAt),
              ].join(' · ')}
            </Row>
          ))}
        </ul>
      ) : (
        <Empty>{t.none}</Empty>
      )}
      <More shown={items.length} total={total} />
    </Widget>
  )
}

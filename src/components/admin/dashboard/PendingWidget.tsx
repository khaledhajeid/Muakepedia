import type { WidgetServerProps } from 'payload'

import { pendingRevisions } from '@/dashboard/data'
import { ar } from '@/i18n/ar'

import { adminRoute, daysAgo, Empty, More, Row, Widget } from './shared'

const t = ar.dashboard.pending

/**
 * Revision requests awaiting a decision, oldest first: an editor's own queue, every
 * editor's for a Super Admin, a reviewer's submissions.
 */
export async function PendingWidget({ req }: WidgetServerProps) {
  const pending = await pendingRevisions(req)
  if (!pending) return null
  const { view, total, items } = pending
  const listHref = `${adminRoute(req)}/collections/revision-requests?${new URLSearchParams({
    'where[status][equals]': 'pending',
  })}`
  return (
    <Widget
      id="pending"
      title={t.label}
      count={total}
      footer={total ? { href: listHref, label: t.allLink } : undefined}
    >
      <p className="mk-widget__note">{t[view]}</p>
      {items.length ? (
        <ul className="mk-widget__list">
          {items.map((r) => (
            <Row
              key={r.id}
              href={`${adminRoute(req)}/collections/revision-requests/${r.id}`}
              title={r.article?.titleAr}
            >
              {[
                view !== 'mine' && r.submitter && `${t.from} ${r.submitter.name}`,
                view === 'all' && r.editor && `${t.to} ${r.editor.name}`,
                daysAgo(r.submittedAt),
              ]
                .filter(Boolean)
                .join(' · ')}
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

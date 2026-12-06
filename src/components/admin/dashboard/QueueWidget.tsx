import type { WidgetServerProps } from 'payload'

import { myQueue } from '@/dashboard/data'
import { ar } from '@/i18n/ar'

import { adminRoute, articleHref, daysAgo, Empty, More, Row, Widget } from './shared'

const t = ar.dashboard.queue

/** The signed-in person's unpublished drafts, and a reviewer's requests sent back. */
export async function QueueWidget({ req }: WidgetServerProps) {
  const queue = await myQueue(req)
  if (!queue) return null
  const { drafts, totalDrafts, sentBack } = queue
  return (
    <Widget id="queue" title={t.label} count={totalDrafts + sentBack.length}>
      {sentBack.length ? (
        <>
          <h3 className="mk-widget__subtitle">{t.sentBack}</h3>
          <ul className="mk-widget__list">
            {sentBack.map((r) => (
              <Row
                key={r.id}
                href={`${adminRoute(req)}/collections/revision-requests/${r.id}`}
                title={r.article?.titleAr}
              >
                {r.article?.code} · {t.returnedOn} {daysAgo(r.decidedAt)}
              </Row>
            ))}
          </ul>
        </>
      ) : null}
      {sentBack.length ? <h3 className="mk-widget__subtitle">{t.drafts}</h3> : null}
      {drafts.length ? (
        <ul className="mk-widget__list">
          {drafts.map((a) => (
            <Row key={a.id} href={articleHref(req, a.id)} title={a.titleAr}>
              {a.code} · {t.savedOn} {daysAgo(a.updatedAt)}
            </Row>
          ))}
        </ul>
      ) : (
        <Empty>{t.noDrafts}</Empty>
      )}
      <More shown={drafts.length} total={totalDrafts} />
    </Widget>
  )
}

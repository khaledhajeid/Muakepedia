import type { WidgetServerProps } from 'payload'

import { reviewDue } from '@/dashboard/data'
import { REVIEW_LOOKAHEAD_DAYS } from '@/editorial/standards'
import { ar } from '@/i18n/ar'

import { articleHref, Empty, formatDate, More, Row, Widget } from './shared'

const t = ar.dashboard.review

/** Published articles past or near their periodic review date, within the viewer's scope. */
export async function ReviewDueWidget({ req }: WidgetServerProps) {
  const due = await reviewDue(req)
  if (!due) return null
  const { overdue, dueSoon, undated, items } = due
  return (
    <Widget id="review" title={t.label} count={overdue + dueSoon}>
      <dl className="mk-widget__tally">
        <div className={overdue ? 'mk-widget__tally-item--alert' : undefined}>
          <dt>{t.overdue}</dt>
          <dd>{overdue}</dd>
        </div>
        <div>
          <dt>{t.dueSoon(REVIEW_LOOKAHEAD_DAYS)}</dt>
          <dd>{dueSoon}</dd>
        </div>
        <div>
          <dt>{t.undated}</dt>
          <dd>{undated}</dd>
        </div>
      </dl>
      {items.length ? (
        <ul className="mk-widget__list">
          {items.map((a) => (
            <Row key={a.id} href={articleHref(req, a.id)} title={a.titleAr}>
              {a.code} · {t.due} {formatDate(a.reviewDueAt)}
              {a.late ? <span className="mk-widget__flag">{t.late}</span> : null}
            </Row>
          ))}
        </ul>
      ) : (
        <Empty>{t.none}</Empty>
      )}
      <More shown={items.length} total={overdue + dueSoon} />
    </Widget>
  )
}

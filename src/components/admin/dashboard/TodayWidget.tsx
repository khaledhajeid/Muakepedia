import { Link } from '@payloadcms/ui'
import type { WidgetServerProps } from 'payload'

import { archPath, FIELD_COLORS } from '@/brand/gates'
import { today } from '@/dashboard/data'
import type { TodayItem } from '@/dashboard/today'
import { ar } from '@/i18n/ar'

import { adminRoute, daysAgo, More } from './shared'

const t = ar.dashboard.today

const WHERE: Record<TodayItem['kind'], string> = {
  sentBack: 'revision-requests',
  revision: 'revision-requests',
  feedback: 'feedback',
  overdue: 'articles',
}

/** Why the item is here, in a few words. */
const reason = (item: TodayItem) => {
  switch (item.kind) {
    case 'revision':
      return [t.revision(item.from), item.editor && t.waitsOn(item.editor)]
        .filter(Boolean)
        .join('، ')
    case 'feedback':
      return ar.feedback.kinds[item.about]
    default:
      return t[item.kind]
  }
}

/** The seven fields' gates in a row, the middle one tallest. */
function Gates() {
  const heights = [84, 100, 112, 120, 112, 100, 84]
  return (
    <svg className="mk-today__gates" viewBox="0 0 752 126" aria-hidden="true">
      {Object.entries(FIELD_COLORS).map(([code, { gate, line }], i) => {
        const at = `translate(${i * 108 + 2} ${124 - heights[i]})`
        return (
          <g key={code} transform={at}>
            <path d={archPath(heights[i])} fill={gate} />
            <path
              d={archPath(heights[i])}
              fill="none"
              stroke={line}
              strokeWidth="3"
              transform={`translate(14 ${heights[i] * 0.14}) scale(.72 .86)`}
            />
          </g>
        )
      })}
    </svg>
  )
}

/**
 * The top of the dashboard (P6-08): what waits on the person, each with the one thing to do
 * about it, and the way to start an article. With nothing waiting, the gates stand alone.
 */
export async function TodayWidget({ req, permissions }: WidgetServerProps) {
  const waiting = await today(req)
  if (!waiting) return null
  const { total, items } = waiting
  const base = `${adminRoute(req)}/collections`
  return (
    <section className="mk-today" aria-labelledby="mk-widget-today">
      <header className="mk-today__head">
        <h1 className="mk-today__title" id="mk-widget-today">
          {t.label}
        </h1>
        {total ? <span className="mk-widget__count">{total}</span> : null}
        {permissions.collections?.articles?.create ? (
          <Link className="mk-action" href={`${base}/articles/create`} prefetch={false}>
            {t.newArticle}
          </Link>
        ) : null}
      </header>
      {items.length ? (
        <ul className="mk-today__list">
          {items.map((item) => (
            <li key={`${item.kind}-${item.id}`} className="mk-today__item">
              <Link href={`${base}/${WHERE[item.kind]}/${item.id}`} prefetch={false}>
                <span className="mk-today__name">{item.title || ar.dashboard.untitled}</span>
                <span className="mk-today__why">{reason(item)}</span>
                <span className="mk-today__when">{daysAgo(item.since)}</span>
                <span className="mk-today__do">{t.actions[item.kind]}</span>
              </Link>
            </li>
          ))}
        </ul>
      ) : (
        <div className="mk-today__none">
          <p>{t.none}</p>
          <p>{t.noneHint}</p>
        </div>
      )}
      <More shown={items.length} total={total} />
      <Gates />
    </section>
  )
}

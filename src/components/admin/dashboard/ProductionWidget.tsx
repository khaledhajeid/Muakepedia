import type { WidgetServerProps } from 'payload'

import { production } from '@/dashboard/data'
import { LEVEL_WEIGHTS, PRODUCTION_TARGET } from '@/editorial/standards'
import { ar } from '@/i18n/ar'

import { formatDate, Widget } from './shared'

const t = ar.dashboard.production
const number = new Intl.NumberFormat('ar')

/** Published items and their planning units by level (Doc 1 §13.2), against the 2027 goal. */
export async function ProductionWidget({ req }: WidgetServerProps) {
  const p = await production(req)
  if (!p) return null
  return (
    <Widget id="production" title={t.label}>
      <p className="mk-widget__lead">
        {t.target(p.items, PRODUCTION_TARGET.items, formatDate(PRODUCTION_TARGET.by))}
      </p>
      <progress
        className="mk-widget__progress"
        max={PRODUCTION_TARGET.items}
        value={Math.min(p.items, PRODUCTION_TARGET.items)}
        aria-label={t.target(p.items, PRODUCTION_TARGET.items, formatDate(PRODUCTION_TARGET.by))}
      />
      <table className="mk-widget__table">
        <caption>{t.caption}</caption>
        <thead>
          <tr>
            <th scope="col">{t.level}</th>
            <th scope="col">{t.weight}</th>
            <th scope="col">{t.items}</th>
            <th scope="col">{t.units}</th>
          </tr>
        </thead>
        <tbody>
          {p.levels.map((l) => (
            <tr key={l.level}>
              <th scope="row">{t.levels[l.level]}</th>
              <td>{number.format(LEVEL_WEIGHTS[l.level])}</td>
              <td>{number.format(l.items)}</td>
              <td>{number.format(l.units)}</td>
            </tr>
          ))}
          {p.unlevelled ? (
            <tr>
              <th scope="row">{t.unlevelled}</th>
              <td>—</td>
              <td>{number.format(p.unlevelled)}</td>
              <td>—</td>
            </tr>
          ) : null}
        </tbody>
        <tfoot>
          <tr>
            <th scope="row">{t.total}</th>
            <td />
            <td>{number.format(p.items)}</td>
            <td>{number.format(p.units)}</td>
          </tr>
        </tfoot>
      </table>
      <p className="mk-widget__note">{t.thisMonth(p.thisMonth)}</p>
    </Widget>
  )
}

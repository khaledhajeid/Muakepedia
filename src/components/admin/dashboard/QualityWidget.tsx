import type { WidgetServerProps } from 'payload'

import { quality } from '@/dashboard/data'
import { ar } from '@/i18n/ar'

import { Widget } from './shared'

const t = ar.dashboard.quality
const percent = new Intl.NumberFormat('ar', { style: 'percent', maximumFractionDigits: 0 })

/**
 * Doc 1 table 17's quality indicators over published items. Those whose data does not exist
 * yet (the term base) say so instead of showing a number.
 */
export async function QualityWidget({ req }: WidgetServerProps) {
  const q = await quality(req)
  if (!q) return null
  const { met, of, unlevelled, fewer, tiers } = q.references
  const notes = [
    of && fewer ? t.referencesFewer(fewer) : null,
    of && tiers ? t.referencesTiers(tiers) : null,
    of && unlevelled ? t.referencesNote(unlevelled) : null,
  ].filter(Boolean)
  const { checklist, links } = q
  const rows = [
    {
      name: t.checklist,
      target: percent.format(1),
      value: checklist.of
        ? `${percent.format(checklist.met / checklist.of)} (${checklist.met}/${checklist.of})`
        : null,
      note: checklist.of ? t.checklistNote : t.noLive,
    },
    {
      name: t.references,
      target: t.afterPilot,
      value: of ? `${percent.format(met / of)} (${met}/${of})` : null,
      note: of ? notes.join(' ') || null : t.noData,
    },
    { name: t.terms, target: t.afterPilot, pending: t.notYetTerms },
    {
      name: t.links,
      target: t.afterPilot,
      value: links.of ? `${percent.format(links.met / links.of)} (${links.met}/${links.of})` : null,
      note: links.of ? t.linksNote : t.noLive,
    },
  ]
  return (
    <Widget id="quality" title={t.label}>
      <table className="mk-widget__table mk-widget__table--indicators">
        <caption>{t.caption}</caption>
        <thead>
          <tr>
            <th scope="col">{t.indicator}</th>
            <th scope="col">{t.value}</th>
            <th scope="col">{t.target}</th>
          </tr>
        </thead>
        <tbody>
          {rows.map((r) => (
            <tr key={r.name}>
              <th scope="row">
                {r.name}
                {r.note || r.pending ? (
                  <span className="mk-widget__meta">{r.note ?? r.pending}</span>
                ) : null}
              </th>
              <td className={r.value ? undefined : 'mk-widget__muted'}>
                {r.value ?? (r.pending ? t.notYet : '—')}
              </td>
              <td>{r.target}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </Widget>
  )
}

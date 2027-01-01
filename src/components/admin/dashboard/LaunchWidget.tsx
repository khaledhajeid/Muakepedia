import { Link } from '@payloadcms/ui'
import type { WidgetServerProps } from 'payload'

import { Gate } from '@/components/admin/StageGate'
import { launchState } from '@/dashboard/data'
import type { LaunchItem } from '@/dashboard/launch'
import { ar } from '@/i18n/ar'

import { adminRoute, Widget } from './shared'

const t = ar.dashboard.launch

/** Where each condition is met. */
const WHERE: Record<LaunchItem, string> = {
  articles: 'collections/articles',
  reviews: 'collections/articles',
  checklists: 'collections/articles',
  dossier: 'collections/dossiers',
  terms: 'collections/terms',
  framework: 'globals/theoretical-framework',
  policy: 'globals/editorial-policy',
  about: 'globals/about',
}

/** The launch content gate (P6-07; Doc 2 §15), for the Super Admin: what is met, what is left. */
export async function LaunchWidget({ req }: WidgetServerProps) {
  const state = await launchState(req)
  if (!state) return null
  const { results, excepted } = state
  const left = results.filter((r) => !r.ok).length
  return (
    <Widget id="launch" title={t.label}>
      <p className="mk-widget__lead">{left ? t.left(left, results.length) : t.ready}</p>
      <table className="mk-widget__table mk-widget__table--indicators">
        <caption>{t.caption}</caption>
        <thead>
          <tr>
            <th scope="col">{t.condition}</th>
            <th scope="col">{t.state}</th>
          </tr>
        </thead>
        <tbody>
          {results.map(({ item, ok, count }) => (
            <tr key={item}>
              <th scope="row">
                <Link href={`${adminRoute(req)}/${WHERE[item]}`} prefetch={false}>
                  {t.items[item]}
                </Link>
                {item === 'reviews' && excepted ? (
                  <span className="mk-widget__meta">{t.excepted(excepted)}</span>
                ) : null}
              </th>
              <td>
                <span className="mk-stage" data-stage={ok ? 'published' : 'draft'}>
                  <Gate stage={ok ? 'published' : 'draft'} />
                  <span>
                    {ok ? t.met : t.unmet}
                    {count?.of ? ` (${count.met}/${count.of})` : null}
                  </span>
                </span>
              </td>
            </tr>
          ))}
        </tbody>
      </table>
      <p className="mk-widget__note">{t.byHand}</p>
    </Widget>
  )
}

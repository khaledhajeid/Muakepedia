import { Link } from '@payloadcms/ui'
import type { WidgetServerProps } from 'payload'

import { StageGate } from '@/components/admin/StageGate'
import { latestArticles } from '@/dashboard/data'
import { ar } from '@/i18n/ar'

import { adminRoute, articleHref, daysAgo, Empty, Widget } from './shared'

const t = ar.dashboard.latest

/** The articles saved last, each with its stage as a gate (P6-08). */
export async function LatestWidget({ req }: WidgetServerProps) {
  const articles = await latestArticles(req)
  if (!articles) return null
  return (
    <Widget
      id="latest"
      title={t.label}
      more={
        articles.length
          ? { href: `${adminRoute(req)}/collections/articles`, label: t.all }
          : undefined
      }
    >
      {articles.length ? (
        <ul className="mk-latest">
          {articles.map((a) => (
            <li key={a.id}>
              <Link href={articleHref(req, a.id)} prefetch={false}>
                {a.titleAr || ar.dashboard.untitled}
              </Link>
              <StageGate stage={a.stage} edited={a.edited} offSite={a.offSite} />
              <span className="mk-latest__when">{daysAgo(a.updatedAt)}</span>
            </li>
          ))}
        </ul>
      ) : (
        <Empty>{t.none}</Empty>
      )}
    </Widget>
  )
}

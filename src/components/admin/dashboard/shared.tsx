import { Link } from '@payloadcms/ui'
import type { PayloadRequest } from 'payload'
import type { ReactNode } from 'react'

import { ar } from '@/i18n/ar'

const t = ar.dashboard

const dateFormat = new Intl.DateTimeFormat('ar', { dateStyle: 'medium' })
const DAY = 24 * 60 * 60 * 1000

export const formatDate = (iso: string | null | undefined) =>
  iso ? dateFormat.format(new Date(iso)) : ''

/** "منذ ٣ أيام", "أمس", "اليوم": whole days between `iso` and now. */
export function daysAgo(iso: string | null | undefined, now = Date.now()) {
  if (!iso) return ''
  const days = Math.round((Date.parse(iso) - now) / DAY)
  return new Intl.RelativeTimeFormat('ar', { numeric: 'auto' }).format(days, 'day')
}

export const adminRoute = (req: PayloadRequest) => req.payload.config.routes.admin

export const articleHref = (req: PayloadRequest, id: number) =>
  `${adminRoute(req)}/collections/articles/${id}`

/** A dashboard widget: its heading (with an optional count and link to the whole list), then its body. */
export function Widget({
  id,
  title,
  count,
  children,
  more,
}: {
  id: string
  title: string
  count?: number
  children: ReactNode
  more?: { href: string; label: string }
}) {
  return (
    <section className="mk-widget" aria-labelledby={`mk-widget-${id}`}>
      <header className="mk-widget__head">
        <h2 className="mk-widget__title" id={`mk-widget-${id}`}>
          {title}
        </h2>
        {count ? <span className="mk-widget__count">{count}</span> : null}
        {more ? (
          <Link className="mk-widget__more" href={more.href} prefetch={false}>
            {more.label}
          </Link>
        ) : null}
      </header>
      {children}
    </section>
  )
}

/** One row of a widget's list: the linked title, then quieter details. */
export function Row({
  href,
  title,
  children,
}: {
  href: string
  title: ReactNode
  children?: ReactNode
}) {
  return (
    <li className="mk-widget__row">
      <Link href={href} prefetch={false}>
        {title || t.untitled}
      </Link>
      {children ? <span className="mk-widget__meta">{children}</span> : null}
    </li>
  )
}

export const Empty = ({ children }: { children: ReactNode }) => (
  <p className="mk-widget__empty">{children}</p>
)

/** "و٣ غيرها" under a list cut at its limit. */
export const More = ({ shown, total }: { shown: number; total: number }) =>
  total > shown ? <p className="mk-widget__note">{t.more(total - shown)}</p> : null

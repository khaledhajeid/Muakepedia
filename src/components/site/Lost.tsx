import Link from 'next/link'
import type { ReactNode } from 'react'

import { ar } from '@/i18n/ar'

import { INDEX_PATH, TREE_PATH } from './nav'
import { SearchForm } from './SearchForm'

const t = ar.errorPages

/** The ways on from a page that isn't there: the start page, the tree and the A–Z index. */
export function LostWays() {
  const links = [
    { href: '/', label: t.home },
    { href: TREE_PATH, label: ar.treePage.nav },
    { href: INDEX_PATH, label: ar.azPage.nav },
  ]
  return (
    <nav aria-label={t.ways} className="mk-lost__ways">
      <ul>
        {links.map((l) => (
          <li key={l.href}>
            <Link href={l.href}>{l.label}</Link>
          </li>
        ))}
      </ul>
    </nav>
  )
}

/**
 * The frame of the not-found and error pages (P3-19): a centered title block like the
 * search page's, what happened and what to do, the search field, then the ways on. `children`
 * goes between the text and the search (the error page's reference and retry).
 */
export function LostPage({
  title,
  body,
  query,
  children,
}: {
  title: string
  body: string
  query?: string
  children?: ReactNode
}) {
  return (
    <div className="mk-lost mx-auto max-w-page px-5 pt-16 pb-20 sm:px-8 sm:pt-20">
      <h1 className="text-center text-4xl font-bold text-balance text-rubric">{title}</h1>
      <p className="mk-lost__body">{body}</p>
      {children}
      <div className="mt-10">
        <SearchForm id="lost-search" defaultValue={query} />
      </div>
      <LostWays />
    </div>
  )
}

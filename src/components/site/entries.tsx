import Link from 'next/link'
import type { ReactNode } from 'react'

import { ar } from '@/i18n/site'
import type { ArticleTeaser } from '@/lib/home'

import { TREE_PATH } from './nav'

/*
 * The edition's entry lists (DESIGN.md "Article entries"), shared by the home and the node
 * pages: a section opened by the apparatus rule, and articles as entries, never cards.
 */

export const dateFormat = new Intl.DateTimeFormat('ar-u-nu-arab', {
  dateStyle: 'long',
  timeZone: 'Asia/Riyadh',
})

/** A section: the short full-ink apparatus rule, a rubric title and its muted note. */
export function Section({
  id,
  title,
  note,
  size = 'lg',
  children,
}: {
  id: string
  title: string
  note?: string
  /** `md` for the sections of an inner page, under its own title. */
  size?: 'md' | 'lg'
  children: ReactNode
}) {
  return (
    <section aria-labelledby={id} className="mx-auto mt-20 w-full max-w-4xl first:mt-4">
      <hr className="mb-8 w-24 border-0 border-t border-rule-strong" />
      <div className="flex flex-wrap items-baseline justify-between gap-x-6 gap-y-1">
        <h2 id={id} className={`font-bold text-rubric ${size === 'lg' ? 'text-3xl' : 'text-2xl'}`}>
          {title}
        </h2>
        {note && <p className="font-label text-sm text-ink-muted">{note}</p>}
      </div>
      {children}
    </section>
  )
}

/** An article's apparatus line: domain, publication date, code. */
export function Apparatus({ article }: { article: ArticleTeaser }) {
  return (
    <p className="mt-2 flex flex-wrap items-baseline gap-x-3 font-label text-sm text-ink-muted">
      {article.domain && <span>{article.domain}</span>}
      {article.publishedAt && (
        <time dateTime={article.publishedAt}>
          <span className="sr-only">{ar.home.publishedOn} </span>
          {dateFormat.format(new Date(article.publishedAt))}
        </time>
      )}
      <span lang="en" dir="ltr" className="text-xs tracking-[0.08em] tabular-nums">
        {article.code}
      </span>
    </p>
  )
}

/** Articles as a list of titles, each over its apparatus line; `ordered` when by date. */
export function ArticleList({
  articles,
  ordered = false,
}: {
  articles: ArticleTeaser[]
  ordered?: boolean
}) {
  const List = ordered ? 'ol' : 'ul'
  return (
    <List role="list" className="mt-2">
      {articles.map((article) => (
        <li key={article.id} className="border-b border-rule py-4">
          <Link
            href={article.href}
            className="text-xl text-ink no-underline hover:text-rubric hover:underline"
          >
            {article.title}
          </Link>
          <Apparatus article={article} />
        </li>
      ))}
    </List>
  )
}

/**
 * What a page says while it has nothing to list (P3-21): the notice at lead size in the
 * measure under a full-ink rule, centered under the title block, then the way on to the
 * classification tree, which always has something to read.
 */
export function EmptyNotice({ children }: { children: ReactNode }) {
  return (
    <div
      data-empty=""
      className="mx-auto max-w-measure border-t border-rule-strong pt-6 text-center"
    >
      <p className="text-lg leading-loose text-pretty">{children}</p>
      <p className="mt-4 font-label">
        <Link href={TREE_PATH} className="inline-flex min-h-11 items-center">
          {ar.search.browseTree}
        </Link>
      </p>
    </div>
  )
}

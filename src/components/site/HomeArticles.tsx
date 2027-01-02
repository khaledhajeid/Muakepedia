import Link from 'next/link'

import { FieldGate } from '@/brand/FieldGate'
import { fieldColors } from '@/brand/gates'
import { ar } from '@/i18n/site'
import type { ArticleTeaser } from '@/lib/home'

import { dateFormat } from './entries'

/** An article's field and the day it came out. */
function Facts({ article, className }: { article: ArticleTeaser; className: string }) {
  return (
    <p className={`flex flex-wrap gap-x-4 ${className}`}>
      {article.domain && <span>{article.domain}</span>}
      {article.publishedAt && (
        <time dateTime={article.publishedAt}>
          <span className="sr-only">{ar.home.publishedOn} </span>
          {dateFormat.format(new Date(article.publishedAt))}
        </time>
      )}
    </p>
  )
}

/** The editors' first choice: a panel in its field's colour, the field's gate at its edge. */
export function LeadArticle({ article }: { article: ArticleTeaser }) {
  const { gate } = fieldColors(article.domainCode)
  return (
    <article
      className="group relative grid items-end gap-x-10 overflow-hidden rounded-3xl text-white sm:grid-cols-[minmax(0,1fr)_minmax(9rem,14rem)]"
      style={{ backgroundColor: gate }}
    >
      <div className="self-center px-6 pt-8 pb-6 sm:px-10 sm:py-12">
        <h3 className="text-[clamp(1.5rem,3.2vw,2.25rem)] leading-snug font-bold">
          <Link
            href={article.href}
            className="text-white no-underline after:absolute after:inset-0 hover:text-white hover:underline focus-visible:outline-white"
          >
            {article.title}
          </Link>
        </h3>
        {article.summary && (
          <p className="mt-4 line-clamp-4 max-w-measure text-lg text-pretty">{article.summary}</p>
        )}
        <Facts article={article} className="mt-5" />
      </div>
      <FieldGate
        code={article.domainCode}
        inverse
        height={120}
        className="mx-auto block w-32 origin-bottom transition-transform duration-300 ease-out group-hover:scale-y-105 sm:w-full sm:pe-10"
      />
    </article>
  )
}

/** Articles by title, each beside its field's gate. */
export function ArticleRows({
  articles,
  summaries = false,
  ordered = false,
}: {
  articles: ArticleTeaser[]
  summaries?: boolean
  /** By date. */
  ordered?: boolean
}) {
  const List = ordered ? 'ol' : 'ul'
  return (
    <List role="list" className="-mx-4 grid gap-x-6 gap-y-2 md:grid-cols-2">
      {articles.map((article) => (
        <li
          key={article.id}
          className="group relative flex gap-4 rounded-2xl p-4 transition-colors duration-150 hover:bg-ground"
        >
          <FieldGate
            code={article.domainCode}
            height={122}
            className="mt-1 block w-12 shrink-0 self-start"
          />
          <div className="min-w-0">
            <h3 className="text-lg leading-normal font-bold">
              <Link
                href={article.href}
                className="text-ink no-underline after:absolute after:inset-0 after:rounded-2xl group-hover:text-rubric"
              >
                {article.title}
              </Link>
            </h3>
            {summaries && article.summary && <p className="mt-1 line-clamp-2">{article.summary}</p>}
            <Facts article={article} className="mt-1 text-[0.9375rem] text-ink-muted" />
          </div>
        </li>
      ))}
    </List>
  )
}

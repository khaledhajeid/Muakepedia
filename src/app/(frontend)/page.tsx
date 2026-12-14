import config from '@payload-config'
import Link from 'next/link'
import { getPayload } from 'payload'
import type { CSSProperties, ReactNode } from 'react'

import { SearchForm } from '@/components/site/SearchForm'
import { displayVersion } from '@/editorial/versions'
import { ar } from '@/i18n/ar'
import { type ArticleTeaser, loadHome } from '@/lib/home'

// Featured articles leave on their own date and new ones appear: rebuilt every five
// minutes until on-demand revalidation on publish lands (P3-20).
export const revalidate = 300

const dateFormat = new Intl.DateTimeFormat('ar-u-nu-arab', {
  dateStyle: 'long',
  timeZone: 'Asia/Riyadh',
})

/** A home section: the short full-ink apparatus rule, a rubric title and its muted note. */
function Section({
  id,
  title,
  note,
  children,
}: {
  id: string
  title: string
  note: string
  children: ReactNode
}) {
  return (
    <section aria-labelledby={id} className="mx-auto mt-20 w-full max-w-4xl first:mt-4">
      <hr className="mb-8 w-24 border-0 border-t border-rule-strong" />
      <div className="flex flex-wrap items-baseline justify-between gap-x-6 gap-y-1">
        <h2 id={id} className="text-3xl font-bold text-rubric">
          {title}
        </h2>
        <p className="font-label text-sm text-ink-muted">{note}</p>
      </div>
      {children}
    </section>
  )
}

/** An article's apparatus line: domain, publication date, code. */
function Apparatus({ article }: { article: ArticleTeaser }) {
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

export default async function HomePage() {
  const home = await loadHome(await getPayload({ config }))

  return (
    <div className="mx-auto max-w-page px-5 sm:px-8">
      <section className="pt-16 pb-14 text-center sm:pt-24 sm:pb-20" aria-labelledby="site-title">
        <h1
          id="site-title"
          className="text-[clamp(2.5rem,7vw,4.75rem)] leading-[1.35] font-bold text-rubric"
        >
          {home.title}
        </h1>
        <p lang="en" dir="ltr" className="mt-1 text-base tracking-[0.08em] text-ink-muted">
          {ar.site.latinName}
        </p>
        <p className="mx-auto mt-6 max-w-measure text-xl leading-loose text-balance whitespace-pre-line">
          {home.text}
        </p>
        <ul className="mx-auto mt-6 flex max-w-measure flex-wrap justify-center gap-x-6 gap-y-1 border-y border-rule py-2 font-label text-sm text-ink-muted">
          {ar.site.provenance.map((fact) => (
            <li key={fact}>{fact}</li>
          ))}
        </ul>
        <div className="mt-12">
          <SearchForm />
        </div>
      </section>

      <div className="flex flex-col">
        <Section
          id="domains-heading"
          title={ar.home.domainsHeading}
          note={ar.home.domainsNote(displayVersion(home.treeVersion))}
        >
          <ul
            className="mt-6 grid gap-x-12 sm:grid-flow-col sm:grid-cols-2 sm:grid-rows-[repeat(var(--rows),auto)]"
            style={{ '--rows': Math.ceil(home.domains.length / 2) } as CSSProperties}
          >
            {home.domains.map((domain) => (
              <li
                key={domain.code}
                className="flex items-baseline justify-between gap-4 border-b border-rule py-4"
              >
                <span className="text-xl">{domain.name}</span>
                <span
                  lang="en"
                  dir="ltr"
                  className="shrink-0 text-xs tracking-[0.08em] text-ink-muted tabular-nums"
                >
                  {domain.code}
                </span>
              </li>
            ))}
          </ul>
        </Section>

        {home.featured.length > 0 && (
          <Section
            id="featured-heading"
            title={ar.home.featuredHeading}
            note={ar.home.featuredNote}
          >
            <ul className="mt-2 grid gap-x-12 md:grid-cols-2">
              {home.featured.map((article) => (
                <li key={article.id} className="border-b border-rule py-6">
                  <h3 className="text-2xl leading-snug font-bold">
                    <Link
                      href={article.href}
                      className="text-rubric no-underline hover:text-rubric-hover hover:underline"
                    >
                      {article.title}
                    </Link>
                  </h3>
                  {article.summary && (
                    <p className="mt-2 line-clamp-3 text-lg leading-loose">{article.summary}</p>
                  )}
                  <Apparatus article={article} />
                </li>
              ))}
            </ul>
          </Section>
        )}

        {home.latest.length > 0 && (
          <Section id="latest-heading" title={ar.home.latestHeading} note={ar.home.latestNote}>
            <ol className="mt-2">
              {home.latest.map((article) => (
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
            </ol>
          </Section>
        )}
      </div>
    </div>
  )
}

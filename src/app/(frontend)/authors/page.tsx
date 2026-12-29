import config from '@payload-config'
import type { Metadata } from 'next'
import Link from 'next/link'
import { getPayload } from 'payload'

import { EmptyNotice } from '@/components/site/entries'
import { AUTHORS_PATH } from '@/components/site/nav'
import { ar } from '@/i18n/ar'
import { loadAuthorIndex } from '@/lib/authorPage'

const t = ar.authorPage

export const metadata: Metadata = {
  title: t.title,
  description: t.intro,
  alternates: { canonical: AUTHORS_PATH },
}

// Cached, and rebuilt on the next visit after a publish (src/lib/revalidate.ts); hourly at the
// latest.
export const revalidate = 3600

/**
 * The authors (P3-15): everyone a public article credits, by name in the A–Z index's order,
 * as rows — the name over the author's title and affiliation, the article count at the end.
 */
export default async function AuthorsPage() {
  const authors = await loadAuthorIndex(await getPayload({ config }))

  return (
    <div className="mx-auto max-w-page px-5 sm:px-8">
      <header className="mx-auto max-w-measure pt-16 pb-10 text-center sm:pt-20">
        <h1 className="text-4xl leading-tight font-bold text-rubric">{t.title}</h1>
        <p className="mt-6 text-lg leading-loose text-balance">{t.intro}</p>
        {authors.length > 0 && (
          <p className="mt-6 border-y border-rule py-2 font-label text-sm text-ink-muted">
            {t.authors(authors.length)}
          </p>
        )}
      </header>

      <div className="mx-auto max-w-4xl pb-8">
        {authors.length > 0 ? (
          <ul role="list" className="border-t border-rule-strong">
            {authors.map((a) => (
              <li
                key={a.id}
                className="flex flex-col gap-y-1 border-b border-rule py-4 sm:flex-row sm:items-baseline sm:justify-between sm:gap-x-6"
              >
                <span className="min-w-0">
                  <Link
                    href={a.href}
                    className="text-xl text-ink no-underline hover:text-rubric hover:underline"
                  >
                    {a.nameAr}
                  </Link>
                  {(a.role || a.nameEn) && (
                    <span className="mt-1 flex flex-wrap items-baseline gap-x-3 text-base text-ink-muted">
                      {a.role && <span>{a.role}</span>}
                      {a.nameEn && (
                        <span lang="en" dir="ltr" className="font-label text-sm">
                          {a.nameEn}
                        </span>
                      )}
                    </span>
                  )}
                </span>
                <span className="shrink-0 font-label text-sm text-ink-muted">
                  {ar.counts.articles(a.count)}
                </span>
              </li>
            ))}
          </ul>
        ) : (
          <EmptyNotice>{t.empty}</EmptyNotice>
        )}
      </div>
    </div>
  )
}

import config from '@payload-config'
import type { Metadata } from 'next'
import Link from 'next/link'
import { getPayload } from 'payload'

import { EmptyNotice } from '@/components/site/entries'
import { LetterStrip } from '@/components/site/LetterStrip'
import { INDEX_PATH } from '@/components/site/nav'
import { ar } from '@/i18n/ar'
import { letterAnchor, OTHER, type LetterGroup } from '@/lib/alphabet'
import { loadAzIndex, type IndexEntry } from '@/lib/azIndex'

const t = ar.azPage

export const metadata: Metadata = {
  title: t.title,
  description: t.intro,
  alternates: { canonical: INDEX_PATH },
}

// Cached, and rebuilt on the next visit after a publish (src/lib/revalidate.ts); hourly at the
// latest.
export const revalidate = 3600

/**
 * One letter's group, set like a dictionary's: the rubric initial in the start column under
 * the full-ink rule, with its count and the way back to the letters; the entries beside it
 * in two columns that read down. Below 48rem the initial sits above its entries.
 */
function Group({ group }: { group: LetterGroup<IndexEntry> }) {
  const id = letterAnchor(group.letter)
  const other = group.letter === OTHER
  return (
    <section
      aria-labelledby={id}
      className="mt-12 grid scroll-mt-6 gap-x-10 first:mt-10 md:grid-cols-[6rem_minmax(0,1fr)]"
    >
      <div className="flex items-baseline justify-between gap-x-6 md:block">
        <div>
          <hr className="mb-4 w-24 border-0 border-t border-rule-strong" />
          <h2
            id={id}
            className={`font-bold text-rubric ${other ? 'text-3xl leading-tight' : 'text-5xl leading-tight'}`}
          >
            {other ? t.other : group.letter}
          </h2>
        </div>
        <p className="flex flex-wrap items-baseline gap-x-4 font-label text-sm text-ink-muted md:mt-2 md:flex-col md:gap-y-1">
          {other && <span>{t.otherHeading}</span>}
          <span>{ar.counts.articles(group.entries.length)}</span>
          <a
            href="#letters"
            className="inline-flex min-h-6 items-center text-rubric no-underline hover:underline"
          >
            {t.backToLetters}
          </a>
        </p>
      </div>
      <ul role="list" className="mt-2 gap-x-12 sm:columns-2 md:mt-0">
        {group.entries.map((entry) => (
          <li key={entry.id} className="break-inside-avoid border-b border-rule py-3">
            <Link
              href={entry.href}
              className="text-xl text-ink no-underline hover:text-rubric hover:underline"
            >
              {entry.title}
            </Link>
            <p className="mt-1 flex flex-wrap items-baseline gap-x-3 font-label text-sm text-ink-muted">
              {entry.domain && <span>{entry.domain}</span>}
              {entry.titleEn && (
                <span lang="en" dir="ltr">
                  {entry.titleEn}
                </span>
              )}
              <span lang="en" dir="ltr" className="text-xs tracking-[0.08em] tabular-nums">
                {entry.code}
              </span>
            </p>
          </li>
        ))}
      </ul>
    </section>
  )
}

export default async function AzIndexPage() {
  const { groups, total } = await loadAzIndex(await getPayload({ config }))
  const counts = new Map(groups.map((g) => [g.letter, g.entries.length]))

  return (
    <div className="mx-auto max-w-page px-5 sm:px-8">
      <header className="mx-auto max-w-measure pt-16 pb-10 text-center sm:pt-20">
        <h1 className="text-4xl leading-tight font-bold text-rubric">{t.title}</h1>
        <p className="mt-6 text-lg leading-loose text-balance">{t.intro}</p>
        {total > 0 && (
          <p className="mt-6 border-y border-rule py-2 font-label text-sm text-ink-muted">
            {ar.counts.articles(total)}
          </p>
        )}
      </header>

      <div className="mx-auto max-w-4xl pb-8">
        {total > 0 ? (
          <>
            <div id="letters" className="scroll-mt-6">
              <LetterStrip counts={counts} />
            </div>
            {groups.map((group) => (
              <Group key={group.letter} group={group} />
            ))}
          </>
        ) : (
          <EmptyNotice>{t.empty}</EmptyNotice>
        )}
      </div>
    </div>
  )
}

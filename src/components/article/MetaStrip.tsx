import Link from 'next/link'
import type { ReactNode } from 'react'

import { displayVersion } from '@/editorial/versions'
import { ar } from '@/i18n/site'
import type { MetaFacts } from '@/lib/articlePage'
import { publicPaths } from '@/lib/publicPaths'
import type { Article } from '@/payload-types'

const t = ar.articlePage

const dateFormat = new Intl.DateTimeFormat('ar-u-nu-arab', {
  dateStyle: 'long',
  timeZone: 'Asia/Riyadh',
})
const date = (iso: string) => <time dateTime={iso}>{dateFormat.format(new Date(iso))}</time>

function Fact({ term, children }: { term: string; children: ReactNode }) {
  return (
    <div className="mk-meta__fact">
      <dt>{term}</dt>
      <dd>{children}</dd>
    </div>
  )
}

/**
 * The article's facts under its title (P3-05): code, level, version (linking to its fixed,
 * citable address), publication and last review, the review it passed, reading time. Each
 * shows only when true of this article.
 */
export function MetaStrip({
  article,
  facts,
  minutes,
}: {
  article: Pick<Article, 'code' | 'level' | 'versionNumber' | 'reviewLevel'>
  facts: MetaFacts
  minutes: number
}) {
  const { code, level, versionNumber: version, reviewLevel } = article
  // No recorded review is no fact about the article, so it isn't shown (P3-21).
  const reviewed = reviewLevel && reviewLevel !== 'none' ? reviewLevel : null
  return (
    <dl className="mk-meta">
      {code && (
        <Fact term={t.code}>
          <span lang="en" dir="ltr" className="mk-meta__code">
            {code}
          </span>
        </Fact>
      )}
      {level && <Fact term={t.level}>{ar.articleLevels[level]}</Fact>}
      {code && version && (
        <Fact term={t.version}>
          <Link
            href={publicPaths.articleVersion(code, version)}
            aria-label={t.versionLink(displayVersion(version))}
          >
            {displayVersion(version)}
          </Link>
        </Fact>
      )}
      {facts.publishedAt && <Fact term={t.published}>{date(facts.publishedAt)}</Fact>}
      {facts.reviewedAt && <Fact term={t.reviewed}>{date(facts.reviewedAt)}</Fact>}
      {(reviewed || facts.reviewDue) && (
        <Fact term={t.review}>
          {reviewed && <strong className="mk-meta__review">{t.reviewLevels[reviewed]}</strong>}
          {facts.reviewDue && <span className="mk-meta__due">{t.reviewDue}</span>}
        </Fact>
      )}
      {minutes > 0 && <Fact term={t.reading}>{ar.article.readingTime(minutes)}</Fact>}
    </dl>
  )
}

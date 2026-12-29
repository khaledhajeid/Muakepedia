import config from '@payload-config'
import type { Metadata } from 'next'
import Link from 'next/link'
import { notFound } from 'next/navigation'
import { getPayload } from 'payload'
import { cache } from 'react'

import { WithdrawalNotice } from '@/components/article/WithdrawalNotice'
import { ActionBar } from '@/components/article/ActionBar'
import {
  apparatusContents,
  ArticleLinksSection,
  CreditsSection,
  PrintSource,
  VersionsSection,
} from '@/components/article/Apparatus'
import { ArticleMain } from '@/components/article/ArticleMain'
import { Byline } from '@/components/article/Byline'
import { Bibliography } from '@/components/body/Bibliography'
import { ArticleBody, articleContents, bodyContext, Footnotes } from '@/components/body/render'
import { displayVersion } from '@/editorial/versions'
import { sendFeedback } from '@/feedback/action'
import { feedbackSiteKey } from '@/feedback/config'
import { ar } from '@/i18n/ar'
import { loadArticleVersion } from '@/lib/articleVersion'
import { articleCitations } from '@/lib/cite/article'
import { loadShellSettings } from '@/lib/loadSiteSettings'
import { publicPaths } from '@/lib/publicPaths'
import { loadTombstoneByCode } from '@/lib/tombstone'
import { loadWithdrawalNotice } from '@/lib/withdrawal'

import 'katex/dist/katex.min.css'
import '../../../../article.css'

const t = ar.articleVersion

// Cached, built on first visit and rebuilt on the next visit after a publish, a withdrawal or
// an archive (src/lib/revalidate.ts); hourly at the latest.
export const revalidate = 3600

export async function generateStaticParams() {
  return []
}

type Params = { params: Promise<{ code: string; version: string }> }

const load = cache(async (code: string, version: string) =>
  loadArticleVersion(await getPayload({ config }), code, version),
)

/** A withdrawn article's versions all show its withdrawal notice (P2-20). */
const loadNotice = cache(async (code: string) =>
  loadWithdrawalNotice(await getPayload({ config }), code),
)

const dateFormat = new Intl.DateTimeFormat('ar-u-nu-arab', {
  dateStyle: 'long',
  timeZone: 'Asia/Riyadh',
})
const formatDate = (iso: string) => dateFormat.format(new Date(iso))

export async function generateMetadata({ params }: Params): Promise<Metadata> {
  const { code, version } = await params
  const fixed = await load(code, version)
  if (!fixed) {
    const notice = await loadNotice(code)
    if (notice) return { title: `${notice.titleAr} — ${ar.withdrawals.notice.label}` }
    const tombstone = await loadTombstoneByCode(await getPayload({ config }), code)
    return tombstone ? { title: ar.errorPages.tombstone.title(tombstone.titleAr) } : {}
  }
  return {
    title: t.pageTitle(fixed.article.titleAr, displayVersion(fixed.version)),
    // The article's own page is the one to index; versions are for citing.
    robots: { index: false, follow: true },
  }
}

/**
 * One published version of an article, fixed and citable (P2-19): what readers saw at that
 * version, with the version, its date and, when it has been superseded, the correction
 * notices published since and the way to the current version.
 */
export default async function ArticleVersionPage({ params }: Params) {
  const { code, version } = await params
  const fixed = await load(code, version)
  if (!fixed) {
    const notice = await loadNotice(code)
    if (notice) return <WithdrawalNotice notice={notice} />
    // An archived article's versions lead to its tombstone (not-found.tsx, P3-19).
    notFound()
  }

  const { article, authors, infobox, lead, data, links, current, publishedOn, laterNotices } = fixed
  const { email } = await loadShellSettings()
  const siteKey = feedbackSiteKey()
  const earlier = current !== fixed.version
  const ctx = bodyContext(article.body, data)
  // This version, at its own fixed address: what is shared is what is cited.
  const citations = articleCitations({
    code: article.code ?? code,
    version: fixed.version,
    date: publishedOn,
    titleAr: article.titleAr,
    authors: authors.map((a) => a.nameAr),
  })

  return (
    <article className="mk-article mx-auto max-w-page px-5 pb-16 sm:px-8">
      <div className="mk-version">
        <p className="mk-preview-strip mk-version__strip">
          <strong>{t.version(displayVersion(fixed.version))}</strong>
          {publishedOn && (
            <time dateTime={publishedOn}>{t.publishedOn(formatDate(publishedOn))}</time>
          )}
          <span lang="en" dir="ltr">
            {article.code}
          </span>
          <span>{earlier ? t.earlier : t.current}</span>
          {earlier && article.code && (
            <Link href={publicPaths.articleVersion(article.code, current)}>
              {t.goCurrent(displayVersion(current))}
            </Link>
          )}
        </p>
        {laterNotices.length > 0 && (
          <section className="mk-version__notices" aria-labelledby="mk-version-notices">
            <h2 id="mk-version-notices">{t.corrections}</h2>
            <ol role="list">
              {laterNotices.map((n) => (
                <li key={n.id ?? n.version}>
                  <p className="mk-version__when">
                    <time dateTime={n.date}>{formatDate(n.date)}</time>
                    <span>{t.correctionIn(displayVersion(n.version))}</span>
                  </p>
                  <p>{n.reason ?? n.note}</p>
                </li>
              ))}
            </ol>
          </section>
        )}
      </div>

      <header className="mk-article__head">
        <h1>{article.titleAr}</h1>
        {article.titleEn && (
          <p className="mk-article__title-en" lang="en" dir="ltr">
            {article.titleEn}
          </p>
        )}
        <Byline authors={authors} />
        <ActionBar
          title={article.titleAr}
          url={citations.url}
          citations={citations}
          article={article.code ?? code}
          send={sendFeedback}
          siteKey={siteKey}
        />
        <PrintSource code={article.code ?? code} version={fixed.version} url={citations.url} />
      </header>

      <ArticleMain
        lead={lead}
        summary={article.summary}
        infobox={infobox}
        contents={articleContents(article.body, ctx, apparatusContents(links, fixed.history))}
      >
        <ArticleBody state={article.body} ctx={ctx} />
        <Footnotes state={article.body} ctx={ctx} />
        <Bibliography data={data} citations={ctx.citedFrom} />
        <ArticleLinksSection links={links} />
        <CreditsSection article={article} contactEmail={email} feedbackOpen={!!siteKey} />
        <VersionsSection
          code={article.code ?? code}
          changelog={fixed.history}
          current={fixed.version}
        />
      </ArticleMain>
    </article>
  )
}

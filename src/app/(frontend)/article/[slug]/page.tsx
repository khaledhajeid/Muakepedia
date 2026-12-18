import config from '@payload-config'
import type { Metadata } from 'next'
import { notFound, permanentRedirect } from 'next/navigation'
import { getPayload } from 'payload'
import { cache } from 'react'

import { ActionBar } from '@/components/article/ActionBar'
import { Byline } from '@/components/article/Byline'
import { MetaStrip } from '@/components/article/MetaStrip'
import { WithdrawalNotice } from '@/components/article/WithdrawalNotice'
import { Bibliography } from '@/components/body/Bibliography'
import { Infobox } from '@/components/body/Infobox'
import { ArticleBody, bodyContext, Footnotes } from '@/components/body/render'
import { Breadcrumbs } from '@/components/site/Breadcrumbs'
import { TREE_PATH } from '@/components/site/nav'
import { ar } from '@/i18n/ar'
import { loadArticlePage, metaFacts } from '@/lib/articlePage'
import { articleCitations, versionDate } from '@/lib/cite/article'
import { publicPaths } from '@/lib/publicPaths'
import { resolveArticleSlug } from '@/lib/redirects'
import { siteUrl } from '@/lib/siteUrl'
import { loadWithdrawalNoticeById } from '@/lib/withdrawal'

import 'katex/dist/katex.min.css'
import '../../article.css'

const t = ar.articlePage

// Read on every request: a withdrawal, an archive or a new version shows at once (P2-19,
// P2-20). Cached rendering with on-demand revalidation comes with P3-20.
export const dynamic = 'force-dynamic'

type Params = { params: Promise<{ slug: string }> }

const load = cache(async (slug: string) => {
  const payload = await getPayload({ config })
  const resolved = await resolveArticleSlug(payload, slug)
  // An old slug or a merged article: on to the current address.
  if (resolved.kind === 'redirect') return { kind: 'redirect' as const, to: resolved.to }
  if (resolved.kind !== 'article') return null
  const page = await loadArticlePage(payload, resolved.id)
  if (page) return { kind: 'page' as const, page }
  // Its address stays live with the notice in place of the text (P2-20).
  const notice = await loadWithdrawalNoticeById(payload, resolved.id)
  return notice ? { kind: 'withdrawn' as const, notice } : null
})

const LICENCE_URL = 'https://creativecommons.org/licenses/by-sa/4.0/'

export async function generateMetadata({ params }: Params): Promise<Metadata> {
  const found = await load((await params).slug)
  if (found?.kind === 'withdrawn')
    return {
      title: `${found.notice.titleAr} — ${ar.withdrawals.notice.label}`,
      robots: { index: false },
    }
  if (found?.kind !== 'page') return {}
  const { article, authors } = found.page
  const description = article.seo?.description?.trim() || article.summary?.trim() || undefined
  return {
    title: article.seo?.title?.trim() || article.titleAr,
    description,
    alternates: { canonical: publicPaths.article(article.slug!) },
    authors: authors.map((a) => ({ name: a.nameAr })),
    openGraph: {
      type: 'article',
      title: article.titleAr,
      description,
      locale: 'ar',
      publishedTime: article.publishedAt ?? undefined,
      modifiedTime: article.reviewedAt ?? undefined,
      authors: authors.map((a) => a.nameAr),
    },
  }
}

/**
 * An article's page (P3-05; docs/PLAN.md §7): its place in the tree, title, byline with the
 * authors' cards, the meta strip and the action bar (P3-06), then the text with its
 * infobox, notes and references. Later tasks add the lead figure and summary block (P3-07),
 * contents (P3-08), popovers (P3-09) and the cross-links and disclosures (P3-10).
 */
export default async function ArticlePage({ params }: Params) {
  const found = await load((await params).slug)
  if (!found) notFound()
  // Location headers are ASCII: the Arabic path is sent percent-encoded.
  if (found.kind === 'redirect') permanentRedirect(encodeURI(found.to))
  if (found.kind === 'withdrawn') return <WithdrawalNotice notice={found.notice} />

  const { article, authors, infobox, data, trail, minutes } = found.page
  const ctx = bodyContext(article.body, data)
  const url = new URL(publicPaths.article(article.slug!), siteUrl()).href
  // The live version, cited at its fixed address.
  const citations =
    article.code && article.versionNumber
      ? articleCitations({
          code: article.code,
          version: article.versionNumber,
          date: versionDate(article),
          titleAr: article.titleAr,
          authors: authors.map((a) => a.nameAr),
        })
      : undefined
  const crumbs = [
    { href: TREE_PATH, name: ar.treePage.nav },
    ...trail.map((n) => ({ href: publicPaths.node(n.code), name: n.nameAr })),
  ]
  const jsonLd = [
    {
      '@context': 'https://schema.org',
      '@type': 'Article',
      '@id': url,
      url,
      headline: article.titleAr,
      alternativeHeadline: article.titleEn ?? undefined,
      description: article.summary ?? undefined,
      inLanguage: 'ar',
      identifier: article.code ?? undefined,
      version: article.versionNumber ?? undefined,
      datePublished: article.publishedAt ?? undefined,
      dateModified: article.reviewedAt ?? undefined,
      author: authors.map((a) => ({ '@type': 'Person', name: a.nameAr })),
      license: LICENCE_URL,
      isPartOf: { '@type': 'WebSite', name: ar.site.name, url: siteUrl() },
    },
    {
      '@context': 'https://schema.org',
      '@type': 'BreadcrumbList',
      itemListElement: crumbs.map((c, i) => ({
        '@type': 'ListItem',
        position: i + 1,
        name: c.name,
        item: new URL(c.href, siteUrl()).href,
      })),
    },
  ]

  return (
    <article className="mk-article mx-auto max-w-page px-5 pb-16 sm:px-8">
      <script
        type="application/ld+json"
        // Escaped so no value can close the script element.
        dangerouslySetInnerHTML={{ __html: JSON.stringify(jsonLd).replace(/</g, '\\u003c') }}
      />
      <header className="mk-article__head">
        {trail.length > 0 && <Breadcrumbs label={t.trail} crumbs={crumbs} />}
        <h1>{article.titleAr}</h1>
        {article.titleEn && (
          <p className="mk-article__title-en" lang="en" dir="ltr">
            {article.titleEn}
          </p>
        )}
        <Byline authors={authors} />
        <MetaStrip article={article} facts={metaFacts(article)} minutes={minutes} />
        {/* Suggest edit joins with its endpoint (P4-01, `SUGGESTIONS_OPEN`). */}
        <ActionBar
          title={article.titleAr}
          url={url}
          citations={citations}
          article={article.code ?? ''}
        />
      </header>

      <div
        className={
          infobox?.entries.length ? 'mk-article__grid mk-article__grid--aside' : 'mk-article__grid'
        }
      >
        {infobox && (
          <Infobox title={infobox.title} entries={infobox.entries} nodes={infobox.nodes} />
        )}
        <div className="mk-article__text">
          {article.summary && <p className="mk-article__summary">{article.summary}</p>}
          <ArticleBody state={article.body} ctx={ctx} />
          <Footnotes state={article.body} ctx={ctx} />
          <Bibliography data={data} />
        </div>
      </div>
    </article>
  )
}

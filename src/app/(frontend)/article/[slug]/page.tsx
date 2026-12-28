import config from '@payload-config'
import type { Metadata } from 'next'
import { notFound, permanentRedirect } from 'next/navigation'
import { getPayload } from 'payload'
import { cache } from 'react'

import { ActionBar } from '@/components/article/ActionBar'
import {
  apparatusContents,
  ArticleLinksSection,
  CorrectionNotice,
  CreditsSection,
  LICENCE_URL,
  PrintSource,
  VersionsSection,
} from '@/components/article/Apparatus'
import { ArticleMain } from '@/components/article/ArticleMain'
import { Byline } from '@/components/article/Byline'
import { MetaStrip } from '@/components/article/MetaStrip'
import { WithdrawalNotice } from '@/components/article/WithdrawalNotice'
import { Bibliography } from '@/components/body/Bibliography'
import {
  ArticleBody,
  articleContents,
  bodyContext,
  Footnotes,
  type MediaView,
} from '@/components/body/render'
import { Breadcrumbs } from '@/components/site/Breadcrumbs'
import { JsonLd } from '@/components/site/JsonLd'
import { TREE_PATH } from '@/components/site/nav'
import { sendFeedback } from '@/feedback/action'
import { feedbackSiteKey } from '@/feedback/config'
import { ar } from '@/i18n/ar'
import { correctionNotice } from '@/lib/articleApparatus'
import { loadArticlePage, metaFacts } from '@/lib/articlePage'
import { articleCitations, versionDate } from '@/lib/cite/article'
import { publicPaths } from '@/lib/publicPaths'
import { loadShellSettings } from '@/lib/loadSiteSettings'
import { resolveArticleSlug } from '@/lib/redirects'
import { siteUrl } from '@/lib/siteUrl'
import { loadTombstoneBySlug } from '@/lib/tombstone'
import { loadWithdrawalNoticeById } from '@/lib/withdrawal'
import { relationId } from '@/access/roles'
import { publicImages } from '@/lib/publicImages'
import { absoluteUrl, breadcrumbLd, openGraph, organizationLd, twitter } from '@/seo/site'

import 'katex/dist/katex.min.css'
import '../../article.css'

const t = ar.articlePage

// Cached, built on first visit and rebuilt on the next visit after a publish, a withdrawal or
// an archive (src/lib/revalidate.ts); hourly at the latest.
export const revalidate = 3600

export async function generateStaticParams() {
  return []
}

type Params = { params: Promise<{ slug: string }> }

const load = cache(async (slug: string) => {
  const payload = await getPayload({ config })
  const resolved = await resolveArticleSlug(payload, slug)
  // An old slug or a merged article: on to the current address.
  if (resolved.kind === 'redirect') return { kind: 'redirect' as const, to: resolved.to }
  // Archived with nowhere to go: the tombstone (P3-19).
  if (resolved.kind === 'gone') {
    const tombstone = await loadTombstoneBySlug(payload, slug)
    return tombstone ? { kind: 'gone' as const, tombstone } : null
  }
  if (resolved.kind !== 'article') return null
  const page = await loadArticlePage(payload, resolved.id)
  if (page) return { kind: 'page' as const, page }
  // Its address stays live with the notice in place of the text (P2-20).
  const notice = await loadWithdrawalNoticeById(payload, resolved.id)
  return notice ? { kind: 'withdrawn' as const, notice } : null
})

export async function generateMetadata({ params }: Params): Promise<Metadata> {
  const found = await load((await params).slug)
  if (found?.kind === 'gone')
    return { title: ar.errorPages.tombstone.title(found.tombstone.titleAr) }
  if (found?.kind === 'withdrawn')
    return {
      title: `${found.notice.titleAr} — ${ar.withdrawals.notice.label}`,
      robots: { index: false },
    }
  if (found?.kind !== 'page') return {}
  const { article, authors, lead } = found.page
  const description = article.seo?.description?.trim() || article.summary?.trim() || undefined
  const image = await cardImage(article.seo?.image, lead)
  return {
    title: article.seo?.title?.trim() || article.titleAr,
    description,
    alternates: { canonical: publicPaths.article(article.slug!) },
    authors: authors.map((a) => ({ name: a.nameAr })),
    keywords: keywordsOf(article),
    openGraph: openGraph({
      type: 'article',
      title: article.titleAr,
      description,
      publishedTime: article.publishedAt ?? undefined,
      modifiedTime: article.reviewedAt ?? undefined,
      authors: authors.map((a) => a.nameAr),
      image,
    }),
    twitter: twitter(image),
  }
}

/** The article's keywords as written, empty ones left out. */
const keywordsOf = (article: { keywords?: string[] | null }) =>
  (article.keywords ?? []).map((k) => k.trim()).filter(Boolean)

/** An image chosen for sharing, read as a visitor: none until it is approved. */
const sharedImage = cache(
  async (id: number) => (await publicImages(await getPayload({ config }), [id])).get(id) ?? null,
)

/** The card image: the one chosen for sharing if the reader may see it, else the lead figure. */
async function cardImage(chosen: unknown, lead: MediaView | null): Promise<MediaView | null> {
  const id = relationId((chosen ?? null) as number | { id: number } | null)
  return (id != null ? await sharedImage(id) : null) ?? lead
}

/**
 * An article's page (P3-05; docs/PLAN.md §7): its place in the tree, title, byline with the
 * authors' cards, the meta strip and the action bar (P3-06), then the lead figure, the summary
 * and the infobox (P3-07), the contents and reading progress (P3-08), the text with its
 * notes and references and their leaves (P3-09), then its links, credits and disclosures, and
 * versions (P3-10). A version a substantial correction produced opens with its notice.
 */
export default async function ArticlePage({ params }: Params) {
  const found = await load((await params).slug)
  if (!found) notFound()
  // Location headers are ASCII: the Arabic path is sent percent-encoded.
  if (found.kind === 'redirect') permanentRedirect(encodeURI(found.to))
  if (found.kind === 'withdrawn') return <WithdrawalNotice notice={found.notice} />
  // Sent as a 404; this segment's not-found.tsx shows the tombstone.
  if (found.kind === 'gone') notFound()

  const { article, authors, infobox, lead, data, links, trail, minutes } = found.page
  const [{ email, socials }, image] = await Promise.all([
    loadShellSettings(),
    cardImage(article.seo?.image, lead),
  ])
  const ctx = bodyContext(article.body, data)
  const notice = correctionNotice(article.changelog, article.versionNumber)
  // Feedback names the article by its code; it is taken only once Turnstile is set up.
  const siteKey = article.code ? feedbackSiteKey() : undefined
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
      '@type': 'ScholarlyArticle',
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
      author: authors.map((a) => ({
        '@type': 'Person',
        name: a.nameAr,
        url: a.href ? new URL(a.href, siteUrl()).href : undefined,
      })),
      editor: article.scientificEditorName
        ? { '@type': 'Person', name: article.scientificEditorName }
        : undefined,
      keywords: keywordsOf(article).join('، ') || undefined,
      image: image ? absoluteUrl(image.url) : undefined,
      license: LICENCE_URL,
      publisher: organizationLd({ email, socials }),
      isPartOf: { '@id': absoluteUrl('/#website') },
    },
    breadcrumbLd(crumbs),
  ]

  return (
    <article className="mk-article mx-auto max-w-page px-5 pb-16 sm:px-8">
      <JsonLd data={jsonLd} />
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
        <ActionBar
          title={article.titleAr}
          url={url}
          citations={citations}
          article={article.code ?? ''}
          send={sendFeedback}
          siteKey={siteKey}
        />
        {notice && <CorrectionNotice entry={notice} />}
        {article.code && citations && (
          <PrintSource code={article.code} version={citations.version} url={citations.url} />
        )}
      </header>

      <ArticleMain
        lead={lead}
        summary={article.summary}
        infobox={infobox}
        contents={articleContents(article.body, ctx, apparatusContents(links, article.changelog))}
      >
        <ArticleBody state={article.body} ctx={ctx} />
        <Footnotes state={article.body} ctx={ctx} />
        <Bibliography data={data} citations={ctx.citedFrom} />
        <ArticleLinksSection links={links} />
        <CreditsSection article={article} contactEmail={email} feedbackOpen={!!siteKey} />
        <VersionsSection
          code={article.code}
          changelog={article.changelog}
          current={article.versionNumber}
        />
      </ArticleMain>
    </article>
  )
}

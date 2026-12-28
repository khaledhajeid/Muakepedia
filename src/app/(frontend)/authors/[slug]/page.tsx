import config from '@payload-config'
import type { Metadata } from 'next'
import Image from 'next/image'
import { notFound } from 'next/navigation'
import { getPayload } from 'payload'
import { cache } from 'react'

import { JsonLd } from '@/components/site/JsonLd'
import { openGraph, twitter } from '@/seo/site'
import { Breadcrumbs } from '@/components/site/Breadcrumbs'
import { ArticleList, Section } from '@/components/site/entries'
import { AUTHORS_PATH } from '@/components/site/nav'
import { ar } from '@/i18n/ar'
import { loadAuthorPage, roleOf } from '@/lib/authorPage'
import { orcidUrl } from '@/lib/orcid'
import { decodeSegment, publicPaths } from '@/lib/publicPaths'
import { siteUrl } from '@/lib/siteUrl'

const t = ar.authorPage

// Built on first visit and rebuilt on the next visit after a publish (src/lib/revalidate.ts);
// hourly at the latest.
export const revalidate = 3600

export async function generateStaticParams() {
  return []
}

type Params = { params: Promise<{ slug: string }> }

const load = cache(async (param: string) => {
  const slug = decodeSegment(param)
  if (!slug) return null
  return loadAuthorPage(await getPayload({ config }), slug)
})

/** Text as written: one paragraph per line the editor kept apart. */
const paragraphs = (text: string | null) =>
  (text ?? '')
    .split(/\n+/)
    .map((line) => line.trim())
    .filter(Boolean)

export async function generateMetadata({ params }: Params): Promise<Metadata> {
  const page = await load((await params).slug)
  if (!page) return {}
  const { author } = page
  return {
    title: author.nameAr,
    description: paragraphs(author.bio)[0] ?? t.description(author.nameAr),
    alternates: { canonical: publicPaths.author(author.slug) },
    openGraph: openGraph({ type: 'profile', title: author.nameAr, image: author.photo }),
    twitter: twitter(author.photo),
  }
}

/**
 * An author's page (P3-15; docs/PLAN.md §3.8): set like an entry's head — the trail back to
 * the authors, the portrait when there is an approved one, the name, its English form, the
 * author's title and affiliation and the label line (ORCID, article count) — then the bio in
 * the reading measure and the articles they wrote, newest first.
 */
export default async function AuthorPage({ params }: Params) {
  const page = await load((await params).slug)
  if (!page) notFound()

  const { author, articles } = page
  const url = new URL(publicPaths.author(author.slug), siteUrl()).href
  const role = roleOf(author)
  const jsonLd = {
    '@context': 'https://schema.org',
    '@type': 'ProfilePage',
    '@id': url,
    url,
    inLanguage: 'ar',
    mainEntity: {
      '@type': 'Person',
      name: author.nameAr,
      alternateName: author.nameEn ?? undefined,
      jobTitle: author.title ?? undefined,
      affiliation: author.affiliation
        ? { '@type': 'Organization', name: author.affiliation }
        : undefined,
      description: author.bio ?? undefined,
      image: author.photo ? new URL(author.photo.url, siteUrl()).href : undefined,
      sameAs: author.orcid ? [orcidUrl(author.orcid)] : undefined,
    },
  }

  return (
    <div className="mx-auto max-w-page px-5 pb-8 sm:px-8">
      <JsonLd data={jsonLd} />
      <header className="mx-auto max-w-measure pt-12 pb-10 text-center sm:pt-16">
        <Breadcrumbs label={t.trail} crumbs={[{ href: AUTHORS_PATH, name: t.nav }]} />
        {author.photo && (
          <Image
            src={author.photo.url}
            alt={author.photo.alt}
            width={author.photo.width}
            height={author.photo.height}
            sizes="8rem"
            loading="eager"
            fetchPriority="high"
            className="mx-auto mt-8 aspect-[4/5] w-32 object-cover"
          />
        )}
        <h1 className="mt-8 text-4xl leading-tight font-bold text-balance text-rubric">
          {author.nameAr}
        </h1>
        {author.nameEn && (
          <p lang="en" dir="ltr" className="mt-2 text-base tracking-[0.04em] text-ink-muted">
            {author.nameEn}
          </p>
        )}
        {role && <p className="mt-4 text-lg leading-relaxed text-balance">{role}</p>}
        <p className="mt-6 flex flex-wrap justify-center gap-x-4 gap-y-1 border-y border-rule py-2 font-label text-sm text-ink-muted">
          {author.orcid && (
            <span lang="en" dir="ltr">
              {t.orcid}{' '}
              <a
                href={orcidUrl(author.orcid)}
                rel="noopener noreferrer"
                className="text-rubric tabular-nums no-underline hover:text-rubric-hover hover:underline"
              >
                {author.orcid}
              </a>
            </span>
          )}
          <span>{ar.counts.articles(articles.length)}</span>
        </p>
      </header>

      {author.bio && (
        <section aria-labelledby="bio" className="mx-auto max-w-measure">
          <hr className="mb-3 w-24 border-0 border-t border-rule-strong" />
          <h2 id="bio" className="text-xl font-bold text-rubric">
            {t.bio}
          </h2>
          {paragraphs(author.bio).map((line, i) => (
            <p key={i} className="mt-3 text-xl leading-loose">
              {line}
            </p>
          ))}
        </section>
      )}

      <Section id="articles" title={t.articles} size="md">
        <ArticleList articles={articles} ordered />
      </Section>
    </div>
  )
}

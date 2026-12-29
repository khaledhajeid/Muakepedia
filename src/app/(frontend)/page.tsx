import config from '@payload-config'
import type { Metadata } from 'next'
import Link from 'next/link'
import { getPayload } from 'payload'
import type { CSSProperties } from 'react'

import { NewsletterForm } from '@/components/newsletter/NewsletterForm'
import { JsonLd } from '@/components/site/JsonLd'
import { Apparatus, ArticleList, Section } from '@/components/site/entries'
import { LetterStrip } from '@/components/site/LetterStrip'
import { INDEX_PATH } from '@/components/site/nav'
import { SEARCH_PATH, SearchForm } from '@/components/site/SearchForm'
import { displayVersion } from '@/editorial/versions'
import { newsletterSiteKey } from '@/feedback/config'
import { ar } from '@/i18n/ar'
import { loadHome } from '@/lib/home'
import { loadShellSettings } from '@/lib/loadSiteSettings'
import { publicPaths } from '@/lib/publicPaths'
import { subscribeNewsletter } from '@/newsletter/action'
import { organizationLd, websiteLd } from '@/seo/site'

// Rebuilt on the next visit after a publish (src/lib/revalidate.ts). Featured articles leave on
// their own end date with no save to announce it: hourly at the latest.
export const revalidate = 3600

export const metadata: Metadata = { alternates: { canonical: '/' } }

export default async function HomePage() {
  const [home, settings] = await Promise.all([
    loadHome(await getPayload({ config })),
    loadShellSettings(),
  ])
  const newsletter = home.showNewsletter ? newsletterSiteKey() : undefined

  return (
    <div className="mx-auto max-w-page px-5 sm:px-8">
      <JsonLd
        data={{
          '@context': 'https://schema.org',
          '@graph': [organizationLd(settings), websiteLd(SEARCH_PATH)],
        }}
      />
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
        <ul
          role="list"
          className="mx-auto mt-6 flex max-w-measure flex-wrap justify-center gap-x-6 gap-y-1 border-y border-rule py-2 font-label text-sm text-ink-muted"
        >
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
            role="list"
            className="mt-6 grid gap-x-12 sm:grid-flow-col sm:grid-cols-2 sm:grid-rows-[repeat(var(--rows),auto)]"
            style={{ '--rows': Math.ceil(home.domains.length / 2) } as CSSProperties}
          >
            {home.domains.map((domain) => (
              <li
                key={domain.code}
                className="flex items-baseline justify-between gap-4 border-b border-rule py-4"
              >
                {domain.linked ? (
                  <Link
                    href={publicPaths.node(domain.code)}
                    className="text-xl font-bold text-rubric no-underline hover:text-rubric-hover hover:underline"
                  >
                    {domain.name}
                  </Link>
                ) : (
                  <span className="text-xl">{domain.name}</span>
                )}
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
            <ul role="list" className="mt-2 grid gap-x-12 md:grid-cols-2">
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
            <ArticleList articles={home.latest} ordered />
          </Section>
        )}

        {home.index.length > 0 && (
          <Section
            id="index-heading"
            title={ar.azPage.homeHeading}
            note={ar.counts.articles(home.index.reduce((sum, l) => sum + l.count, 0))}
          >
            <div className="mt-6">
              <LetterStrip
                counts={new Map(home.index.map((l) => [l.letter, l.count]))}
                base={INDEX_PATH}
              />
            </div>
            <p className="mt-4 text-end font-label text-sm">
              <Link href={INDEX_PATH} className="text-rubric hover:text-rubric-hover">
                {ar.azPage.homeLink}
              </Link>
            </p>
          </Section>
        )}

        {newsletter && (
          <Section id="newsletter-heading" title={ar.newsletter.title} note={ar.newsletter.pitch}>
            <div
              className="mt-6 grid gap-x-12 gap-y-6 md:grid-cols-2 md:items-end"
              data-newsletter-main
            >
              <p className="max-w-measure text-lg leading-loose">{ar.newsletter.intro}</p>
              <NewsletterForm send={subscribeNewsletter} siteKey={newsletter} hint />
            </div>
          </Section>
        )}
      </div>
    </div>
  )
}

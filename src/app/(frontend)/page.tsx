import config from '@payload-config'
import type { Metadata } from 'next'
import Link from 'next/link'
import { getPayload } from 'payload'
import type { ReactNode } from 'react'

import { NewsletterForm } from '@/components/newsletter/NewsletterForm'
import { JsonLd } from '@/components/site/JsonLd'
import { ArticleRows, LeadArticle } from '@/components/site/HomeArticles'
import { HomeGates } from '@/components/site/HomeGates'
import { LetterStrip } from '@/components/site/LetterStrip'
import { INDEX_PATH } from '@/components/site/nav'
import { SEARCH_PATH, SearchForm } from '@/components/site/SearchForm'
import { newsletterSiteKey } from '@/feedback/config'
import { ar } from '@/i18n/ar'
import { loadHome } from '@/lib/home'
import { loadShellSettings } from '@/lib/loadSiteSettings'
import { subscribeNewsletter } from '@/newsletter/action'
import { organizationLd, websiteLd } from '@/seo/site'

// Rebuilt on the next visit after a publish (src/lib/revalidate.ts). Featured articles leave on
// their own end date with no save to announce it: hourly at the latest.
export const revalidate = 3600

export const metadata: Metadata = { alternates: { canonical: '/' } }

/** A part of the page under the opening: its title, a note beside it, what it holds. */
function Part({
  id,
  title,
  note,
  children,
}: {
  id: string
  title: string
  note?: ReactNode
  children: ReactNode
}) {
  return (
    <section aria-labelledby={id}>
      <div className="mb-6 flex flex-wrap items-baseline justify-between gap-x-6 gap-y-1">
        <h2 id={id} className="text-[clamp(1.5rem,2.6vw,2rem)] font-bold text-rubric">
          {title}
        </h2>
        {note && <p className="text-ink-muted">{note}</p>}
      </div>
      {children}
    </section>
  )
}

export default async function HomePage() {
  const [home, settings] = await Promise.all([
    loadHome(await getPayload({ config })),
    loadShellSettings(),
  ])
  const newsletter = home.showNewsletter ? newsletterSiteKey() : undefined

  const [lead, ...chosen] = home.featured
  const empty = !lead && !home.latest.length && !home.index.length && !newsletter

  return (
    <>
      <JsonLd
        data={{
          '@context': 'https://schema.org',
          '@graph': [organizationLd(settings), websiteLd(SEARCH_PATH)],
        }}
      />
      <div data-home-opening="" className="bg-ground">
        <section
          className="relative z-10 px-5 pt-10 text-center sm:px-8 sm:pt-14"
          aria-labelledby="site-title"
        >
          <h1
            id="site-title"
            className="text-[clamp(2.125rem,5.6vw,4rem)] leading-tight font-extrabold text-rubric"
          >
            {home.title}
          </h1>
          <p className="mx-auto mt-4 mb-7 max-w-measure text-lg text-balance sm:text-xl whitespace-pre-line">
            {home.text}
          </p>
          <SearchForm />
        </section>
        <section aria-labelledby="domains-heading" className="overflow-x-clip pt-10 sm:pt-12">
          <h2 id="domains-heading" className="sr-only">
            {ar.home.domainsHeading}
          </h2>
          <HomeGates domains={home.domains} />
        </section>
      </div>

      {!empty && (
        <div className="mx-auto flex max-w-site flex-col gap-20 px-5 pt-16 sm:px-8 sm:pt-20">
          {lead && (
            <Part id="featured-heading" title={ar.home.featuredHeading} note={ar.home.featuredNote}>
              <LeadArticle article={lead} />
              {chosen.length > 0 && (
                <div className="mt-6">
                  <ArticleRows articles={chosen} summaries />
                </div>
              )}
            </Part>
          )}

          {home.latest.length > 0 && (
            <Part id="latest-heading" title={ar.home.latestHeading}>
              <ArticleRows articles={home.latest} ordered />
            </Part>
          )}

          {home.index.length > 0 && (
            <Part
              id="index-heading"
              title={ar.azPage.homeHeading}
              note={<Link href={INDEX_PATH}>{ar.azPage.homeLink}</Link>}
            >
              <LetterStrip
                counts={new Map(home.index.map((l) => [l.letter, l.count]))}
                base={INDEX_PATH}
              />
            </Part>
          )}

          {newsletter && (
            <section
              aria-labelledby="newsletter-heading"
              className="grid items-center gap-x-12 gap-y-6 rounded-3xl bg-ground px-6 py-8 sm:px-10 sm:py-12 md:grid-cols-2"
              data-newsletter-main
            >
              <div>
                <h2
                  id="newsletter-heading"
                  className="text-[clamp(1.5rem,2.6vw,2rem)] font-bold text-rubric"
                >
                  {ar.newsletter.title}
                </h2>
                <p className="mt-3 max-w-measure">{ar.newsletter.intro}</p>
              </div>
              <NewsletterForm send={subscribeNewsletter} siteKey={newsletter} hint />
            </section>
          )}
        </div>
      )}
    </>
  )
}

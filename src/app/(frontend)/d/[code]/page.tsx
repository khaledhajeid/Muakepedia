import config from '@payload-config'
import type { Metadata } from 'next'
import Link from 'next/link'
import { notFound } from 'next/navigation'
import { getPayload } from 'payload'
import { cache, type ReactNode } from 'react'

import { type DossierLink, loadDossierPage } from '@/dossiers/page'
import type { DossierStatus } from '@/dossiers/rules'
import { ar } from '@/i18n/ar'
import { decodeSegment, publicPaths } from '@/lib/publicPaths'
import { siteUrl } from '@/lib/siteUrl'

import '../../article.css'

const t = ar.dossiers
const p = t.page

// Cached, built on first visit and rebuilt on the next visit after a publish, a withdrawal or
// an archive (src/lib/revalidate.ts); hourly at the latest.
export const revalidate = 3600

export async function generateStaticParams() {
  return []
}

type Params = { params: Promise<{ code: string }> }

// A malformed percent-encoding is no such page, not a server error.
const load = cache(async (code: string) => {
  const decoded = decodeSegment(code)
  return decoded ? loadDossierPage(await getPayload({ config }), decoded.toUpperCase()) : null
})

const dateFormat = new Intl.DateTimeFormat('ar-u-nu-arab', {
  dateStyle: 'long',
  timeZone: 'Asia/Riyadh',
})
const formatDate = (iso: string) => dateFormat.format(new Date(iso))

/** A section's text as written: one paragraph per line the editor kept apart. */
const paragraphs = (text: string | null | undefined) =>
  (text ?? '')
    .split(/\n\s*\n|\n/)
    .map((line) => line.trim())
    .filter(Boolean)

export async function generateMetadata({ params }: Params): Promise<Metadata> {
  const page = await load((await params).code)
  if (!page) return {}
  const { dossier } = page
  return {
    title: dossier.titleAr,
    description: paragraphs(dossier.rationale)[0],
    alternates: dossier.code ? { canonical: publicPaths.dossier(dossier.code) } : undefined,
  }
}

function Section({ id, title, children }: { id: string; title: string; children: ReactNode }) {
  return (
    <section className="mk-concept__section" aria-labelledby={id}>
      <h2 id={id}>{title}</h2>
      {children}
    </section>
  )
}

function Prose({ text }: { text: string | null | undefined }) {
  return paragraphs(text).map((line, i) => <p key={i}>{line}</p>)
}

function Links({ title, items }: { title: string; items: DossierLink[] }) {
  if (!items.length) return null
  return (
    <>
      <dt>{title}</dt>
      <dd>
        <ul>
          {items.map((item) => (
            <li key={item.href}>
              <Link href={item.href}>{item.title}</Link>
              {item.code ? (
                <>
                  {' '}
                  <span lang="en" dir="ltr">
                    {item.code}
                  </span>
                </>
              ) : null}
            </li>
          ))}
        </ul>
      </dd>
    </>
  )
}

/**
 * A research dossier (P2-27; Doc 1 §6, Doc 2 §4.5): what readers are told of it, once it is
 * approved for production — why it was chosen, what it covers and what it leaves out, the
 * published summary of the selection decision, and the concepts and articles it produced.
 */
export default async function DossierPage({ params }: Params) {
  const page = await load((await params).code)
  if (!page) notFound()

  const { dossier } = page
  const status = dossier.status as DossierStatus
  const url = dossier.code ? new URL(publicPaths.dossier(dossier.code), siteUrl()).href : undefined

  const jsonLd = {
    '@context': 'https://schema.org',
    '@type': 'Collection',
    '@id': url,
    url,
    name: dossier.titleAr,
    alternateName: dossier.titleEn ?? undefined,
    identifier: dossier.code,
    inLanguage: 'ar',
    description: paragraphs(dossier.rationale).join(' ') || undefined,
    version: dossier.version ?? undefined,
    license: 'https://creativecommons.org/licenses/by-sa/4.0/',
    hasPart: page.articles.map((a) => ({
      '@type': 'Article',
      name: a.title,
      url: new URL(a.href, siteUrl()).href,
    })),
  }

  return (
    <article className="mk-article mk-concept mx-auto max-w-page px-5 pb-16 sm:px-8">
      <script
        type="application/ld+json"
        // Escaped so no value can close the script element.
        dangerouslySetInnerHTML={{ __html: JSON.stringify(jsonLd).replace(/</g, '\\u003c') }}
      />
      <p className="mk-preview-strip">
        <strong>{p.label}</strong>
        <span lang="en" dir="ltr">
          {dossier.code}
        </span>
        <span>{t.statuses[status]}</span>
        {dossier.version && <span>{p.version(dossier.version)}</span>}
      </p>

      <header className="mk-article__head">
        <h1>{dossier.titleAr}</h1>
        {dossier.titleEn && (
          <p className="mk-article__title-en" lang="en" dir="ltr">
            {dossier.titleEn}
          </p>
        )}
      </header>

      <div className="mk-concept__text">
        <Section id="rationale" title={p.rationale}>
          <Prose text={dossier.rationale} />
        </Section>

        <Section id="scope" title={p.scope}>
          <Prose text={dossier.scope} />
        </Section>

        {dossier.exclusions && (
          <Section id="exclusions" title={p.exclusions}>
            <Prose text={dossier.exclusions} />
          </Section>
        )}

        {dossier.selectionSummary && (
          <Section id="selection" title={p.selection}>
            <Prose text={dossier.selectionSummary} />
            {dossier.selectedAt && (
              <p className="mk-concept__source">
                <time dateTime={dossier.selectedAt}>
                  {p.selectedOn(formatDate(dossier.selectedAt))}
                </time>
              </p>
            )}
          </Section>
        )}

        <dl className="mk-concept__relations">
          {page.field && (
            <>
              <dt>{p.field}</dt>
              <dd>{page.field}</dd>
            </>
          )}
          <Links title={p.concepts} items={page.concepts} />
          {page.articles.length > 0 ? (
            <Links title={p.articles} items={page.articles} />
          ) : (
            <>
              <dt>{p.articles}</dt>
              <dd>{p.noArticles}</dd>
            </>
          )}
          <Links title={p.relatedArticles} items={page.related} />
        </dl>
      </div>
    </article>
  )
}

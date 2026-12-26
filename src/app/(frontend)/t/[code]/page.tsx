import config from '@payload-config'
import type { Metadata } from 'next'
import Link from 'next/link'
import { notFound, permanentRedirect } from 'next/navigation'
import { getPayload } from 'payload'
import { cache, type ReactNode } from 'react'

import { relationId } from '@/access/roles'
import { ar } from '@/i18n/ar'
import { decodeSegment, publicPaths } from '@/lib/publicPaths'
import { siteUrl } from '@/lib/siteUrl'
import type { Term } from '@/payload-types'
import { type ConceptRef, type FormattedSource, loadConceptPage } from '@/terminology/page'
import type {
  ConceptStatus,
  HistoryKind,
  NoveltySense,
  TermCategory,
  TermStatus,
  TermUsage,
} from '@/terminology/rules'

import '../../article.css'

const t = ar.terminology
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
  return decoded ? loadConceptPage(await getPayload({ config }), decoded.toUpperCase()) : null
})

const dateFormat = new Intl.DateTimeFormat('ar-u-nu-arab', {
  dateStyle: 'long',
  timeZone: 'Asia/Riyadh',
})
const formatDate = (iso: string) => dateFormat.format(new Date(iso))
const languageNames = new Intl.DisplayNames(['ar'], { type: 'language' })
const languageOf = (term: Term) => {
  if (term.form === 'arabic') return p.languages.ar
  try {
    return languageNames.of(term.lang ?? '') ?? term.lang ?? ''
  } catch {
    return term.lang ?? ''
  }
}
const isLatin = (term: Term) => term.form !== 'arabic'

const preferredOriginal = (terms: Term[]) =>
  terms.find((x) => x.form === 'original' && x.usage === 'preferred') ??
  terms.find((x) => x.form === 'original')

export async function generateMetadata({ params }: Params): Promise<Metadata> {
  const page = await load((await params).code)
  if (!page || page.kind !== 'concept') return {}
  const { concept } = page
  return {
    title: concept.nameAr,
    description: concept.definition ?? undefined,
    alternates: concept.code ? { canonical: publicPaths.concept(concept.code) } : undefined,
    robots: concept.status === 'active' ? undefined : { index: false, follow: true },
  }
}

function Source({ source, locator }: { source?: FormattedSource; locator?: string | null }) {
  if (!source) return null
  return (
    <span dir={source.dir}>
      {/* citeproc's output: data escaped, link addresses percent-encoded (src/lib/cite/apa.ts). */}
      <span dangerouslySetInnerHTML={{ __html: source.html }} />
      {locator ? ` ${locator}` : null}
    </span>
  )
}

function ConceptList({ title, items }: { title: string; items: ConceptRef[] }) {
  if (!items.length) return null
  return (
    <>
      <dt>{title}</dt>
      <dd>
        <ul>
          {items.map((c) => (
            <li key={c.code}>
              <Link href={c.href}>{c.nameAr}</Link>{' '}
              <span lang="en" dir="ltr">
                {c.code}
              </span>
            </li>
          ))}
        </ul>
      </dd>
    </>
  )
}

function Section({ id, title, children }: { id: string; title: string; children: ReactNode }) {
  return (
    <section className="mk-concept__section" aria-labelledby={id}>
      <h2 id={id}>{title}</h2>
      {children}
    </section>
  )
}

/**
 * A concept of the term base (P2-26; Doc 1 §8): its preferred Arabic term, definition and
 * source, its terms with their status and sources, its place among other concepts, the
 * articles that treat it, and how its definition and equivalents changed. A term's code
 * (`/t/MAT-…`) leads here, to that term.
 */
export default async function ConceptPage({ params }: Params) {
  const page = await load((await params).code)
  if (!page) notFound()
  if (page.kind === 'redirect') permanentRedirect(encodeURI(page.to))

  const { concept, terms, sources } = page
  const status = concept.status as ConceptStatus
  const original = preferredOriginal(terms)
  const url = concept.code ? new URL(publicPaths.concept(concept.code), siteUrl()).href : undefined
  const definitionSource = sources.get(relationId(concept.definitionSource ?? null) ?? -1)

  const jsonLd = {
    '@context': 'https://schema.org',
    '@type': 'DefinedTerm',
    '@id': url,
    url,
    name: concept.nameAr,
    termCode: concept.code,
    inLanguage: 'ar',
    description: concept.definition ?? undefined,
    alternateName: terms.map((x) => x.text).filter((x) => x !== concept.nameAr),
    inDefinedTermSet: {
      '@type': 'DefinedTermSet',
      name: p.setName,
      url: siteUrl(),
    },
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
          {concept.code}
        </span>
        {status !== 'active' && <span>{t.statuses[status]}</span>}
        {concept.updatedAt && (
          <time dateTime={concept.updatedAt}>{p.reviewed(formatDate(concept.updatedAt))}</time>
        )}
      </p>

      <header className="mk-article__head">
        <h1>{concept.nameAr}</h1>
        {original && (
          <p className="mk-article__title-en" lang={original.lang ?? 'en'} dir="ltr">
            {original.text}
          </p>
        )}
      </header>

      <div className="mk-concept__text">
        {status === 'deprecated' && (
          <p className="mk-concept__notice">
            {p.deprecated}
            {concept.retirementNote ? ` ${concept.retirementNote}` : null}
          </p>
        )}
        {status === 'split' && (
          <div className="mk-concept__notice">
            <p>{p.split}</p>
            <ul>
              {page.splitInto.map((c) => (
                <li key={c.code}>
                  <Link href={c.href}>{c.nameAr}</Link>
                </li>
              ))}
            </ul>
          </div>
        )}

        {concept.definition && (
          <Section id="definition" title={p.definition}>
            <p className="mk-concept__definition">{concept.definition}</p>
            {(definitionSource || concept.teamAuthored) && (
              <p className="mk-concept__source">
                {definitionSource ? (
                  <>
                    {p.source}:{' '}
                    <Source source={definitionSource} locator={concept.definitionLocator} />
                  </>
                ) : null}
                {concept.teamAuthored ? <span>{p.teamAuthored}</span> : null}
              </p>
            )}
          </Section>
        )}

        {concept.scopeNote && (
          <Section id="scope" title={p.scope}>
            <p>{concept.scopeNote}</p>
          </Section>
        )}

        {terms.length > 0 && (
          <Section id="terms" title={p.terms}>
            <ul className="mk-concept__terms">
              {terms.map((term) => {
                const termSources = (term.sources ?? [])
                  .map((s) => sources.get(relationId(s as never) ?? -1))
                  .filter((s): s is FormattedSource => Boolean(s))
                const coinerSource = sources.get(relationId(term.coinerSource ?? null) ?? -1)
                return (
                  <li key={term.id} id={term.code ?? undefined}>
                    <p className="mk-concept__term">
                      <span
                        lang={isLatin(term) ? (term.lang ?? 'en') : undefined}
                        dir={isLatin(term) ? 'ltr' : undefined}
                      >
                        {term.text}
                      </span>
                    </p>
                    <p className="mk-concept__meta">
                      <span>{t.forms[term.form]}</span>
                      <span>{languageOf(term)}</span>
                      <span>{t.usages[term.usage as TermUsage]}</span>
                      <span>{t.categories[term.category as TermCategory]}</span>
                      <span className={`mk-concept__status mk-concept__status--${term.status}`}>
                        {t.termStatuses[term.status as TermStatus]}
                      </span>
                    </p>
                    {term.usage === 'proposed' && (
                      <p className="mk-concept__note">{p.proposedNote}</p>
                    )}
                    {term.status === 'disputed' && term.disputeNote && (
                      <p className="mk-concept__note">
                        <strong>{p.dispute}:</strong> {term.disputeNote}
                      </p>
                    )}
                    {term.coiner && coinerSource && (
                      <p className="mk-concept__note">
                        {p.coinedBy(term.coiner)} (<Source source={coinerSource} />)
                      </p>
                    )}
                    {term.novelty?.claimed && term.novelty.sense && term.novelty.searchedAt && (
                      <details className="mk-concept__note">
                        <summary>
                          {p.novelty(
                            t.noveltySenses[term.novelty.sense as NoveltySense],
                            formatDate(term.novelty.searchedAt),
                          )}
                        </summary>
                        <dl>
                          <dt>{t.noveltyDatabases}</dt>
                          <dd>{term.novelty.databases}</dd>
                          <dt>{t.noveltyQueries}</dt>
                          <dd>{term.novelty.queries}</dd>
                        </dl>
                      </details>
                    )}
                    {termSources.length > 0 && (
                      <ul className="mk-concept__sources" aria-label={t.sources}>
                        {termSources.map((s, i) => (
                          <li key={i}>
                            <Source source={s} />
                          </li>
                        ))}
                      </ul>
                    )}
                  </li>
                )
              })}
            </ul>
          </Section>
        )}

        {(page.field ||
          page.broader.length > 0 ||
          page.narrower.length > 0 ||
          page.related.length > 0 ||
          page.articles.length > 0) && (
          <dl className="mk-concept__relations">
            {page.field && (
              <>
                <dt>{p.field}</dt>
                <dd>{page.field}</dd>
              </>
            )}
            <ConceptList title={p.broader} items={page.broader} />
            <ConceptList title={p.narrower} items={page.narrower} />
            <ConceptList title={p.related} items={page.related} />
            {page.articles.length > 0 && (
              <>
                <dt>{p.articles}</dt>
                <dd>
                  <ul>
                    {page.articles.map((a) => (
                      <li key={a.href}>
                        <Link href={a.href}>{a.title}</Link>
                      </li>
                    ))}
                  </ul>
                </dd>
              </>
            )}
          </dl>
        )}

        {page.history.length > 0 && (
          <Section id="history" title={p.history}>
            <ol className="mk-concept__history">
              {page.history.map((h) => {
                const source = sources.get(relationId(h.source ?? null) ?? -1)
                return (
                  <li key={h.id}>
                    <p className="mk-version__when">
                      <span>{t.historyKinds[h.kind as HistoryKind]}</span>
                      <time dateTime={h.at}>{formatDate(h.at)}</time>
                    </p>
                    {h.before && (
                      <p>
                        <strong>{p.previously}:</strong> {h.before}
                      </p>
                    )}
                    {h.note && <p>{h.note}</p>}
                    {source && (
                      <p className="mk-concept__source">
                        {p.source}: <Source source={source} />
                      </p>
                    )}
                  </li>
                )
              })}
            </ol>
          </Section>
        )}
      </div>
    </article>
  )
}

import Link from 'next/link'
import { useId } from 'react'

import { ARTICLE_LEVELS } from '@/editorial/standards'
import { ar } from '@/i18n/site'
import { KINDS } from '@/search/config'
import {
  type Facet,
  type FacetCounts,
  PAGE_SIZE,
  type SearchHit,
  type SearchRequest,
  searchHref,
} from '@/search/query'

import { dateFormat } from './entries'
import { Highlighted } from './Highlighted'
import { SEARCH_PATH } from './SearchForm'

/*
 * The search page's parts (P3-13), set as the edition's apparatus: hits as entries over a
 * hairline (never cards), facets as ruled lists opened by the short full-ink rule.
 */

const t = ar.search
const num = ar.counts.number

/** The request with one facet set (or cleared), from page one; a domain change drops its field. */
function withFacet(req: SearchRequest, facet: Facet, value: string | null): string {
  const next: SearchRequest = { ...req, [facet]: value, page: 1 }
  if (facet === 'domain') next.field = null
  if (facet === 'kind' && value != null && value !== 'article') next.level = null
  return searchHref(SEARCH_PATH, next)
}

type Option = { value: string; label: string; count: number; latin?: boolean }

function FacetGroup({
  facet,
  req,
  options,
}: {
  facet: Facet
  req: SearchRequest
  options: Option[]
}) {
  // The groups are drawn twice (narrow and wide screens), so the facet's name is no id.
  const id = useId()
  const current = req[facet]
  // A value with no hit is no way forward; the chosen one stays, so it can be cleared.
  const shown = options.filter((o) => o.count > 0 || o.value === current)
  if (!shown.length) return null
  const row =
    'flex min-h-11 items-baseline justify-between gap-3 py-2 font-label text-[0.9375rem] no-underline transition-colors duration-150 hover:text-rubric'
  const chosen = 'text-rubric underline decoration-rule-strong underline-offset-[0.6em]'
  return (
    <section aria-labelledby={id} className="mt-10 first:mt-0">
      <hr aria-hidden="true" className="mb-4 w-24 border-0 border-t border-rule-strong" />
      <h2 id={id} className="text-lg font-bold text-rubric">
        {t.facets[facet]}
      </h2>
      <ul role="list" className="mt-1">
        <li className="border-b border-rule">
          <Link
            href={withFacet(req, facet, null)}
            aria-current={current == null ? 'true' : undefined}
            className={`${row} ${current == null ? chosen : 'text-ink'}`}
          >
            {t.all}
          </Link>
        </li>
        {shown.map((o) => {
          const on = o.value === current
          return (
            <li key={o.value} className="border-b border-rule">
              <Link
                // The chosen value links to the list without it.
                href={withFacet(req, facet, on ? null : o.value)}
                aria-current={on ? 'true' : undefined}
                className={`${row} ${on ? chosen : 'text-ink'}`}
              >
                <span className="min-w-0">{o.label}</span>
                <span className="shrink-0 text-sm text-ink-muted tabular-nums">{num(o.count)}</span>
              </Link>
            </li>
          )
        })}
      </ul>
    </section>
  )
}

/** The facets: kind, domain, its fields once a domain is chosen, and the article level. */
export function Facets({
  req,
  counts,
  names,
}: {
  req: SearchRequest
  counts: FacetCounts
  /** Node names by code, in the tree's entry order. */
  names: Map<string, string>
}) {
  const byTree = (facet: 'domain' | 'field'): Option[] => {
    const values = Object.keys(counts[facet])
    if (req[facet] && !values.includes(req[facet])) values.push(req[facet])
    const order = [...names.keys()]
    return values
      .sort((a, b) => (order.indexOf(a) + 1 || 1e9) - (order.indexOf(b) + 1 || 1e9))
      .map((code) => ({
        value: code,
        label: names.get(code) ?? code,
        count: counts[facet][code] ?? 0,
      }))
  }
  return (
    <>
      <FacetGroup
        facet="kind"
        req={req}
        options={KINDS.map((k) => ({
          value: k,
          label: t.kindsPlural[k],
          count: counts.kind[k] ?? 0,
        }))}
      />
      <FacetGroup facet="domain" req={req} options={byTree('domain')} />
      {req.domain && <FacetGroup facet="field" req={req} options={byTree('field')} />}
      {(req.kind == null || req.kind === 'article') && (
        <FacetGroup
          facet="level"
          req={req}
          options={ARTICLE_LEVELS.map((l) => ({
            value: l,
            label: ar.articleLevels[l],
            count: counts.level[l] ?? 0,
          }))}
        />
      )}
    </>
  )
}

/** One hit: the title (the reader's words marked), its English name, summary and apparatus. */
function Hit({
  hit,
  terms,
  names,
}: {
  hit: SearchHit
  terms: string[]
  names: Map<string, string>
}) {
  const place = [hit.domain, hit.field]
    .filter((c): c is string => !!c)
    .map((c) => names.get(c))
    .filter(Boolean)
  return (
    <li className="border-b border-rule py-5">
      <h3 className="text-xl leading-normal">
        <Link href={hit.href} className="text-ink no-underline hover:text-rubric hover:underline">
          <Highlighted text={hit.title} terms={terms} />
        </Link>
      </h3>
      {hit.titleEn && (
        <p className="mt-0.5 text-sm text-ink-muted">
          <span lang="en" dir="ltr">
            <Highlighted text={hit.titleEn} terms={terms} />
          </span>
        </p>
      )}
      {hit.summary && (
        <p className="mt-2 line-clamp-3 text-[1.0625rem] leading-loose">
          <Highlighted text={hit.summary} terms={terms} />
        </p>
      )}
      <p className="mt-2 flex flex-wrap items-baseline gap-x-3 font-label text-sm text-ink-muted">
        <span>{t.kinds[hit.kind]}</span>
        {place.map((name) => (
          <span key={name}>{name}</span>
        ))}
        {hit.level && <span>{ar.articleLevels[hit.level as keyof typeof ar.articleLevels]}</span>}
        {hit.publishedAt && (
          <time dateTime={new Date(hit.publishedAt * 1000).toISOString()}>
            <span className="sr-only">{ar.home.publishedOn} </span>
            {dateFormat.format(new Date(hit.publishedAt * 1000))}
          </time>
        )}
        <span lang="en" dir="ltr" className="text-xs tracking-[0.08em] tabular-nums">
          {hit.code}
        </span>
      </p>
    </li>
  )
}

export function HitList({
  hits,
  page,
  terms,
  names,
}: {
  hits: SearchHit[]
  page: number
  terms: string[]
  names: Map<string, string>
}) {
  return (
    <ol role="list" start={(page - 1) * PAGE_SIZE + 1}>
      {hits.map((hit) => (
        <Hit key={hit.id} hit={hit} terms={terms} names={names} />
      ))}
    </ol>
  )
}

/** Previous and next pages, with where the reader is. */
export function Pager({ req, totalPages }: { req: SearchRequest; totalPages: number }) {
  if (totalPages <= 1) return null
  const link = 'inline-flex min-h-11 items-center font-label text-base'
  return (
    <nav aria-label={t.pages} className="mt-8 flex items-center justify-between gap-4">
      {req.page > 1 ? (
        <Link
          rel="prev"
          href={searchHref(SEARCH_PATH, { ...req, page: req.page - 1 })}
          className={link}
        >
          {t.previous}
        </Link>
      ) : (
        <span />
      )}
      <p className="font-label text-sm text-ink-muted">
        {t.pageOf(num(req.page), num(totalPages))}
      </p>
      {req.page < totalPages ? (
        <Link
          rel="next"
          href={searchHref(SEARCH_PATH, { ...req, page: req.page + 1 })}
          className={link}
        >
          {t.next}
        </Link>
      ) : (
        <span />
      )}
    </nav>
  )
}

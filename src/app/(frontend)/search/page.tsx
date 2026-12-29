import config from '@payload-config'
import type { Metadata } from 'next'
import Link from 'next/link'
import { redirect } from 'next/navigation'
import { getPayload } from 'payload'

import { TREE_PATH } from '@/components/site/nav'
import { SEARCH_PATH, SearchForm } from '@/components/site/SearchForm'
import { Facets, HitList, Pager } from '@/components/site/SearchResults'
import { ar } from '@/i18n/ar'
import { entryHrefForCode } from '@/lib/codeLookup'
import { nodeNamesByCode } from '@/lib/searchNames'
import { queryTerms } from '@/search/highlight'
import {
  hasFilters,
  MAX_PAGE,
  PAGE_SIZE,
  parseSearchParams,
  runSearch,
  searchHref,
} from '@/search/query'

const t = ar.search

type Props = { searchParams: Promise<Record<string, string | string[] | undefined>> }

export async function generateMetadata({ searchParams }: Props): Promise<Metadata> {
  const { q } = parseSearchParams(await searchParams)
  return {
    title: q ? t.titleFor(q) : t.pageTitle,
    // Result lists are not entries of the encyclopedia: the entries themselves are indexed.
    robots: { index: false, follow: true },
  }
}

/**
 * The search page (P3-13): `/بحث?q=…&kind=…&domain=…&field=…&level=…&page=…`. Hits from the
 * Meilisearch index (P3-12), which holds only what a visitor may read; facets for the kind,
 * the domain, its fields and the article level, each counted as if its own choice were open.
 * A code typed exactly goes straight to its entry. Works without script: links and a GET form.
 */
export default async function SearchPage({ searchParams }: Props) {
  const req = parseSearchParams(await searchParams)
  if (req.q && req.page === 1 && !hasFilters(req)) {
    // Asked of the database first, so a pasted code works while the index is away (P3-21).
    const href = await entryHrefForCode(await getPayload({ config }), req.q)
    // Percent-encoded: a Location header carries no raw Arabic.
    if (href) redirect(encodeURI(href))
  }
  const outcome = await runSearch(req)

  const names =
    outcome.state === 'results'
      ? await nodeNamesByCode(await getPayload({ config }), [
          ...Object.keys(outcome.facets.domain),
          ...Object.keys(outcome.facets.field),
          ...outcome.hits.flatMap((h) => [h.domain, h.field].filter((c): c is string => !!c)),
          ...[req.domain, req.field].filter((c): c is string => !!c),
        ])
      : new Map<string, string>()
  const terms = queryTerms(req.q)

  return (
    <div className="mx-auto max-w-page px-5 pt-16 sm:px-8 sm:pt-20">
      <h1 className="text-center text-4xl font-bold text-rubric">{t.pageTitle}</h1>
      <div className="mt-10">
        <SearchForm defaultValue={req.q} />
      </div>

      {outcome.state === 'idle' && (
        <p className="mx-auto mt-6 max-w-measure text-center font-label text-sm text-ink-muted">
          {t.hint}
        </p>
      )}

      {outcome.state === 'unavailable' && (
        <div className="mx-auto mt-14 max-w-measure border-t border-rule-strong pt-6 text-center">
          <p className="text-lg">{t.unavailable}</p>
          <p className="mt-4 font-label">
            <Link href={TREE_PATH}>{t.browseTree}</Link>
          </p>
        </div>
      )}

      {outcome.state === 'results' && (
        <div className="mx-auto mt-14 grid max-w-5xl gap-x-16 lg:grid-cols-[minmax(0,1fr)_15rem]">
          <div className="min-w-0">
            <h2 className="border-b border-rule-strong pb-3 font-label text-sm font-normal text-ink-muted">
              {t.results(outcome.total)}
              {req.q && (
                <>
                  {' '}
                  {t.resultsFor} «<bdi className="text-ink">{req.q}</bdi>»
                </>
              )}
            </h2>
            {outcome.total >= MAX_PAGE * PAGE_SIZE && (
              <p className="mt-3 font-label text-sm text-ink-muted">{t.capped}</p>
            )}

            {hasAny(outcome.facets) && (
              <details className="group mt-4 border-b border-rule lg:hidden">
                <summary className="flex min-h-11 cursor-pointer items-center font-label text-base text-rubric">
                  {t.filters}
                </summary>
                <div className="pt-4 pb-8">
                  <Facets req={req} counts={outcome.facets} names={names} />
                </div>
              </details>
            )}

            {outcome.hits.length > 0 ? (
              <>
                <HitList hits={outcome.hits} page={req.page} terms={terms} names={names} />
                <Pager req={req} totalPages={outcome.totalPages} />
              </>
            ) : (
              <div className="mt-8">
                <p className="text-xl">{t.none(req.q)}</p>
                <ul
                  role="list"
                  className="mt-4 list-disc ps-6 text-[1.0625rem] leading-loose marker:text-ink-muted"
                >
                  {req.q && t.noneHints.map((hint) => <li key={hint}>{hint}</li>)}
                  {hasFilters(req) && (
                    <li>
                      <Link href={searchHref(SEARCH_PATH, { q: req.q })}>{t.clearFilters}</Link>
                    </li>
                  )}
                  <li>
                    <Link href={TREE_PATH}>{t.browseTree}</Link>
                  </li>
                </ul>
              </div>
            )}
          </div>

          {hasAny(outcome.facets) && (
            <aside aria-label={t.filters} className="hidden lg:block">
              <Facets req={req} counts={outcome.facets} names={names} />
            </aside>
          )}
        </div>
      )}
    </div>
  )
}

const hasAny = (facets: Record<string, Record<string, number>>) =>
  Object.values(facets).some((values) => Object.keys(values).length > 0)

import type { MultiSearchParams } from 'meilisearch'

import { ARTICLE_LEVELS, type ArticleLevel } from '@/editorial/standards'
import { NODE_CODE } from '@/tree/rules'

import { queryClient } from './client'
import { DISPLAYED, KINDS, SEARCH_LOCALES, type SearchKind, searchEnv } from './config'
import type { SearchDocument } from './documents'
import { fold, foldQuery } from './fold'

/*
 * Reading the index (P3-13): the search page and the masthead's suggestions. Server-side
 * only. Every value that reaches a Meilisearch filter has been checked against a closed set
 * or a code pattern first, so a query string can never write filter syntax.
 */

export const PAGE_SIZE = 20
/** `maxTotalHits` (1000) over the page size: Meilisearch returns nothing past it. */
export const MAX_PAGE = 50
export const SUGGEST_LIMIT = 6
export const MAX_QUERY = 200

export const FACETS = ['kind', 'domain', 'field', 'level'] as const
export type Facet = (typeof FACETS)[number]

export type SearchFilters = {
  kind: SearchKind | null
  domain: string | null
  field: string | null
  level: ArticleLevel | null
}

export type SearchRequest = SearchFilters & { q: string; page: number }

export type SearchHit = Pick<SearchDocument, (typeof DISPLAYED)[number]>

export type FacetCounts = Record<Facet, Record<string, number>>

export type SearchOutcome =
  /** No query and no filter: the page shows its field and nothing else. */
  | { state: 'idle' }
  /** No server configured, or it didn't answer. */
  | { state: 'unavailable' }
  | {
      state: 'results'
      hits: SearchHit[]
      total: number
      page: number
      totalPages: number
      facets: FacetCounts
    }

type Params = Record<string, string | string[] | undefined>

const first = (value: string | string[] | undefined): string | undefined =>
  Array.isArray(value) ? value[0] : value

const oneOf = <T extends string>(set: readonly T[], value: string | undefined): T | null =>
  value != null && (set as readonly string[]).includes(value) ? (value as T) : null

const nodeCode = (value: string | undefined): string | null =>
  value != null && NODE_CODE.test(value) ? value : null

/** The query as typed, spaces collapsed, at most `MAX_QUERY` characters. */
export const cleanQuery = (value: string | undefined): string =>
  (value ?? '').replace(/\s+/g, ' ').trim().slice(0, MAX_QUERY)

/** The page's search parameters, each checked; anything else is dropped. */
export function parseSearchParams(params: Params): SearchRequest {
  const kind = oneOf(KINDS, first(params.kind))
  const domain = nodeCode(first(params.domain))
  // A field narrows a domain; a level belongs to articles only.
  const field = domain ? nodeCode(first(params.field)) : null
  const level =
    kind == null || kind === 'article' ? oneOf(ARTICLE_LEVELS, first(params.level)) : null
  const rawPage = first(params.page)
  const page = rawPage && /^\d{1,3}$/.test(rawPage) ? Number(rawPage) : 1
  return {
    q: cleanQuery(first(params.q)),
    kind,
    domain,
    field,
    level,
    page: Math.min(Math.max(page, 1), MAX_PAGE),
  }
}

export const hasFilters = (f: SearchFilters): boolean => FACETS.some((facet) => f[facet] != null)

/** Filter clauses for the set facets, leaving out `except` (for its own counts). */
export function filterClauses(f: SearchFilters, except?: Facet): string[] {
  return FACETS.filter((facet) => facet !== except && f[facet] != null).map(
    // Values are from closed sets or match NODE_CODE: no quote or operator can get in.
    (facet) => `${facet} = "${f[facet]}"`,
  )
}

/** The page's address for a request; `page` 1 and unset facets are left out. */
export function searchHref(base: string, req: Partial<SearchRequest>): string {
  const params = new URLSearchParams()
  if (req.q) params.set('q', req.q)
  for (const facet of FACETS) {
    const value = req[facet]
    if (value) params.set(facet, value)
  }
  if (req.page && req.page > 1) params.set('page', String(req.page))
  const query = params.toString()
  return query ? `${base}?${query}` : base
}

const emptyCounts = (): FacetCounts => ({ kind: {}, domain: {}, field: {}, level: {} })

/**
 * One request to Meilisearch: the page of hits with the counts for every facet, and for each
 * set facet a count-only query without its own filter, so its other values keep their
 * numbers and the reader can switch between them.
 */
export async function runSearch(req: SearchRequest): Promise<SearchOutcome> {
  if (!req.q && !hasFilters(req)) return { state: 'idle' }
  const client = queryClient()
  if (!client) return { state: 'unavailable' }
  const indexUid = searchEnv().index
  const base = {
    indexUid,
    q: foldQuery(req.q),
    locales: [...SEARCH_LOCALES],
    matchingStrategy: 'frequency' as const,
  }
  const active = FACETS.filter((facet) => req[facet] != null)
  try {
    const { results } = await client.multiSearch<MultiSearchParams, SearchHit>({
      queries: [
        {
          ...base,
          filter: filterClauses(req),
          facets: [...FACETS],
          hitsPerPage: PAGE_SIZE,
          page: req.page,
          attributesToRetrieve: [...DISPLAYED],
          // Without words, newest articles first (entries with no date follow).
          ...(req.q ? {} : { sort: ['publishedAt:desc'] }),
        },
        ...active.map((facet) => ({
          ...base,
          filter: filterClauses(req, facet),
          facets: [facet],
          limit: 0,
        })),
      ],
    })
    const [main, ...own] = results
    const facets = emptyCounts()
    for (const facet of FACETS) facets[facet] = main.facetDistribution?.[facet] ?? {}
    active.forEach((facet, i) => {
      facets[facet] = own[i]?.facetDistribution?.[facet] ?? {}
    })
    const total = main.totalHits ?? 0
    return {
      state: 'results',
      hits: main.hits,
      total,
      page: req.page,
      totalPages: Math.min(main.totalPages ?? 0, MAX_PAGE),
      facets,
    }
  } catch (error) {
    console.error('Search failed:', error instanceof Error ? error.message : error)
    return { state: 'unavailable' }
  }
}

const CODE = /^MA[AKCD]-[A-Z0-9]+$/

/** The hit whose code the reader typed exactly («maa-000012» too), to go straight to it. */
export function exactCodeHit(q: string, hits: SearchHit[]): SearchHit | null {
  const code = q.trim().toUpperCase()
  if (!CODE.test(code)) return null
  return hits.find((hit) => hit.code === code) ?? null
}

export type Suggestion = Pick<SearchHit, 'kind' | 'code' | 'href' | 'title' | 'titleEn'>

/** Up to `SUGGEST_LIMIT` entries for what the reader is typing; empty when there is no server. */
export async function suggest(q: string): Promise<Suggestion[]> {
  const query = cleanQuery(q).slice(0, 100)
  if (fold(query).replace(/[^\p{L}\p{N}]/gu, '').length < 2) return []
  const client = queryClient()
  if (!client) return []
  try {
    const res = await client.index<Suggestion>(searchEnv().index).search(foldQuery(query), {
      locales: [...SEARCH_LOCALES],
      limit: SUGGEST_LIMIT,
      attributesToRetrieve: ['kind', 'code', 'href', 'title', 'titleEn'],
    })
    return res.hits.map(({ kind, code, href, title, titleEn }) => ({
      kind,
      code,
      href,
      title,
      titleEn: titleEn ?? null,
    }))
  } catch (error) {
    console.error('Search suggestions failed:', error instanceof Error ? error.message : error)
    return []
  }
}

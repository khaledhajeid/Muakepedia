import type { MetadataRoute } from 'next'
import type { Payload } from 'payload'

import { relationId } from '@/access/roles'
import { type SectionContent, siteSections } from '@/components/site/nav'
import { PUBLIC_ARTICLES } from '@/lib/publicArticles'
import { publicPaths } from '@/lib/publicPaths'
import { loadAuthorIndex } from '@/lib/authorPage'
import { loadPoliciesHub } from '@/lib/policyPages'
import type { Article, Author } from '@/payload-types'

import { absoluteUrl } from './site'

/*
 * What search engines and feed readers are told exists (P5-01), read as a visitor so the
 * access rules decide: nothing a visitor can't open, and nothing a page keeps out of search
 * (archived nodes, retired concepts, versions, search results). The sections are the ones the
 * masthead lists, so no address here leads to an empty page or a 404 (DESIGN.md).
 */

const visitor = { overrideAccess: false as const, depth: 0, pagination: false as const }

type Entry = MetadataRoute.Sitemap[number]

const entry = (path: string, lastModified?: string | null): Entry => ({
  url: absoluteUrl(path),
  lastModified: lastModified ?? undefined,
})

/**
 * Every public address worth indexing, newest change first within each kind; the sections
 * as the masthead lists them (`loadSectionContent`).
 */
export async function loadSitemap(
  payload: Payload,
  sections: SectionContent,
): Promise<MetadataRoute.Sitemap> {
  const [hub, articles, nodes, concepts, dossiers, authors] = await Promise.all([
    loadPoliciesHub(payload),
    payload.find({
      ...visitor,
      collection: 'articles',
      where: PUBLIC_ARTICLES,
      sort: '-updatedAt',
      select: { slug: true, updatedAt: true },
    }),
    // Archived nodes keep their pages for old links but are kept out of search.
    payload.find({
      ...visitor,
      collection: 'classification-nodes',
      where: { status: { equals: 'approved' } },
      sort: 'path',
      select: { code: true, updatedAt: true },
    }),
    // A retired concept's page stays but is kept out of search; a draft isn't public.
    payload.find({
      ...visitor,
      collection: 'concepts',
      where: { and: [{ status: { equals: 'active' } }, { code: { exists: true } }] },
      sort: 'code',
      select: { code: true, updatedAt: true },
    }),
    // The access rules keep a dossier out until it passes the production gate.
    payload.find({
      ...visitor,
      collection: 'dossiers',
      where: { code: { exists: true } },
      sort: 'code',
      select: { code: true, updatedAt: true },
    }),
    loadAuthorIndex(payload),
  ])

  return [
    entry('/'),
    ...siteSections(sections).map((s) => entry(s.href)),
    ...hub.documents.map((d) => entry(d.href, d.version.effectiveDate)),
    ...articles.docs.flatMap((a) =>
      a.slug ? [entry(publicPaths.article(a.slug), a.updatedAt)] : [],
    ),
    ...nodes.docs.flatMap((n) => (n.code ? [entry(publicPaths.node(n.code), n.updatedAt)] : [])),
    ...concepts.docs.flatMap((c) =>
      c.code ? [entry(publicPaths.concept(c.code), c.updatedAt)] : [],
    ),
    ...dossiers.docs.flatMap((d) =>
      d.code ? [entry(publicPaths.dossier(d.code), d.updatedAt)] : [],
    ),
    ...authors.map((a) => entry(a.href)),
  ]
}

export type FeedItem = {
  title: string
  url: string
  /** The permanent link by code, which outlives a change of slug. */
  guid: string
  summary: string | null
  publishedAt: string
  authors: string[]
}

/** How many of the newest articles the feed carries. */
export const FEED_SIZE = 30

/** The newest public articles, by first publication. */
export async function loadFeed(payload: Payload): Promise<FeedItem[]> {
  const { docs } = await payload.find({
    ...visitor,
    pagination: true,
    limit: FEED_SIZE,
    collection: 'articles',
    where: { and: [PUBLIC_ARTICLES, { publishedAt: { exists: true } }] },
    sort: '-publishedAt',
    select: {
      titleAr: true,
      slug: true,
      code: true,
      summary: true,
      publishedAt: true,
      authors: true,
    },
  })
  const rows = docs as Pick<
    Article,
    'id' | 'titleAr' | 'slug' | 'code' | 'summary' | 'publishedAt' | 'authors'
  >[]

  const authorIds = [
    ...new Set(rows.flatMap((a) => (a.authors ?? []).map((x) => relationId(x)))),
  ].filter((id): id is number => id != null)
  const names = new Map<number, string>()
  if (authorIds.length) {
    const { docs: people } = await payload.find({
      ...visitor,
      collection: 'authors',
      where: { id: { in: authorIds } },
      select: { nameAr: true },
    })
    for (const p of people as Pick<Author, 'id' | 'nameAr'>[])
      if (p.nameAr?.trim()) names.set(p.id, p.nameAr.trim())
  }

  return rows.flatMap((a) => {
    if (!a.slug || !a.publishedAt) return []
    const url = absoluteUrl(publicPaths.article(a.slug))
    return [
      {
        title: a.titleAr,
        url,
        guid: a.code ? absoluteUrl(publicPaths.articleCode(a.code)) : url,
        summary: a.summary?.trim() || null,
        publishedAt: a.publishedAt,
        authors: (a.authors ?? []).flatMap((x) => {
          const name = names.get(relationId(x) ?? -1)
          return name ? [name] : []
        }),
      },
    ]
  })
}

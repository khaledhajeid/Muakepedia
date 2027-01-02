import type { Payload, Where } from 'payload'

import { domains as DOCUMENTED_DOMAINS } from '@/content/domains'
import { ar } from '@/i18n/ar'
import type { Article, ClassificationNode, Home } from '@/payload-types'

import type { IndexLetter } from './alphabet'
import { loadIndexLetters } from './azIndex'
import { domainIdOf } from './nodePath'
import { PUBLIC_ARTICLES } from './publicArticles'
import { publicPaths } from './publicPaths'

/*
 * The home page's data (P3-02), read as a visitor: the Home global's words and limits, the
 * tree's domains, and the featured and latest public articles.
 */

/** A domain on the home; `linked` once it is a node of the approved tree, with its page. */
export type HomeDomain = { code: string; name: string; linked: boolean }

export type ArticleTeaser = {
  id: number
  code: string
  title: string
  summary: string | null
  level: Article['level']
  domain: string | null
  /** The domain's code, for its gate's colour and drawing (src/brand). */
  domainCode: string | null
  publishedAt: string | null
  href: string
}

export type HomeData = {
  title: string
  text: string
  domains: HomeDomain[]
  /** The tree release the domains belong to (e.g. `0.1`). */
  treeVersion: string
  featured: ArticleTeaser[]
  latest: ArticleTeaser[]
  /** The A–Z teaser's letters and counts (P3-14), empty when the global hides it. */
  index: { letter: IndexLetter; count: number }[]
  /** Whether the global shows the newsletter block (P4-05); it also needs the form open. */
  showNewsletter: boolean
}

const visitor = { overrideAccess: false as const }

/** Limits as saved, within the global's own bounds; the global's defaults when never saved. */
export function homeSettings(stored: Partial<Home> | null | undefined) {
  const saved = Boolean(stored?.updatedAt)
  const limit = (value: number | null | undefined, fallback: number, max: number) =>
    Math.min(max, Math.max(0, Math.trunc(saved && typeof value === 'number' ? value : fallback)))
  return {
    title: (saved && stored?.heroTitle?.trim()) || ar.home.heroTitle,
    text: (saved ? stored?.heroText?.trim() : null) || ar.site.description,
    featuredLimit: limit(stored?.featuredLimit, 6, 12),
    latestLimit: limit(stored?.latestLimit, 6, 24),
    showIndex: saved ? stored?.showIndex !== false : true,
    showNewsletter: saved ? stored?.showNewsletter !== false : true,
  }
}

export { domainIdOf }

/**
 * The tree's live domains, in entry order. Until leadership approves the v0.1 release the
 * seeded domains are only proposed and readers see none; the home then lists the domains as
 * the classification methodology documents them (src/content/domains.ts), as it always has.
 */
async function loadDomains(payload: Payload) {
  const { docs } = await payload.find({
    collection: 'classification-nodes',
    where: { and: [{ level: { equals: 'L1' } }, { status: { equals: 'approved' } }] },
    // Entry order: the seeded domains' is the methodology's own (Table 9).
    sort: 'id',
    limit: 50,
    depth: 0,
    select: { code: true, nameAr: true, treeVersion: true },
    ...visitor,
  })
  const nodes = docs as Pick<ClassificationNode, 'id' | 'code' | 'nameAr' | 'treeVersion'>[]
  if (!nodes.length)
    return {
      domains: DOCUMENTED_DOMAINS.map((d): HomeDomain => ({ ...d, linked: false })),
      byId: new Map(),
      version: '0.1',
    }
  const versions = nodes.map((n) => n.treeVersion).filter(Boolean)
  return {
    domains: nodes.map((n) => ({ code: n.code, name: n.nameAr, linked: true })),
    byId: new Map(nodes.map((n) => [n.id, { name: n.nameAr, code: n.code }])),
    version: versions.sort((a, b) => b.localeCompare(a, 'en', { numeric: true }))[0] ?? '0.1',
  }
}

export const TEASER_SELECT = {
  titleAr: true,
  summary: true,
  code: true,
  slug: true,
  level: true,
  publishedAt: true,
  primaryNode: true,
} as const

export type TeaserRow = Pick<
  Article,
  'id' | 'titleAr' | 'summary' | 'code' | 'slug' | 'level' | 'publishedAt' | 'primaryNode'
>

const nodeId = (v: TeaserRow['primaryNode']) => (typeof v === 'object' && v ? v.id : v)

/**
 * An article's teaser, linking to its page (P3-05), or null without a code or slug (never
 * true of a public article).
 */
export function teaserOf(
  r: TeaserRow,
  domain: { name: string; code: string } | null = null,
): ArticleTeaser | null {
  if (!r.code || !r.slug) return null
  return {
    id: r.id,
    code: r.code,
    title: r.titleAr,
    summary: r.summary?.trim() || null,
    level: r.level,
    domain: domain?.name ?? null,
    domainCode: domain?.code ?? null,
    publishedAt: r.publishedAt ?? null,
    href: publicPaths.article(r.slug),
  }
}

async function teasers(
  payload: Payload,
  rows: TeaserRow[],
  domains: Map<number, { name: string; code: string }>,
) {
  const ids = [...new Set(rows.map((r) => nodeId(r.primaryNode)).filter((v) => v != null))]
  const paths = new Map<number, number | null>()
  if (ids.length) {
    const { docs } = await payload.find({
      collection: 'classification-nodes',
      where: { id: { in: ids } },
      limit: ids.length,
      depth: 0,
      select: { path: true },
      ...visitor,
    })
    for (const n of docs) paths.set(n.id, domainIdOf(n.path))
  }
  return rows.flatMap((r) => {
    const domainId = paths.get(nodeId(r.primaryNode) as number)
    const teaser = teaserOf(r, domainId != null ? (domains.get(domainId) ?? null) : null)
    return teaser ? [teaser] : []
  })
}

export async function loadHome(payload: Payload, now = new Date()): Promise<HomeData> {
  const stored = await payload.findGlobal({ slug: 'home', depth: 0, ...visitor })
  const settings = homeSettings(stored)
  const tree = await loadDomains(payload)

  const featuredWhere: Where = {
    and: [
      PUBLIC_ARTICLES,
      { featured: { equals: true } },
      {
        or: [
          { featuredUntil: { exists: false } },
          { featuredUntil: { greater_than: now.toISOString() } },
        ],
      },
    ],
  }
  const featuredRows = settings.featuredLimit
    ? ((
        await payload.find({
          collection: 'articles',
          where: featuredWhere,
          sort: ['featuredOrder', '-publishedAt'],
          limit: settings.featuredLimit,
          depth: 0,
          select: TEASER_SELECT,
          ...visitor,
        })
      ).docs as TeaserRow[])
    : []

  // The latest leave out what the featured list already shows.
  const shown = featuredRows.map((r) => r.id)
  const latestRows = settings.latestLimit
    ? ((
        await payload.find({
          collection: 'articles',
          where: {
            and: [PUBLIC_ARTICLES, ...(shown.length ? [{ id: { not_in: shown } }] : [])],
          },
          sort: '-publishedAt',
          limit: settings.latestLimit,
          depth: 0,
          select: TEASER_SELECT,
          ...visitor,
        })
      ).docs as TeaserRow[])
    : []

  return {
    title: settings.title,
    text: settings.text,
    domains: tree.domains,
    treeVersion: tree.version,
    featured: await teasers(payload, featuredRows, tree.byId),
    latest: await teasers(payload, latestRows, tree.byId),
    index: settings.showIndex ? await loadIndexLetters(payload) : [],
    showNewsletter: settings.showNewsletter,
  }
}

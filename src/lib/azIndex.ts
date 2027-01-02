import type { Payload } from 'payload'

import type { Article } from '@/payload-types'

import { groupByLetter, type IndexLetter, type LetterGroup } from './alphabet'
import { domainIdOf } from './nodePath'
import { PUBLIC_ARTICLES } from './publicArticles'
import { publicPaths } from './publicPaths'

/*
 * The A–Z index's data (P3-14), read as a visitor: every public article, filed by letter
 * (src/lib/alphabet.ts), with its domain for the apparatus line.
 */

export type IndexEntry = {
  id: number
  code: string
  title: string
  titleEn: string | null
  domain: string | null
  href: string
}

export type AzIndex = { groups: LetterGroup<IndexEntry>[]; total: number }

const visitor = { overrideAccess: false as const }

type Row = Pick<Article, 'id' | 'titleAr' | 'titleEn' | 'code' | 'slug' | 'primaryNode'>

const nodeId = (v: Row['primaryNode']) => (typeof v === 'object' && v ? v.id : v)

/** Public articles' titles, codes and addresses (one query; the index is one page). */
async function publicRows(payload: Payload): Promise<Row[]> {
  const { docs } = await payload.find({
    collection: 'articles',
    where: PUBLIC_ARTICLES,
    pagination: false,
    depth: 0,
    select: { titleAr: true, titleEn: true, code: true, slug: true, primaryNode: true },
    ...visitor,
  })
  return (docs as Row[]).filter((r) => r.code && r.slug && r.titleAr?.trim())
}

/** Each primary node's domain (also the author page's, P3-15): node → its L1 ancestor (by path). */
export async function domainsOf(
  payload: Payload,
  rows: Pick<Row, 'primaryNode'>[],
): Promise<Map<number, { name: string; code: string }>> {
  const ids = [...new Set(rows.map((r) => nodeId(r.primaryNode)).filter((v) => v != null))]
  if (!ids.length) return new Map()
  const { docs: nodes } = await payload.find({
    collection: 'classification-nodes',
    where: { id: { in: ids } },
    pagination: false,
    depth: 0,
    select: { path: true },
    ...visitor,
  })
  const domainOf = new Map(nodes.map((n) => [n.id, domainIdOf(n.path)]))
  const domainIds = [...new Set([...domainOf.values()].filter((v) => v != null))]
  const { docs: domains } = domainIds.length
    ? await payload.find({
        collection: 'classification-nodes',
        where: { id: { in: domainIds } },
        pagination: false,
        depth: 0,
        select: { nameAr: true, code: true },
        ...visitor,
      })
    : { docs: [] }
  const byId = new Map(domains.map((d) => [d.id, { name: d.nameAr, code: d.code }]))
  const result = new Map<number, { name: string; code: string }>()
  for (const [node, domain] of domainOf) {
    const found = domain != null ? byId.get(domain) : undefined
    if (found) result.set(node, found)
  }
  return result
}

export async function loadAzIndex(payload: Payload): Promise<AzIndex> {
  const rows = await publicRows(payload)
  const domains = await domainsOf(payload, rows)
  const entries = rows.map((r): IndexEntry => ({
    id: r.id,
    code: r.code as string,
    title: r.titleAr.trim(),
    titleEn: r.titleEn?.trim() || null,
    domain: domains.get(nodeId(r.primaryNode) as number)?.name ?? null,
    href: publicPaths.article(r.slug as string),
  }))
  return { groups: groupByLetter(entries), total: entries.length }
}

/** The letters that have entries, with their counts: the home's teaser (P3-02). */
export async function loadIndexLetters(
  payload: Payload,
): Promise<{ letter: IndexLetter; count: number }[]> {
  const { docs } = await payload.find({
    collection: 'articles',
    where: PUBLIC_ARTICLES,
    pagination: false,
    depth: 0,
    select: { titleAr: true, code: true, slug: true },
    ...visitor,
  })
  const titled = (docs as Pick<Article, 'titleAr' | 'code' | 'slug'>[])
    .filter((r) => r.code && r.slug && r.titleAr?.trim())
    .map((r) => ({ title: r.titleAr.trim() }))
  return groupByLetter(titled).map((g) => ({ letter: g.letter, count: g.entries.length }))
}

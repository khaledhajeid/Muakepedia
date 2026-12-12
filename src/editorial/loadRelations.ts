import type { PayloadRequest, Where } from 'payload'

import { PUBLIC_ARTICLES } from '@/lib/publicArticles'
import type { Article } from '@/payload-types'

import { countRelations, ownRows, type RelationCounts, type RelationRow } from './relations'

/*
 * Reading article relations (src/editorial/relations.ts) with the server's access. An
 * article's own links come from the version at hand; the links that reach it come from the
 * published articles, whose live rows hold their published `relations`.
 */

type LinkingRow = Pick<Article, 'id' | 'relations'>

/** Links recorded by published articles: all of them, or those reaching `to`. */
export async function publishedRows(req: PayloadRequest, to?: number[]): Promise<RelationRow[]> {
  if (to && !to.length) return []
  const where: Where = to
    ? { and: [PUBLIC_ARTICLES, { 'relations.article': { in: to } }] }
    : PUBLIC_ARTICLES
  const { docs } = await req.payload.find({
    collection: 'articles',
    where,
    pagination: false,
    depth: 0,
    overrideAccess: true,
    req,
    select: { relations: true },
  })
  return (docs as LinkingRow[]).flatMap((d) => ownRows(d.id, d.relations))
}

/** Which of these articles readers see, and which are neither archived nor withdrawn. */
export async function articleStates(
  req: PayloadRequest,
  ids: number[],
): Promise<{ open: Set<number>; published: Set<number> }> {
  const unique = [...new Set(ids)]
  if (!unique.length) return { open: new Set(), published: new Set() }
  const { docs } = await req.payload.find({
    collection: 'articles',
    where: { id: { in: unique } },
    pagination: false,
    depth: 0,
    overrideAccess: true,
    req,
    select: { _status: true, archived: true, stage: true },
  })
  const open = new Set<number>()
  const published = new Set<number>()
  for (const d of docs as Pick<Article, 'id' | '_status' | 'archived' | 'stage'>[]) {
    if (d.archived === true || d.stage === 'withdrawn') continue
    open.add(d.id)
    if (d._status === 'published') published.add(d.id)
  }
  return { open, published }
}

/**
 * The checklist's count for an article as it would be saved: its own links to articles
 * neither archived nor withdrawn (one still in draft sets the link up for its publication),
 * and the links published articles make to it.
 */
export async function relationCountsFor(
  req: PayloadRequest,
  doc: Pick<Partial<Article>, 'id' | 'relations'>,
): Promise<RelationCounts> {
  // A new article has no id yet, and nothing links to it.
  const id = doc.id == null ? 0 : Number(doc.id)
  const own = ownRows(id, doc.relations)
  const [states, theirs] = await Promise.all([
    articleStates(
      req,
      own.map((r) => r.to),
    ),
    doc.id == null ? [] : publishedRows(req, [id]),
  ])
  return countRelations([...own.filter((r) => states.open.has(r.to)), ...theirs], id)
}

import { createLocalReq, type Payload } from 'payload'

import { type ArticleView, loadArticleView } from '@/lib/articleView'
import { outline, readingMinutes } from '@/lib/body/outline'
import type { Article, ClassificationNode } from '@/payload-types'
import { idOf, pathIds } from '@/tree/public'

export type TrailNode = Pick<ClassificationNode, 'id' | 'code' | 'nameAr'>

export type ArticlePage = ArticleView & {
  article: Article
  /** The primary node and its ancestors that readers can see, domain first. */
  trail: TrailNode[]
  words: number
  minutes: number
}

/** A day as `YYYY-MM-DD` in the site's time zone, for comparing dates as readers see them. */
const day = (iso: string) =>
  new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Riyadh' }).format(new Date(iso))

export type MetaFacts = {
  publishedAt: string | null
  /** The last review, when it fell on another day than the publication. */
  reviewedAt: string | null
  /** The periodic review date has passed (Doc 2 §9.2). */
  reviewDue: boolean
}

/** Which dates the meta strip states, as of `now`. */
export function metaFacts(
  article: Pick<Article, 'publishedAt' | 'reviewedAt' | 'reviewDueAt'>,
  now = new Date(),
): MetaFacts {
  const publishedAt = article.publishedAt ?? null
  const reviewed = article.reviewedAt ?? null
  return {
    publishedAt,
    reviewedAt: reviewed && (!publishedAt || day(reviewed) !== day(publishedAt)) ? reviewed : null,
    reviewDue: Boolean(article.reviewDueAt && new Date(article.reviewDueAt) < now),
  }
}

/**
 * An article's page (P3-05), read as a visitor: the live published text (never a draft),
 * where it sits in the tree as far as readers can see, its byline and everything its body
 * points to. Null when readers can't read it (unpublished, archived, withdrawn).
 */
export async function loadArticlePage(payload: Payload, id: number): Promise<ArticlePage | null> {
  const req = await createLocalReq({}, payload)
  const article = await payload
    .findByID({ collection: 'articles', id, depth: 0, overrideAccess: false, req })
    .catch(() => null)
  if (!article || article._status !== 'published') return null

  const primary = idOf(article.primaryNode as number | { id: number } | null)
  const [trail, view] = await Promise.all([
    primary == null ? [] : loadTrail(payload, primary, req),
    loadArticleView(payload, article, req),
  ])
  const { words } = outline(article.body)
  return { ...view, article, trail, words, minutes: readingMinutes(words) }
}

async function loadTrail(
  payload: Payload,
  nodeId: number,
  req: Awaited<ReturnType<typeof createLocalReq>>,
): Promise<TrailNode[]> {
  const node = await payload
    .findByID({
      collection: 'classification-nodes',
      id: nodeId,
      depth: 0,
      select: { path: true },
      overrideAccess: false,
      req,
    })
    .catch(() => null)
  if (!node) return []
  const ids = [...pathIds(node.path).filter((n) => n !== nodeId), nodeId]
  const { docs } = await payload.find({
    collection: 'classification-nodes',
    where: { id: { in: ids } },
    pagination: false,
    depth: 0,
    select: { code: true, nameAr: true },
    overrideAccess: false,
    req,
  })
  const byId = new Map(docs.map((n) => [n.id, n]))
  // A node readers can't see breaks the trail there: nothing below it is shown either.
  const trail: TrailNode[] = []
  for (const n of ids) {
    const found = byId.get(n)
    if (!found) break
    trail.push({ id: found.id, code: found.code, nameAr: found.nameAr })
  }
  return trail
}

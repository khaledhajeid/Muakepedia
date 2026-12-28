import type { Payload } from 'payload'

import { isNodePath, parseNodePath } from '@/access/scope'
import { PUBLIC_ARTICLES } from '@/lib/publicArticles'

/*
 * Where a message goes (docs/PLAN.md §6 item 5): to the active editors whose scope holds the
 * article's primary node, any subtree above it included. The Super Admin sees every message.
 * Complaints go to the Super Admin alone (owner's decision): Doc 2 §14.2 has them judged by
 * someone not involved in the decision, and the scope's editors usually are.
 */

export type FeedbackArticle = { id: number; path: string | null; title: string | null }

/** The article readers can see under this code, with its primary node's path. */
export async function findPublicArticle(
  payload: Payload,
  code: string,
): Promise<FeedbackArticle | null> {
  const { docs } = await payload.find({
    collection: 'articles',
    where: { and: [{ code: { equals: code } }, PUBLIC_ARTICLES] },
    depth: 1,
    limit: 1,
    pagination: false,
    overrideAccess: true,
    select: { primaryNode: true, titleAr: true },
    populate: { 'classification-nodes': { path: true } },
  })
  const article = docs[0]
  if (!article) return null
  const node = article.primaryNode
  const path = node && typeof node === 'object' && isNodePath(node.path) ? node.path : null
  return { id: article.id, path, title: article.titleAr ?? null }
}

/** Active editors whose scope covers the node at `path`; none without a node. */
export async function scopeEditors(payload: Payload, path: string | null): Promise<number[]> {
  if (!path) return []
  const { docs } = await payload.find({
    collection: 'users',
    where: {
      and: [
        { role: { equals: 'editor' } },
        { active: { not_equals: false } },
        { scopeNodes: { in: parseNodePath(path) } },
      ],
    },
    depth: 0,
    limit: 100,
    pagination: false,
    overrideAccess: true,
    select: {},
  })
  return docs.map((u) => u.id)
}

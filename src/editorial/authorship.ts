import type { PayloadRequest } from 'payload'

import { relationId } from '@/access/roles'

import type { ReviewRecord } from './review'

/*
 * Nobody approves their own work (Doc 2 §3.1: «لا يجوز أن يجمع بين التأليف والاعتماد النهائي
 * لمادته»; P2-22). An author credited on an article is linked to the staff account they use
 * (`authors.user`, set by the Super Admin); that account may not publish the article, sign
 * its checklist, grant it an exception or be named its scientific editor, and a review it
 * recorded of the article does not count: reviewers are independent of the author (§6).
 */

type Relation = number | { id: number } | null | undefined

/** The staff accounts of the article's authors, cached per request. */
export async function authorUsers(
  req: PayloadRequest,
  authors: Relation[] | null | undefined,
): Promise<Set<number>> {
  const ids = [...new Set((authors ?? []).map((a) => relationId(a)).filter((id) => id != null))]
  if (!ids.length) return new Set()
  // Field access asks for every article a request reads: once per set of authors.
  const key = `mk:authorUsers:${ids.sort((x, y) => x - y).join(',')}`
  const cached = req.context[key] as Set<number> | undefined
  if (cached) return cached
  const { docs } = await req.payload.find({
    collection: 'authors',
    where: { and: [{ id: { in: ids } }, { user: { exists: true } }] },
    pagination: false,
    depth: 0,
    overrideAccess: true,
    req,
    select: { user: true },
  })
  const users = new Set(docs.map((a) => relationId(a.user ?? null)).filter((id) => id != null))
  req.context[key] = users
  return users
}

/** Reviews by someone other than the article's authors (a name alone can't be told apart). */
export const independentReviews = <R extends ReviewRecord>(reviews: R[], authors: Set<number>) =>
  reviews.filter((r) => {
    const id = relationId(r.reviewer ?? null)
    return id == null || !authors.has(id)
  })

/**
 * The articles a staff account is credited on as an author, live or in their latest draft,
 * cached per request. Their review reports and records are hidden from that account
 * (Doc 2 §6.3.2: the reviewer's identity is never shown to the author).
 */
export async function authoredArticles(req: PayloadRequest, userId: number): Promise<number[]> {
  const key = `mk:authored:${userId}`
  const cached = req.context[key] as number[] | undefined
  if (cached) return cached
  const { docs: authors } = await req.payload.find({
    collection: 'authors',
    where: { user: { equals: userId } },
    pagination: false,
    depth: 0,
    overrideAccess: true,
    req,
    select: { updatedAt: true },
  })
  let ids: number[] = []
  if (authors.length) {
    const where = { authors: { in: authors.map((a) => a.id) } }
    const found = await Promise.all(
      [false, true].map((draft) =>
        req.payload.find({
          collection: 'articles',
          where,
          draft,
          pagination: false,
          depth: 0,
          overrideAccess: true,
          req,
          select: { updatedAt: true },
        }),
      ),
    )
    ids = [...new Set(found.flatMap((r) => r.docs.map((d) => d.id)))]
  }
  req.context[key] = ids
  return ids
}

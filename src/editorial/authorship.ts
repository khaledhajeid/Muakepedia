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

/** The staff accounts of the article's authors. */
export async function authorUsers(
  req: PayloadRequest,
  authors: Relation[] | null | undefined,
): Promise<Set<number>> {
  const ids = [...new Set((authors ?? []).map((a) => relationId(a)).filter((id) => id != null))]
  if (!ids.length) return new Set()
  const { docs } = await req.payload.find({
    collection: 'authors',
    where: { and: [{ id: { in: ids } }, { user: { exists: true } }] },
    pagination: false,
    depth: 0,
    overrideAccess: true,
    req,
    select: { user: true },
  })
  return new Set(docs.map((a) => relationId(a.user ?? null)).filter((id) => id != null))
}

/** Reviews by someone other than the article's authors (a name alone can't be told apart). */
export const independentReviews = <R extends ReviewRecord>(reviews: R[], authors: Set<number>) =>
  reviews.filter((r) => {
    const id = relationId(r.reviewer ?? null)
    return id == null || !authors.has(id)
  })

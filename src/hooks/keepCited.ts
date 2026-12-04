import type { CollectionBeforeDeleteHook, PayloadRequest, Where } from 'payload'
import { APIError } from 'payload'

/*
 * Referential protection: authors, media, references and tree nodes that articles use
 * cannot be deleted out from under them. Checks the published row and the latest draft of
 * every article (archived ones included: they keep their history and may come back).
 */

export async function articlesUsing(req: PayloadRequest, where: Where): Promise<boolean> {
  const live = await req.payload.count({
    collection: 'articles',
    where,
    overrideAccess: true,
    req,
  })
  if (live.totalDocs > 0) return true
  const drafts = await req.payload.find({
    collection: 'articles',
    where,
    draft: true,
    limit: 1,
    depth: 0,
    pagination: false,
    overrideAccess: true,
    req,
    select: { code: true },
  })
  return drafts.docs.length > 0
}

/** A `beforeDelete` hook refusing the delete while any article matches `where(id)`. */
export const keepCited =
  (where: (id: number) => Where, message: string): CollectionBeforeDeleteHook =>
  async ({ id, req }) => {
    if (await articlesUsing(req, where(Number(id)))) throw new APIError(message, 400, null, true)
  }

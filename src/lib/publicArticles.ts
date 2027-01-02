import type { Payload, Where } from 'payload'

/**
 * Articles readers see: published, not archived, not withdrawn (P2-20). A withdrawn
 * article keeps its addresses, which show the withdrawal notice instead (src/lib/withdrawal.ts).
 */
export const PUBLIC_ARTICLES: Where = {
  and: [
    { _status: { equals: 'published' } },
    { archived: { not_equals: true } },
    { or: [{ stage: { not_equals: 'withdrawn' } }, { stage: { exists: false } }] },
  ],
}

/** Which of these articles have a published live row, whatever draft lies over it. */
export async function onSiteIds(payload: Payload, ids: number[]): Promise<Set<number>> {
  if (!ids.length) return new Set()
  const { docs } = await payload.find({
    collection: 'articles',
    where: { and: [{ id: { in: ids } }, { _status: { equals: 'published' } }] },
    pagination: false,
    depth: 0,
    select: { code: true },
    overrideAccess: true,
  })
  return new Set(docs.map((d) => d.id))
}

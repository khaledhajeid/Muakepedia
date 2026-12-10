import type { Where } from 'payload'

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

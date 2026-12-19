import type { Payload } from 'payload'

/**
 * Names of the classification nodes the search page shows by code (P3-13): its domain and
 * field facets and each hit's place. The index keeps codes, so a renamed node needs no
 * reindex; names are read here, as a visitor, in entry order (the tree's own).
 */
export async function nodeNamesByCode(
  payload: Payload,
  codes: Iterable<string>,
): Promise<Map<string, string>> {
  const wanted = [...new Set(codes)]
  if (!wanted.length) return new Map()
  const { docs } = await payload.find({
    collection: 'classification-nodes',
    where: { code: { in: wanted } },
    pagination: false,
    depth: 0,
    sort: 'id',
    select: { code: true, nameAr: true },
    overrideAccess: false,
  })
  return new Map(docs.map((n) => [n.code, n.nameAr]))
}

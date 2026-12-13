import type { PayloadRequest } from 'payload'

import { relationId } from '@/access/roles'

/**
 * How many Arabic equivalents the concepts documented by each article have (Doc 2 §5, level
 * D's minimum references): for every concept that lists the article and is not merged or
 * split away, its Arabic terms, whatever their usage. Read with the server's access: the
 * figure judges the article, not what the caller may see.
 */
export async function arabicEquivalents(
  req: PayloadRequest,
  articleIds: number[],
): Promise<Map<number, number>> {
  const out = new Map<number, number>()
  if (!articleIds.length) return out
  const { docs: concepts } = await req.payload.find({
    collection: 'concepts',
    where: {
      and: [{ articles: { in: articleIds } }, { status: { not_in: ['merged', 'split'] } }],
    },
    pagination: false,
    depth: 0,
    overrideAccess: true,
    req,
    select: { articles: true },
  })
  if (!concepts.length) return out
  const { docs: terms } = await req.payload.find({
    collection: 'terms',
    where: {
      and: [{ concept: { in: concepts.map((c) => c.id) } }, { form: { equals: 'arabic' } }],
    },
    pagination: false,
    depth: 0,
    overrideAccess: true,
    req,
    select: { concept: true },
  })
  const perConcept = new Map<number, number>()
  for (const term of terms) {
    const id = relationId(term.concept ?? null)
    if (id != null) perConcept.set(id, (perConcept.get(id) ?? 0) + 1)
  }
  const wanted = new Set(articleIds)
  for (const concept of concepts) {
    const n = perConcept.get(concept.id) ?? 0
    for (const a of concept.articles ?? []) {
      const id = relationId(a as never)
      if (id != null && wanted.has(id)) out.set(id, (out.get(id) ?? 0) + n)
    }
  }
  return out
}

import type { Payload } from 'payload'

import { relationId } from '@/access/roles'
import { formatBibliography } from '@/lib/cite/apa'
import { CONCEPT_CODE, TERM_CODE } from '@/lib/articleCode'
import type { CslItem } from '@/lib/csl'
import { PUBLIC_ARTICLES } from '@/lib/publicArticles'
import { publicPaths } from '@/lib/publicPaths'
import type { Concept, ConceptHistory, Term } from '@/payload-types'

/*
 * What the public concept page (`/t/MAC-…`, P2-26) shows, read as an anonymous visitor so
 * only published concepts, their terms and history, approved nodes and published articles
 * come back. A term's code leads to its concept; a merged concept to the one that replaced it.
 */

export type ConceptRef = { code: string; nameAr: string; href: string }
export type FormattedSource = { html: string; dir: 'rtl' | 'ltr' }

export type ConceptPage =
  | { kind: 'redirect'; to: string }
  | {
      kind: 'concept'
      concept: Concept
      terms: Term[]
      field: string | null
      broader: ConceptRef[]
      narrower: ConceptRef[]
      related: ConceptRef[]
      splitInto: ConceptRef[]
      articles: { href: string; title: string }[]
      history: ConceptHistory[]
      /** Formatted references by id: definition, terms, coiners, history. */
      sources: Map<number, FormattedSource>
    }

const ids = (values: unknown): number[] => [
  ...new Set(
    (Array.isArray(values) ? values : [])
      .map((v) => relationId(v as never))
      .filter((v): v is number => v != null),
  ),
]

const common = { overrideAccess: false, depth: 0, pagination: false } as const

export async function loadConceptPage(payload: Payload, code: string): Promise<ConceptPage | null> {
  if (TERM_CODE.test(code)) {
    const { docs } = await payload.find({
      ...common,
      collection: 'terms',
      where: { code: { equals: code } },
      limit: 1,
      select: { concept: true },
    })
    const conceptId = relationId(docs[0]?.concept ?? null)
    if (conceptId == null) return null
    const concept = await payload
      .findByID({ collection: 'concepts', id: conceptId, depth: 0, overrideAccess: false })
      .catch(() => null)
    return concept?.code
      ? { kind: 'redirect', to: `${publicPaths.concept(concept.code)}#${code}` }
      : null
  }
  if (!CONCEPT_CODE.test(code)) return null

  const { docs } = await payload.find({
    ...common,
    collection: 'concepts',
    where: { code: { equals: code } },
    limit: 1,
  })
  const concept = docs[0]
  if (!concept) return null
  if (concept.status === 'merged') {
    const target = await payload
      .findByID({
        collection: 'concepts',
        id: relationId(concept.mergedInto ?? null) ?? -1,
        depth: 0,
        overrideAccess: false,
      })
      .catch(() => null)
    if (target?.code) return { kind: 'redirect', to: publicPaths.concept(target.code) }
  }

  const linkedIds = ids([
    ...(concept.broader ?? []),
    ...(concept.related ?? []),
    ...(concept.splitInto ?? []),
  ])
  // Which articles a concept lists is staff-only on the row; the page shows the published ones.
  const own = await payload.findByID({
    collection: 'concepts',
    id: concept.id,
    depth: 0,
    overrideAccess: true,
    select: { articles: true },
  })
  const articleIds = ids(own.articles)

  const [terms, linked, back, field, articles, history] = await Promise.all([
    payload.find({
      ...common,
      collection: 'terms',
      where: { concept: { equals: concept.id } },
      sort: 'createdAt',
    }),
    linkedIds.length
      ? payload.find({
          ...common,
          collection: 'concepts',
          where: { id: { in: linkedIds } },
          select: { code: true, nameAr: true },
        })
      : null,
    // Narrower concepts, and related ones linked from the other end.
    payload.find({
      ...common,
      collection: 'concepts',
      where: {
        or: [{ broader: { equals: concept.id } }, { related: { equals: concept.id } }],
      },
      select: { code: true, nameAr: true, broader: true, related: true },
    }),
    relationId(concept.field ?? null) != null
      ? payload
          .findByID({
            collection: 'classification-nodes',
            id: relationId(concept.field ?? null)!,
            depth: 0,
            overrideAccess: false,
            select: { nameAr: true },
          })
          .catch(() => null)
      : null,
    articleIds.length
      ? payload.find({
          ...common,
          collection: 'articles',
          where: { and: [{ id: { in: articleIds } }, PUBLIC_ARTICLES] },
          select: { slug: true, titleAr: true },
        })
      : null,
    payload.find({
      ...common,
      collection: 'concept-history',
      where: { concept: { equals: concept.id } },
      sort: 'at',
    }),
  ])

  const ref = (c: { code?: string | null; nameAr: string }): ConceptRef | null =>
    c.code ? { code: c.code, nameAr: c.nameAr, href: publicPaths.concept(c.code) } : null
  const byId = new Map((linked?.docs ?? []).map((c) => [c.id, ref(c)]))
  const pick = (list: unknown) =>
    ids(list)
      .map((id) => byId.get(id))
      .filter((c): c is ConceptRef => Boolean(c))

  const related = pick(concept.related)
  for (const c of back.docs) {
    const r = ref(c)
    if (r && ids(c.related).includes(concept.id) && !related.some((x) => x.code === r.code)) {
      related.push(r)
    }
  }
  const narrower = back.docs
    .filter((c) => ids(c.broader).includes(concept.id))
    .map(ref)
    .filter((c): c is ConceptRef => Boolean(c))

  const sourceIds = ids([
    concept.definitionSource,
    ...terms.docs.flatMap((t) => [...(t.sources ?? []), t.coinerSource]),
    ...history.docs.map((h) => h.source),
  ])
  const refs = sourceIds.length
    ? await payload.find({
        ...common,
        collection: 'references',
        where: { id: { in: sourceIds } },
        select: { csl: true },
      })
    : null
  const items = (refs?.docs ?? [])
    .filter((r) => r.csl && typeof r.csl === 'object' && !Array.isArray(r.csl))
    .map((r) => ({ ...(r.csl as CslItem), id: String(r.id) }))
  const sources = new Map(
    (items.length ? formatBibliography(items) : []).map((e) => [
      Number(e.id),
      { html: e.html, dir: e.dir === 'ltr' ? ('ltr' as const) : ('rtl' as const) },
    ]),
  )

  return {
    kind: 'concept',
    concept,
    terms: terms.docs,
    field: field?.nameAr ?? null,
    broader: pick(concept.broader),
    narrower,
    related,
    splitInto: pick(concept.splitInto),
    articles: (articles?.docs ?? [])
      .filter((a) => a.slug)
      .map((a) => ({ href: publicPaths.article(a.slug!), title: a.titleAr })),
    history: history.docs,
    sources,
  }
}

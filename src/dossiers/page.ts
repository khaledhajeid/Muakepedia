import type { Payload } from 'payload'

import { relationId } from '@/access/roles'
import { DOSSIER_CODE } from '@/lib/articleCode'
import { PUBLIC_ARTICLES } from '@/lib/publicArticles'
import { publicPaths } from '@/lib/publicPaths'
import type { Dossier } from '@/payload-types'
import { PUBLIC_CONCEPT_STATUSES } from '@/terminology/rules'

/*
 * What the public dossier page (`/d/MAD-…`, P2-27) shows, read as an anonymous visitor: only
 * dossiers past the production gate, and of them what readers are told (Doc 2 §4.5): the
 * rationale, the scope and what is excluded, the published summary of the selection
 * decision, the published concepts it covers and its published articles. The other sections
 * are staff-only fields and don't come back.
 */

export type DossierLink = { href: string; title: string; code: string | null }

export type DossierPage = {
  dossier: Dossier
  field: string | null
  concepts: DossierLink[]
  /** Articles whose primary dossier this is. */
  articles: DossierLink[]
  /** Articles that refer to it as a related dossier. */
  related: DossierLink[]
}

const common = { overrideAccess: false, depth: 0, pagination: false } as const

const ids = (values: unknown): number[] => [
  ...new Set(
    (Array.isArray(values) ? values : [])
      .map((v) => relationId(v as never))
      .filter((v): v is number => v != null),
  ),
]

export async function loadDossierPage(payload: Payload, code: string): Promise<DossierPage | null> {
  if (!DOSSIER_CODE.test(code)) return null
  const { docs } = await payload.find({
    ...common,
    collection: 'dossiers',
    where: { code: { equals: code } },
    limit: 1,
  })
  const dossier = docs[0]
  if (!dossier) return null

  const fieldId = relationId(dossier.field ?? null)
  const conceptIds = ids(dossier.concepts)
  const articleSelect = { slug: true, titleAr: true, code: true } as const

  const [field, concepts, primary, related] = await Promise.all([
    fieldId != null
      ? payload
          .findByID({
            collection: 'classification-nodes',
            id: fieldId,
            depth: 0,
            overrideAccess: false,
            select: { nameAr: true },
          })
          .catch(() => null)
      : null,
    conceptIds.length
      ? payload.find({
          ...common,
          collection: 'concepts',
          where: {
            and: [{ id: { in: conceptIds } }, { status: { in: [...PUBLIC_CONCEPT_STATUSES] } }],
          },
          sort: 'nameAr',
          select: { code: true, nameAr: true },
        })
      : null,
    payload.find({
      ...common,
      collection: 'articles',
      where: { and: [{ primaryDossier: { equals: dossier.id } }, PUBLIC_ARTICLES] },
      sort: 'titleAr',
      select: articleSelect,
    }),
    payload.find({
      ...common,
      collection: 'articles',
      where: { and: [{ relatedDossiers: { equals: dossier.id } }, PUBLIC_ARTICLES] },
      sort: 'titleAr',
      select: articleSelect,
    }),
  ])

  const toArticle = (a: { slug?: string | null; titleAr: string; code?: string | null }) =>
    a.slug ? { href: publicPaths.article(a.slug), title: a.titleAr, code: a.code ?? null } : null
  const primaryLinks = primary.docs.map(toArticle).filter((a): a is DossierLink => Boolean(a))
  const primaryHrefs = new Set(primaryLinks.map((a) => a.href))

  return {
    dossier,
    field: field?.nameAr ?? null,
    concepts: (concepts?.docs ?? [])
      .filter((c) => c.code)
      .map((c) => ({ href: publicPaths.concept(c.code!), title: c.nameAr, code: c.code! })),
    articles: primaryLinks,
    related: related.docs
      .map(toArticle)
      .filter((a): a is DossierLink => Boolean(a) && !primaryHrefs.has(a!.href)),
  }
}

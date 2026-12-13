import type { PayloadRequest } from 'payload'

import { relationId } from '@/access/roles'
import { ARTICLE_CODE } from '@/lib/articleCode'
import { linkedArticleIds } from '@/lib/body/outline'
import { PUBLIC_ARTICLES } from '@/lib/publicArticles'
import { linkedConceptIds } from '@/lexical/glossary'
import type { Article } from '@/payload-types'
import { inProduction } from '@/dossiers/rules'
import { arabicEquivalents } from '@/terminology/load'
import { withEquivalents } from '@/terminology/rules'

import { authorUsers, independentReviews } from './authorship'
import { autoChecks, type AutoResult, type MediaFacts, type MetadataField } from './checklist'
import { loadStandards } from './load'
import { relationCountsFor } from './loadRelations'
import { meetsReviewGate } from './review'
import { isArticleLevel } from './standards'

const ids = (values: unknown[] | null | undefined): number[] =>
  [...new Set((values ?? []).map((v) => relationId(v as never)).filter((v) => v != null))].map(
    Number,
  )

const blank = (value: unknown) => typeof value !== 'string' || value.trim() === ''

/**
 * The checklist's automatic items for an article as it would be saved (`doc`: the stored
 * article with this save's changes). Reads with the server's access: the checklist judges
 * the article, not what the caller may see.
 */
export async function checkArticle(
  req: PayloadRequest,
  doc: Partial<Article>,
): Promise<AutoResult[]> {
  const { payload } = req
  const level = isArticleLevel(doc.level) ? doc.level : null

  const code =
    typeof doc.code === 'string' && ARTICLE_CODE.test(doc.code)
      ? (
          await payload.count({
            collection: 'articles',
            where: {
              and: [
                { code: { equals: doc.code } },
                ...(doc.id != null ? [{ id: { not_equals: doc.id } }] : []),
              ],
            },
            overrideAccess: true,
            req,
          })
        ).totalDocs === 0
      : false

  const referenceIds = ids(doc.references)
  const mediaIds = ids([doc.leadMedia, ...(doc.bodyMedia ?? [])])
  const linked = linkedArticleIds(doc.body)
    .map(Number)
    .filter((id) => id !== doc.id)
  const concepts = linkedConceptIds(doc.body).map(Number)

  const [standards, refs, media, live, authors, relations] = await Promise.all([
    loadStandards(payload, req),
    referenceIds.length
      ? payload.find({
          collection: 'references',
          where: { id: { in: referenceIds } },
          pagination: false,
          depth: 0,
          overrideAccess: true,
          req,
          select: { tier: true },
        })
      : null,
    mediaIds.length
      ? payload.find({
          collection: 'media',
          where: { id: { in: mediaIds } },
          pagination: false,
          depth: 0,
          overrideAccess: true,
          req,
          select: { status: true, alt: true, credit: true, license: true },
        })
      : null,
    linked.length
      ? payload.count({
          collection: 'articles',
          where: { and: [{ id: { in: linked } }, PUBLIC_ARTICLES] },
          overrideAccess: true,
          req,
        })
      : null,
    authorUsers(req, doc.authors),
    relationCountsFor(req, doc),
  ])
  // Terms the body links to must be active concepts of the term base (P2-26).
  const dossierId = relationId(doc.primaryDossier ?? null)
  const [activeConcepts, equivalents, dossier] = await Promise.all([
    concepts.length
      ? payload.count({
          collection: 'concepts',
          where: { and: [{ id: { in: concepts } }, { status: { equals: 'active' } }] },
          overrideAccess: true,
          req,
        })
      : null,
    level === 'D' && doc.id != null
      ? arabicEquivalents(req, [doc.id]).then((m) => m.get(doc.id!) ?? 0)
      : 0,
    // Articles are produced in a dossier approved for production (P2-27; Doc 1 §6.1).
    dossierId != null
      ? payload
          .findByID({
            collection: 'dossiers',
            id: dossierId,
            depth: 0,
            overrideAccess: true,
            req,
            select: { status: true },
          })
          .catch(() => null)
      : null,
  ])

  const tierOf = new Map((refs?.docs ?? []).map((r) => [r.id, r.tier ?? null]))
  const mediaOf = new Map((media?.docs ?? []).map((m) => [m.id, m as MediaFacts]))
  const missingMetadata: MetadataField[] = []
  if (blank(doc.titleAr)) missingMetadata.push('titleAr')
  if (blank(doc.summary)) missingMetadata.push('summary')
  if (relationId(doc.primaryNode ?? null) == null) missingMetadata.push('primaryNode')
  if (!ids(doc.authors).length) missingMetadata.push('authors')

  return autoChecks({
    level: level != null,
    dossier: inProduction(dossier?.status),
    code,
    standard: level ? withEquivalents(level, standards.levels[level], equivalents) : null,
    equivalents,
    terms: {
      linked: concepts.length,
      unregistered: concepts.length - (activeConcepts?.totalDocs ?? 0),
    },
    // A reference that no longer exists counts, below tier 1.
    tiers: referenceIds.map((id) => tierOf.get(id) ?? null),
    reviewMet:
      level != null && meetsReviewGate(level, independentReviews(doc.reviews ?? [], authors)),
    excepted: Boolean(doc.reviewException?.granted),
    disclosures: doc.disclosures ?? null,
    media: mediaIds.map((id) => mediaOf.get(id) ?? null),
    unpublishedLinks: linked.length - (live?.totalDocs ?? 0),
    relations,
    minRelations: standards.minRelations,
    missingMetadata,
  })
}

import type { Payload, RequiredDataFromCollectionSlug } from 'payload'

import { ATTESTED_ITEMS } from '@/editorial/checklist'
import { nextCode } from '@/lib/articleCode'
import type { Article } from '@/payload-types'

import { REVIEWED_C } from './reviews'

/*
 * What a level C article needs to pass the quality checklist (P2-21), for tests that publish
 * articles: the recorded reviews, tier 1 references, an author, a summary, every
 * attestation, the disclosures (P2-22), an upper article (P2-24), a primary dossier in
 * production (P2-27) and the editor's signature.
 * Ten tier 1 references meet any level's minimum. The references, the author and the upper
 * article (a draft no test publishes) and the dossier are shared by all tests, found or created once, and
 * never removed (a published test article may still cite them when another test's clean-up
 * runs).
 */

/** Every attestation ticked, and signed. */
export const SIGNED_CHECKLIST = {
  ...Object.fromEntries(ATTESTED_ITEMS.map((item) => [item, true])),
  signed: true,
} as NonNullable<Article['checklist']>

export type Publishable = {
  level: 'C'
  reviews: typeof REVIEWED_C
  summary: string
  authors: number[]
  references: number[]
  checklist: NonNullable<Article['checklist']>
  disclosures: NonNullable<Article['disclosures']>
  relations: { article: number; type: 'broader' }[]
  primaryDossier: number
}

const MARK = 'مرجع ثابت لاختبارات قائمة الجودة'
const AUTHOR = 'مؤلف ثابت لاختبارات قائمة الجودة'
const UPPER = 'مقالة أعلى ثابتة لاختبارات قائمة الجودة'
const DOSSIER = 'ملف ثابت لاختبارات قائمة الجودة'

async function findOrCreateReference(payload: Payload, n: number): Promise<number> {
  const title = `${MARK} ${n}`
  const { docs } = await payload.find({
    collection: 'references',
    where: { title: { equals: title } },
    limit: 1,
    depth: 0,
    overrideAccess: true,
  })
  if (docs[0]) return docs[0].id
  const created = await payload.create({
    collection: 'references',
    data: {
      type: 'book',
      tier: '1',
      title,
      year: 2020,
      contributors: [{ role: 'author', kind: 'person', family: 'كاتب' }],
    } as RequiredDataFromCollectionSlug<'references'>,
    overrideAccess: true,
  })
  return created.id
}

async function findOrCreateAuthor(payload: Payload): Promise<number> {
  const { docs } = await payload.find({
    collection: 'authors',
    where: { nameAr: { equals: AUTHOR } },
    limit: 1,
    depth: 0,
    overrideAccess: true,
  })
  if (docs[0]) return docs[0].id
  const created = await payload.create({
    collection: 'authors',
    data: { nameAr: AUTHOR } as RequiredDataFromCollectionSlug<'authors'>,
    overrideAccess: true,
  })
  return created.id
}

/** The shared upper article: a draft, which sets the link up without being published. */
export async function upperArticle(payload: Payload): Promise<number> {
  const { docs } = await payload.find({
    collection: 'articles',
    where: { titleAr: { equals: UPPER } },
    draft: true,
    limit: 1,
    depth: 0,
    overrideAccess: true,
  })
  if (docs[0]) return docs[0].id
  const created = await payload.create({
    collection: 'articles',
    data: { titleAr: UPPER, _status: 'draft' } as RequiredDataFromCollectionSlug<'articles'>,
    draft: true,
    overrideAccess: true,
  })
  return created.id
}

/**
 * The shared dossier, in production. Written straight to the database: reaching that status
 * takes assessments and two leadership decisions, which tests/int/dossiers.int.spec.ts covers.
 */
export async function productionDossier(payload: Payload): Promise<number> {
  const { docs } = await payload.find({
    collection: 'dossiers',
    where: { titleAr: { equals: DOSSIER } },
    limit: 1,
    depth: 0,
    overrideAccess: true,
  })
  if (docs[0]) return docs[0].id
  const created = await payload.db.create({
    collection: 'dossiers',
    data: {
      titleAr: DOSSIER,
      rationale: 'مبررات',
      scope: 'نطاق',
      status: 'inProduction',
      code: await nextCode(payload, 'dossier'),
    },
  })
  return created.id as number
}

/** Fields that let a level C article pass the checklist; spread them before a test's own. */
export async function publishable(payload: Payload): Promise<Publishable> {
  const references: number[] = []
  for (let n = 1; n <= 10; n++) references.push(await findOrCreateReference(payload, n))
  return {
    level: 'C',
    reviews: REVIEWED_C,
    summary: 'موجز المقالة.',
    authors: [await findOrCreateAuthor(payload)],
    references,
    checklist: SIGNED_CHECKLIST,
    disclosures: { coi: 'none', aiUse: 'none' },
    relations: [{ article: await upperArticle(payload), type: 'broader' }],
    primaryDossier: await productionDossier(payload),
  }
}

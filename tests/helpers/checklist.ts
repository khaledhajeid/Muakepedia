import type { Payload, RequiredDataFromCollectionSlug } from 'payload'

import { ATTESTED_ITEMS } from '@/editorial/checklist'
import type { Article } from '@/payload-types'

import { REVIEWED_C } from './reviews'

/*
 * What a level C article needs to pass the quality checklist (P2-21), for tests that publish
 * articles: the recorded reviews, tier 1 references, an author, a summary, every
 * attestation, the disclosures (P2-22) and the editor's signature. Ten tier 1 references meet any level's minimum. The references and the author are shared by all
 * tests, found or created once, and never removed (a published test article may still cite
 * them when another test's clean-up runs).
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
}

const MARK = 'مرجع ثابت لاختبارات قائمة الجودة'
const AUTHOR = 'مؤلف ثابت لاختبارات قائمة الجودة'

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
  }
}

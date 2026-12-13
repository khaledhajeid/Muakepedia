import {
  createLocalReq,
  getPayload,
  type Payload,
  type RequiredDataFromCollectionSlug,
} from 'payload'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'

import { quality } from '@/dashboard/data'
import { loadStandards } from '@/editorial/load'
import { DEFAULT_STANDARDS, STANDARDS_SLUG } from '@/editorial/standards'
import config from '@/payload.config'
import type { Article, ClassificationNode, User } from '@/payload-types'

import { cleanupTree, codeMaker } from '../helpers/tree'
import { REVIEWED_ALL } from '../helpers/reviews'
import { publishable, type Publishable, SIGNED_CHECKLIST } from '../helpers/checklist'

/*
 * Article levels and the editorial standards (P2-17): a level to publish, the next review
 * from the level's interval, the global's values in force, and the dashboard's references
 * indicator with the tier rule.
 */

const PASSWORD = 'int-Local-Only-Pass-1!'
const tag = `standards-${Date.now()}`
const { next: nextCode, issued } = codeMaker()

let payload: Payload
let ready: Publishable
let superAdmin: User
let editor: User
let field: ClassificationNode

const verified = (user: User) => ({ ...user, _strategy: 'totp' }) as User
const as = (user: User) => ({ user: verified(user), overrideAccess: false as const })

const rejectsOn = (promise: Promise<unknown>, path: string) =>
  expect(promise).rejects.toMatchObject({ data: { errors: [expect.objectContaining({ path })] } })

let seq = 0
const draft = (data: Partial<Article> = {}) =>
  payload.create({
    collection: 'articles',
    data: {
      titleAr: `مقالة ${tag} ${++seq}`,
      primaryNode: field.id,
      summary: ready.summary,
      authors: ready.authors,
      references: ready.references,
      disclosures: ready.disclosures,
      relations: ready.relations,
      primaryDossier: ready.primaryDossier,
      reviews: REVIEWED_ALL,
      ...data,
    } as Article,
    draft: true,
    ...as(editor),
  })

const publish = (id: number, data: Partial<Article> = {}) =>
  payload.update({
    collection: 'articles',
    id,
    data: { checklist: SIGNED_CHECKLIST, ...data, _status: 'published' },
    ...as(editor),
  })

const reference = (tier: '1' | '2' | '3') =>
  payload.create({
    collection: 'references',
    data: {
      type: 'book',
      tier,
      title: `مرجع ${tag} ${++seq}`,
      year: 2020,
      contributors: [{ role: 'author', kind: 'person', family: 'كاتب' }],
    } as RequiredDataFromCollectionSlug<'references'>,
    overrideAccess: true,
  })

describe('Article levels and editorial standards', () => {
  beforeAll(async () => {
    payload = await getPayload({ config: await config })
    ready = await publishable(payload)
    const domain = await payload.create({
      collection: 'classification-nodes',
      data: {
        code: nextCode(),
        nameAr: `مجال ${tag}`,
        nameEn: `Domain ${tag}`,
        level: 'L1',
        status: 'approved',
      } as RequiredDataFromCollectionSlug<'classification-nodes'>,
      overrideAccess: true,
    })
    field = domain
    superAdmin = await payload.create({
      collection: 'users',
      data: { email: `${tag}-admin@example.test`, password: PASSWORD, role: 'superAdmin' },
      overrideAccess: true,
    })
    editor = await payload.create({
      collection: 'users',
      data: {
        email: `${tag}-editor@example.test`,
        password: PASSWORD,
        role: 'editor',
        scopeNodes: [domain.id],
      },
      overrideAccess: true,
    })
  })

  afterAll(async () => {
    await payload.delete({
      collection: 'articles',
      where: { titleAr: { like: tag } },
      overrideAccess: true,
    })
    await payload.delete({
      collection: 'references',
      where: { title: { like: tag } },
      overrideAccess: true,
    })
    await cleanupTree(payload, { tag, codes: issued })
    await payload.delete({
      collection: 'users',
      where: { email: { like: tag } },
      overrideAccess: true,
    })
  })

  it('saves drafts without a level, and publishes nothing without one', async () => {
    const a = await draft()
    await rejectsOn(publish(a.id), 'level')
    const live = await publish(a.id, { level: 'B' })
    expect(live._status).toBe('published')
  })

  it('sets the next review from the level’s interval when left blank', async () => {
    const c = await publish((await draft({ level: 'C', reviewedAt: '2026-03-15T12:00:00Z' })).id)
    expect(c.reviewDueAt?.slice(0, 10)).toBe('2027-09-15')

    // No review yet: from today.
    const a = await publish((await draft({ level: 'A' })).id)
    const due = new Date(a.reviewDueAt!)
    const expected = new Date()
    expected.setUTCMonth(expected.getUTCMonth() + 12)
    expect(Math.abs(due.getTime() - expected.getTime())).toBeLessThan(2 * 24 * 3600 * 1000)

    // Level D: on a trigger, no date.
    const d = await publish((await draft({ level: 'D' })).id)
    expect(d.reviewDueAt ?? null).toBeNull()

    // A date set by hand stays.
    const set = await publish((await draft({ level: 'C', reviewDueAt: '2026-12-31T12:00:00Z' })).id)
    expect(set.reviewDueAt?.slice(0, 10)).toBe('2026-12-31')
  })

  it('uses the standards the Super Admin saves, and only they may change them', async () => {
    expect(await loadStandards(payload)).toEqual(DEFAULT_STANDARDS)
    await expect(
      payload.updateGlobal({
        slug: STANDARDS_SLUG,
        data: { c: { reviewMonths: 6 } },
        ...as(editor),
      }),
    ).rejects.toThrow()

    try {
      await payload.updateGlobal({
        slug: STANDARDS_SLUG,
        data: { c: { reviewMonths: 6 } },
        ...as(superAdmin),
      })
      const standards = await loadStandards(payload)
      expect(standards.levels.C.reviewMonths).toBe(6)
      // Every other value keeps the documents' default.
      expect(standards.levels.A).toEqual(DEFAULT_STANDARDS.levels.A)
      expect(standards.levels.C.sections).toEqual(DEFAULT_STANDARDS.levels.C.sections)

      const c = await publish((await draft({ level: 'C', reviewedAt: '2026-03-15T12:00:00Z' })).id)
      expect(c.reviewDueAt?.slice(0, 10)).toBe('2026-09-15')
    } finally {
      await payload.updateGlobal({
        slug: STANDARDS_SLUG,
        data: { c: { reviewMonths: DEFAULT_STANDARDS.levels.C.reviewMonths } },
        overrideAccess: true,
      })
    }
  })

  it('counts an article short of its tier rule as not meeting the references indicator', async () => {
    const req = await createLocalReq({ user: verified(superAdmin) as never }, payload)
    const before = (await quality(req))!.references

    // Level C: three references, at least one of the first tier. The checklist publishes
    // only articles that meet it; standards raised afterwards leave some short.
    const [first, second, third] = await Promise.all([
      reference('1'),
      reference('2'),
      reference('2'),
    ])
    await rejectsOn(
      publish((await draft({ level: 'C', references: [second.id, third.id] })).id),
      'checklist',
    )
    const short = await publish((await draft({ level: 'C' })).id, {
      references: [first.id, second.id, third.id],
    })
    const ok = await publish((await draft({ level: 'C' })).id, {
      references: [first.id, (await reference('1')).id, third.id],
    })
    expect(short.references).toHaveLength(3)
    expect(ok.references).toHaveLength(3)

    try {
      await payload.updateGlobal({
        slug: STANDARDS_SLUG,
        data: { c: { tierRule: 'majority' } },
        overrideAccess: true,
      })
      const after = (await quality(req))!.references
      expect(after.of - before.of).toBe(2)
      expect(after.met - before.met).toBe(1)
      expect(after.tiers - before.tiers).toBe(1)
    } finally {
      await payload.updateGlobal({
        slug: STANDARDS_SLUG,
        data: { c: { tierRule: DEFAULT_STANDARDS.levels.C.tierRule } },
        overrideAccess: true,
      })
    }
  })
})

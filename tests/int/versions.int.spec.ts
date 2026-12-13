import {
  createLocalReq,
  getPayload,
  type Payload,
  type RequiredDataFromCollectionSlug,
  restoreVersionOperation,
} from 'payload'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'

import { loadArticleVersion } from '@/lib/articleVersion'
import config from '@/payload.config'
import type { Article, ClassificationNode, User } from '@/payload-types'

import { publishable, type Publishable, SIGNED_CHECKLIST } from '../helpers/checklist'
import { cleanupTree, codeMaker } from '../helpers/tree'

/*
 * Versions and corrections (P2-19; Doc 2 §9.1): 1.0 at first publication, minor and
 * substantial corrections, a changelog only the server writes, the review date a
 * republication moves, and fixed versions readers can cite.
 */

const PASSWORD = 'int-Local-Only-Pass-1!'
const tag = `versions-${Date.now()}`
const { next: nextCode, issued } = codeMaker()

let payload: Payload
let ready: Publishable
let editor: User
let reviewer: User
let field: ClassificationNode

const verified = (user: User) => ({ ...user, _strategy: 'totp' }) as User
const as = (user: User) => ({ user: verified(user), overrideAccess: false as const })

const rejectsOn = (promise: Promise<unknown>, path: string) =>
  expect(promise).rejects.toMatchObject({ data: { errors: [expect.objectContaining({ path })] } })

const today = () => new Date().toISOString().slice(0, 10)

let seq = 0
const publishNew = (data: Partial<Article> = {}) =>
  payload.create({
    collection: 'articles',
    data: {
      titleAr: `مقالة ${tag} ${++seq}`,
      primaryNode: field.id,
      ...ready,
      summary: 'النص الأول',
      _status: 'published',
      ...data,
    } as Article,
    ...as(editor),
  })

const republish = (id: number, data: Partial<Article> = {}, user = editor) =>
  payload.update({
    collection: 'articles',
    id,
    data: { checklist: SIGNED_CHECKLIST, ...data, _status: 'published' },
    ...as(user),
  })

describe('Versions and corrections', () => {
  beforeAll(async () => {
    payload = await getPayload({ config: await config })
    ready = await publishable(payload)
    field = await payload.create({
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
    editor = await payload.create({
      collection: 'users',
      data: {
        email: `${tag}-editor@example.test`,
        password: PASSWORD,
        role: 'editor',
        scopeNodes: [field.id],
      },
      overrideAccess: true,
    })
    reviewer = await payload.create({
      collection: 'users',
      data: {
        email: `${tag}-reviewer@example.test`,
        password: PASSWORD,
        role: 'reviewer',
        supervisor: editor.id,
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
    await cleanupTree(payload, { tag, codes: issued })
    await payload.delete({
      collection: 'users',
      where: { email: { like: tag } },
      overrideAccess: true,
    })
  })

  it('numbers each publication and keeps a changelog only the server writes', async () => {
    const a = await publishNew({
      changelog: [{ version: '9.9', date: '2020-01-01', kind: 'first' }],
      versionNumber: '7.0',
    } as Partial<Article>)
    expect(a.versionNumber).toBe('1.0')
    expect(a.changelog).toMatchObject([{ version: '1.0', kind: 'first' }])

    const minor = await republish(a.id, {
      summary: 'تصحيح إملائي',
      correction: { kind: 'minor', note: 'تصويب خطأ إملائي' },
    })
    expect(minor.versionNumber).toBe('1.1')
    expect(minor.changelog?.[1]).toMatchObject({
      version: '1.1',
      kind: 'minor',
      note: 'تصويب خطأ إملائي',
      reason: null,
    })
    // The form is cleared for the next correction.
    expect(minor.correction).toMatchObject({ kind: 'minor', note: null, reason: null })

    // A bare republication: a minor correction with the default line.
    const bare = await republish(a.id)
    expect(bare.versionNumber).toBe('1.2')
    expect(bare.changelog?.[2].note).toBe('تصحيح طفيف.')
  })

  it('needs a public reason for a substantial correction, and raises the major number', async () => {
    const a = await publishNew()
    await rejectsOn(
      republish(a.id, { correction: { kind: 'substantial', note: 'إعادة صياغة النتيجة' } }),
      'correction.reason',
    )
    const done = await republish(a.id, {
      summary: 'النص المصحح',
      correction: { kind: 'substantial', reason: 'تبيّن خطأ في نسبة الاكتشاف.' },
    })
    expect(done.versionNumber).toBe('2.0')
    expect(done.changelog?.[1]).toMatchObject({
      kind: 'substantial',
      reason: 'تبيّن خطأ في نسبة الاكتشاف.',
    })
  })

  it('is the editors’ to declare, not reviewers’', async () => {
    const a = await publishNew()
    const draft = await payload.update({
      collection: 'articles',
      id: a.id,
      data: { correction: { kind: 'substantial', reason: 'من المراجع' } },
      draft: true,
      ...as(reviewer),
    })
    expect(draft.correction?.kind ?? 'minor').toBe('minor')
  })

  it('moves the review date to the republication, unless the editor set it', async () => {
    const a = await publishNew({ reviewedAt: '2025-01-10T12:00:00Z' })
    const again = await republish(a.id)
    expect(again.reviewedAt?.slice(0, 10)).toBe(today())
    // Level C: 18 months on.
    const due = new Date(again.reviewDueAt!)
    const expected = new Date()
    expected.setUTCMonth(expected.getUTCMonth() + 18)
    expect(Math.abs(due.getTime() - expected.getTime())).toBeLessThan(2 * 24 * 3600 * 1000)

    const set = await republish(a.id, {
      reviewedAt: '2026-06-01T12:00:00Z',
      reviewDueAt: '2026-12-31T12:00:00Z',
    })
    expect(set.reviewedAt?.slice(0, 10)).toBe('2026-06-01')
    expect(set.reviewDueAt?.slice(0, 10)).toBe('2026-12-31')
  })

  it('announces an older text put back live, and keeps code, first publication and records', async () => {
    const a = await publishNew({ summary: 'نص 1.0' })
    await republish(a.id, { summary: 'نص 1.1' })
    const { docs } = await payload.findVersions({
      collection: 'articles',
      where: {
        and: [
          { parent: { equals: a.id } },
          { 'version.versionNumber': { equals: '1.0' } },
          { 'version._status': { equals: 'published' } },
        ],
      },
      limit: 1,
      depth: 0,
      overrideAccess: true,
    })
    await restoreVersionOperation({
      collection: payload.collections.articles,
      id: docs[0].id,
      depth: 0,
      overrideAccess: false,
      req: await createLocalReq({ user: verified(editor) }, payload),
    })
    const restored = await payload.findByID({
      collection: 'articles',
      id: a.id,
      overrideAccess: true,
    })
    expect(restored).toMatchObject({
      summary: 'نص 1.0',
      code: a.code,
      publishedAt: a.publishedAt,
      versionNumber: '2.0',
    })
    expect(restored.changelog?.map((e) => e.kind)).toEqual(['first', 'minor', 'restore'])
    expect(restored.reviews).toHaveLength(2)
  })

  it('archives and features a published article without making a version', async () => {
    const a = await publishNew()
    const update = (data: Partial<Article>) =>
      payload.update({ collection: 'articles', id: a.id, data, ...as(editor) })

    const featured = await update({ featured: true, featuredOrder: 1 })
    expect(featured).toMatchObject({ versionNumber: '1.0', reviewDueAt: a.reviewDueAt })
    expect(featured.changelog).toHaveLength(1)
    const archived = await update({ archived: true })
    expect(archived).toMatchObject({ archived: true, versionNumber: '1.0' })
    expect(archived.changelog).toHaveLength(1)
  })

  it('republishes when a named reviewer was deactivated or another editor can’t read them', async () => {
    const colleague = await payload.create({
      collection: 'users',
      data: {
        email: `${tag}-colleague@example.test`,
        password: PASSWORD,
        role: 'editor',
        scopeNodes: [field.id],
      },
      overrideAccess: true,
    })
    const named = await payload.create({
      collection: 'users',
      data: {
        email: `${tag}-named@example.test`,
        password: PASSWORD,
        role: 'reviewer',
        supervisor: editor.id,
      },
      overrideAccess: true,
    })
    const a = await publishNew({
      reviews: [{ ...ready.reviews[0], reviewer: named.id }, ...ready.reviews.slice(1)],
    })
    await payload.update({
      collection: 'users',
      id: named.id,
      data: { active: false },
      overrideAccess: true,
    })
    const again = await republish(a.id, { summary: 'تصحيح' }, colleague)
    expect(again.versionNumber).toBe('1.1')
  })

  describe('fixed versions', () => {
    it('serves each published version, with the notices published since', async () => {
      const a = await publishNew({
        summary: 'نص الإصدار الأول',
        disclosures: {
          ...ready.disclosures,
          aiUse: 'assisted',
          aiTools: 'أداة',
          aiPurpose: 'صياغة',
        },
      })
      await republish(a.id, {
        summary: 'نص الإصدار الثاني',
        correction: { kind: 'substantial', reason: 'تصحيح نتيجة.' },
      })

      const first = await loadArticleVersion(payload, a.code!, '1.0')
      expect(first).toMatchObject({ version: '1.0', current: '2.0' })
      expect(first!.article.summary).toBe('نص الإصدار الأول')
      expect(first!.laterNotices).toMatchObject([{ version: '2.0', reason: 'تصحيح نتيجة.' }])
      // Nothing only staff may read.
      expect(first!.article.reviews).toBeUndefined()
      expect(first!.article.reviewException).toBeUndefined()
      expect(first!.article.scientificEditor).toBeUndefined()
      expect(first!.article.checklist).toBeUndefined()
      expect(first!.article.disclosures?.aiTools).toBeUndefined()
      expect(first!.article.disclosures?.aiUse).toBe('assisted')

      const second = await loadArticleVersion(payload, a.code!.toLowerCase(), '2.0')
      expect(second).toMatchObject({ version: '2.0', current: '2.0', laterNotices: [] })
      expect(second!.article.summary).toBe('نص الإصدار الثاني')
    })

    it('finds nothing for unknown versions, bad input, or an article readers can’t see', async () => {
      const a = await publishNew()
      expect(await loadArticleVersion(payload, a.code!, '3.0')).toBeNull()
      for (const [code, v] of [
        [a.code!, '1'],
        [a.code!, '1.0.0'],
        ['MAA-1', '1.0'],
        ['%E0%A4%A', '1.0'],
      ]) {
        expect(await loadArticleVersion(payload, code, v)).toBeNull()
      }
      // A draft over it is not a version.
      await payload.update({
        collection: 'articles',
        id: a.id,
        data: { summary: 'مسودة' },
        draft: true,
        ...as(editor),
      })
      expect((await loadArticleVersion(payload, a.code!, '1.0'))!.article.summary).toBe(
        'النص الأول',
      )

      await payload.update({
        collection: 'articles',
        id: a.id,
        data: { archived: true },
        ...as(editor),
      })
      expect(await loadArticleVersion(payload, a.code!, '1.0')).toBeNull()
    })
  })
})

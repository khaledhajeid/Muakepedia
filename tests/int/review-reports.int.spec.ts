import {
  createLocalReq,
  getPayload,
  type Payload,
  type RequiredDataFromCollectionSlug,
} from 'payload'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'

import { relationId } from '@/access/roles'
import { purgeReports } from '@/editorial/purgeReports'
import { STANDARDS_SLUG } from '@/editorial/standards'
import config from '@/payload.config'
import type { Article, ClassificationNode, ReviewReport, User } from '@/payload-types'

import { publishable, type Publishable } from '../helpers/checklist'
import { cleanupTree, codeMaker } from '../helpers/tree'

/*
 * Confidential review reports (P2-23; Doc 2 §6.3, Appendices B–C): submitted by the reviewer
 * (or entered for an external one), with a conflict-of-interest declaration; read by the
 * editors in scope and the Super Admin, never by the article's authors; purged after the
 * retention period.
 */

const PASSWORD = 'int-Local-Only-Pass-1!'
const tag = `reports-${Date.now()}`
const { next: nextCode, issued } = codeMaker()

let payload: Payload
let ready: Publishable
let superAdmin: User
let editor: User
let outsider: User
let reviewer: User
let peer: User
let outsiderInScope: User
let field: ClassificationNode
let elsewhere: ClassificationNode
let article: Article
let authored: Article
let farAway: Article

const verified = (user: User) => ({ ...user, _strategy: 'totp' }) as User
const as = (user: User) => ({ user: verified(user), overrideAccess: false as const })

const rejectsOn = (promise: Promise<unknown>, path: string) =>
  expect(promise).rejects.toMatchObject({ data: { errors: [expect.objectContaining({ path })] } })

const PDF = Buffer.from('%PDF-1.4\n1 0 obj<<>>endobj\nxref\n0 1\ntrailer<<>>\n%%EOF\n')

const rating = { rating: 'good', reason: 'سليمة في مجملها.' } as const
const report = (articleId: number, data: Partial<ReviewReport> = {}) =>
  ({
    article: articleId,
    capacity: 'أستاذ مشارك',
    coi: { financial: 'no', relations: 'no', other: 'no', attested: true },
    ratings: { accuracy: rating, sourcing: rating, coverage: rating, terminology: rating },
    notes: 'ملاحظات تفصيلية على المقالة.',
    recommendation: 'minor',
    recommendationReason: 'تحتاج إلى توضيح بعض المصطلحات.',
    ...data,
  }) as RequiredDataFromCollectionSlug<'review-reports'>

const submit = (user: User, articleId: number, data: Partial<ReviewReport> = {}) =>
  payload.create({ collection: 'review-reports', data: report(articleId, data), ...as(user) })

const visibleTo = async (user: User | null) =>
  (
    await payload.find({
      collection: 'review-reports',
      where: { article: { in: [article.id, authored.id, farAway.id] } },
      pagination: false,
      depth: 0,
      ...(user ? as(user) : { overrideAccess: false }),
    })
  ).docs.map((r) => r.id)

describe('Review reports', () => {
  beforeAll(async () => {
    payload = await getPayload({ config: await config })
    ready = await publishable(payload)
    const node = (name: string) =>
      payload.create({
        collection: 'classification-nodes',
        data: {
          code: nextCode(),
          nameAr: `${name} ${tag}`,
          nameEn: `${name} ${tag}`,
          level: 'L1',
          status: 'approved',
        } as RequiredDataFromCollectionSlug<'classification-nodes'>,
        overrideAccess: true,
      })
    field = await node('مجال')
    elsewhere = await node('مجال آخر')
    const user = (name: string, data: Partial<User>) =>
      payload.create({
        collection: 'users',
        data: {
          email: `${tag}-${name}@example.test`,
          password: PASSWORD,
          name: `${name} ${tag}`,
          ...data,
        } as User,
        overrideAccess: true,
      })
    superAdmin = await user('admin', { role: 'superAdmin' })
    editor = await user('editor', { role: 'editor', scopeNodes: [field.id] })
    outsider = await user('outsider', { role: 'editor', scopeNodes: [elsewhere.id] })
    reviewer = await user('reviewer', { role: 'reviewer', supervisor: editor.id })
    peer = await user('peer', { role: 'reviewer', supervisor: editor.id })
    outsiderInScope = await user('second-editor', { role: 'editor', scopeNodes: [field.id] })
    const author = (name: string, linked: User) =>
      payload.create({
        collection: 'authors',
        data: { nameAr: `${name} ${tag}`, user: linked.id },
        overrideAccess: true,
      })
    const editorAuthor = await author('المحرر المؤلف', editor)
    const peerAuthor = await author('المراجِع المؤلف', peer)
    const create = (title: string, data: Partial<Article> = {}) =>
      payload.create({
        collection: 'articles',
        data: { titleAr: `${title} ${tag}`, primaryNode: field.id, ...ready, ...data } as Article,
        draft: true,
        overrideAccess: true,
      })
    article = await create('مقالة')
    authored = await create('مقالة المحرر', { authors: [editorAuthor.id, peerAuthor.id] })
    farAway = await create('مقالة بعيدة', { primaryNode: elsewhere.id })
  })

  afterAll(async () => {
    await payload.delete({
      collection: 'review-reports',
      where: { article: { in: [article.id, authored.id, farAway.id] } },
      overrideAccess: true,
    })
    await payload.delete({
      collection: 'articles',
      where: { titleAr: { like: tag } },
      overrideAccess: true,
    })
    await payload.delete({
      collection: 'authors',
      where: { nameAr: { like: tag } },
      overrideAccess: true,
    })
    await cleanupTree(payload, { tag, codes: issued })
    await payload.delete({
      collection: 'users',
      where: { email: { like: tag } },
      overrideAccess: true,
    })
  })

  describe('submitting', () => {
    it('records who submitted it, when, and for which article, whatever the form says', async () => {
      const r = await submit(reviewer, article.id, {
        reviewer: superAdmin.id,
        submittedBy: superAdmin.id,
        submittedAt: '2000-01-01T00:00:00.000Z',
        conflict: true,
      })
      expect(relationId(r.reviewer ?? null)).toBe(reviewer.id)
      expect(relationId(r.submittedBy ?? null)).toBe(reviewer.id)
      expect(Date.now() - Date.parse(r.submittedAt!)).toBeLessThan(60_000)
      expect(r.source).toBe('self')
      expect(r.conflict).toBe(false)
      expect(r.version ?? null).toBeNull()
      expect(r.title).toContain(article.code ?? article.titleAr)
      expect(r.title).not.toContain(reviewer.name!)
    })

    it('refuses an article outside the reviewer’s scope or one they wrote', async () => {
      await rejectsOn(submit(reviewer, farAway.id), 'article')
      await rejectsOn(submit(peer, authored.id), 'article')
      await rejectsOn(submit(editor, authored.id), 'article')
    })

    it('lets only an editor enter an external reviewer’s report, by name', async () => {
      await rejectsOn(
        submit(reviewer, article.id, { source: 'external', reviewerName: 'محكّم' }),
        'source',
      )
      await rejectsOn(submit(editor, article.id, { source: 'external' }), 'reviewerName')
      const r = await submit(editor, article.id, {
        source: 'external',
        reviewerName: '  د. محكّم خارجي  ',
      })
      expect(r.reviewerName).toBe('د. محكّم خارجي')
      expect(r.reviewer ?? null).toBeNull()
      expect(relationId(r.submittedBy ?? null)).toBe(editor.id)
    })

    it('needs an attested declaration, details for each «yes», and notes or a file', async () => {
      const coi = { financial: 'no', relations: 'no', other: 'no', attested: true } as const
      await rejectsOn(
        submit(reviewer, article.id, { coi: { ...coi, attested: false } }),
        'coi.attested',
      )
      await rejectsOn(
        submit(reviewer, article.id, { coi: { ...coi, relations: 'yes' } }),
        'coi.relationsDetails',
      )
      await rejectsOn(submit(reviewer, article.id, { notes: '   ' }), 'notes')
      const declared = await submit(reviewer, article.id, {
        coi: { ...coi, relations: 'yes', relationsDetails: 'زميل سابق للمؤلف.' },
      })
      expect(declared.conflict).toBe(true)
    })

    it('accepts the report as a file instead of notes, PDF or Word only', async () => {
      const file = (name: string, mimetype: string) => ({
        data: PDF,
        mimetype,
        name,
        size: PDF.length,
      })
      const r = await payload.create({
        collection: 'review-reports',
        data: report(article.id, { notes: null }),
        file: file(`${tag}.pdf`, 'application/pdf'),
        ...as(reviewer),
      })
      expect(r.filename).toBeTruthy()
      // A page named as one, and a real PDF under a page's name (P5-05).
      for (const type of ['text/html', 'application/pdf']) {
        await rejectsOn(
          payload.create({
            collection: 'review-reports',
            data: report(article.id, { notes: null }),
            file: file(`${tag}.html`, type),
            ...as(reviewer),
          }),
          'file',
        )
      }
    })
  })

  describe('confidentiality', () => {
    let mine: ReviewReport
    let peers: ReviewReport
    let onAuthored: ReviewReport
    let far: ReviewReport

    beforeAll(async () => {
      mine = await submit(reviewer, article.id)
      peers = await submit(peer, article.id)
      onAuthored = await submit(reviewer, authored.id)
      far = await submit(outsider, farAway.id)
    })

    it('shows editors the reports in their scope, never those on their own articles', async () => {
      const seen = await visibleTo(editor)
      expect(seen).toEqual(expect.arrayContaining([mine.id, peers.id]))
      expect(seen).not.toContain(onAuthored.id)
      expect(seen).not.toContain(far.id)
      const outside = await visibleTo(outsider)
      expect(outside).toContain(far.id)
      expect(outside).not.toContain(mine.id)
    })

    it('shows a reviewer their own reports only, and nobody signed out', async () => {
      const seen = await visibleTo(reviewer)
      expect(seen).toEqual(expect.arrayContaining([mine.id, onAuthored.id]))
      expect(seen).not.toContain(peers.id)
      await expect(visibleTo(null)).rejects.toThrow()
      await expect(
        payload.findByID({ collection: 'review-reports', id: peers.id, ...as(reviewer) }),
      ).rejects.toThrow()
    })

    it('hides from the Super Admin the reports on an article they wrote', async () => {
      const adminAuthor = await payload.create({
        collection: 'authors',
        data: { nameAr: `المشرف المؤلف ${tag}`, user: superAdmin.id },
        overrideAccess: true,
      })
      await payload.update({
        collection: 'articles',
        id: farAway.id,
        data: { authors: [adminAuthor.id] },
        draft: true,
        overrideAccess: true,
      })
      const seen = await visibleTo(superAdmin)
      expect(seen).toEqual(expect.arrayContaining([mine.id, peers.id, onAuthored.id]))
      expect(seen).not.toContain(far.id)
      await expect(
        payload.delete({ collection: 'review-reports', id: far.id, ...as(superAdmin) }),
      ).rejects.toThrow()
    })

    it('lets only the submitter amend a report, and never its article or author', async () => {
      await expect(
        payload.update({
          collection: 'review-reports',
          id: mine.id,
          data: { recommendation: 'accept' },
          ...as(editor),
        }),
      ).rejects.toThrow()
      const amended = await payload.update({
        collection: 'review-reports',
        id: mine.id,
        data: {
          recommendation: 'accept',
          article: farAway.id,
          source: 'external',
          reviewerName: 'غيري',
        },
        ...as(reviewer),
      })
      expect(amended.recommendation).toBe('accept')
      expect(relationId(amended.article)).toBe(article.id)
      expect(amended.source).toBe('self')
      expect(relationId(amended.reviewer ?? null)).toBe(reviewer.id)
    })

    it('lets only the Super Admin delete one', async () => {
      const r = await submit(reviewer, article.id)
      for (const user of [reviewer, editor]) {
        await expect(
          payload.delete({ collection: 'review-reports', id: r.id, ...as(user) }),
        ).rejects.toThrow()
      }
      await payload.delete({ collection: 'review-reports', id: r.id, ...as(superAdmin) })
    })
  })

  describe('review records', () => {
    it('hide the reviewers from the article’s own authors, and survive their saves', async () => {
      await payload.update({
        collection: 'articles',
        id: authored.id,
        data: {
          reviews: [{ kind: 'internal', reviewer: reviewer.id, completedAt: '2026-12-01' }],
        },
        draft: true,
        overrideAccess: true,
      })
      const read = (user: User) =>
        payload.findByID({
          collection: 'articles',
          id: authored.id,
          draft: true,
          depth: 0,
          ...as(user),
        })
      expect((await read(editor)).reviews ?? []).toEqual([])
      expect((await read(superAdmin)).reviews).toHaveLength(1)
      await payload.update({
        collection: 'articles',
        id: authored.id,
        data: { reviews: [] },
        draft: true,
        ...as(editor),
      })
      expect((await read(superAdmin)).reviews).toHaveLength(1)
    })

    it('stay hidden from an author with a narrowed select or in the version history', async () => {
      const reviews = [
        { kind: 'internal' as const, reviewer: reviewer.id, completedAt: '2026-12-02' },
      ]
      await payload.update({
        collection: 'articles',
        id: authored.id,
        data: { reviews },
        draft: true,
        overrideAccess: true,
      })
      const narrowed = await payload.findByID({
        collection: 'articles',
        id: authored.id,
        draft: true,
        depth: 0,
        select: { reviews: true },
        ...as(editor),
      })
      expect(narrowed.reviews ?? []).toEqual([])
      const history = (user: User) =>
        payload.findVersions({
          collection: 'articles',
          where: { parent: { equals: authored.id } },
          depth: 0,
          ...as(user),
        })
      const mine = await history(editor)
      expect(mine.docs.length).toBeGreaterThan(0)
      for (const v of mine.docs) expect(v.version.reviews ?? []).toEqual([])
      // An editor who isn't an author still sees them there.
      const theirs = await history(outsiderInScope)
      expect(theirs.docs.some((v) => (v.version.reviews ?? []).length > 0)).toBe(true)
    })

    it('stay hidden from a co-author added only in the latest draft', async () => {
      const coAuthor = await payload.create({
        collection: 'authors',
        data: { nameAr: `مؤلف مضاف ${tag}`, user: outsiderInScope.id },
        overrideAccess: true,
      })
      const live = await payload.create({
        collection: 'articles',
        data: {
          titleAr: `مقالة منشورة ${tag}`,
          primaryNode: field.id,
          ...ready,
          _status: 'published',
        } as Article,
        overrideAccess: true,
      })
      await payload.update({
        collection: 'articles',
        id: live.id,
        data: { authors: [coAuthor.id] },
        draft: true,
        overrideAccess: true,
      })
      const published = await payload.findByID({
        collection: 'articles',
        id: live.id,
        depth: 0,
        ...as(outsiderInScope),
      })
      expect(published.reviews ?? []).toEqual([])
    })

    it('link a record to a report on the same article only', async () => {
      const own = await submit(reviewer, article.id)
      const other = await submit(outsider, farAway.id)
      const record = (reportId: number) => ({
        kind: 'internal' as const,
        reviewer: reviewer.id,
        completedAt: '2026-12-01',
        report: reportId,
      })
      await rejectsOn(
        payload.update({
          collection: 'articles',
          id: article.id,
          data: { reviews: [record(other.id)] },
          draft: true,
          ...as(editor),
        }),
        'reviews.0.report',
      )
      const saved = await payload.update({
        collection: 'articles',
        id: article.id,
        data: { reviews: [record(own.id)] },
        draft: true,
        depth: 0,
        ...as(editor),
      })
      expect(relationId(saved.reviews?.[0]?.report ?? null)).toBe(own.id)
    })
  })

  describe('retention', () => {
    it('deletes the reports older than the period set, and keeps all when none is', async () => {
      const old = await submit(reviewer, article.id)
      const recent = await submit(reviewer, article.id)
      await payload.db.updateOne({
        collection: 'review-reports',
        id: old.id,
        data: { submittedAt: '2020-01-01T00:00:00.000Z' },
      })
      const before = (await payload.findGlobal({ slug: STANDARDS_SLUG, depth: 0 })) as {
        reportRetentionYears?: number | null
      }
      const setYears = (reportRetentionYears: number | null) =>
        payload.updateGlobal({
          slug: STANDARDS_SLUG,
          data: { reportRetentionYears },
          overrideAccess: true,
        })
      const req = await createLocalReq({}, payload)
      const exists = async (id: number) =>
        (await payload.count({ collection: 'review-reports', where: { id: { equals: id } } }))
          .totalDocs === 1
      try {
        await setYears(null)
        await purgeReports(req)
        expect(await exists(old.id)).toBe(true)
        await setYears(3)
        expect(await purgeReports(req)).toBeGreaterThanOrEqual(1)
        expect(await exists(old.id)).toBe(false)
        expect(await exists(recent.id)).toBe(true)
      } finally {
        await setYears(before.reportRetentionYears ?? null)
      }
    })
  })
})

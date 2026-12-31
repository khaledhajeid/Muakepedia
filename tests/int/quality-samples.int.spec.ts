import {
  createLocalReq,
  getPayload,
  type Payload,
  type PayloadRequest,
  type RequiredDataFromCollectionSlug,
} from 'payload'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'

import { drawSample, openQuarterlySample, QUALITY_SAMPLES_SLUG } from '@/editorial/drawSample'
import { quarterOf } from '@/editorial/sample'
import config from '@/payload.config'
import type { ClassificationNode, QualitySample, User } from '@/payload-types'

import { publishable } from '../helpers/checklist'
import { cleanupTree, codeMaker } from '../helpers/tree'

/*
 * The quarterly sample (P5-07a; Doc 2 §13.2): drawn by the server, filled in by editors, closed
 * by the Super Admin. Other suites share the database, so the sample may hold their articles.
 */

const PASSWORD = 'int-Local-Only-Pass-1!'
const tag = `sample-${Date.now()}`
const { next: nextCode, issued } = codeMaker()

let payload: Payload
let req: PayloadRequest
let users: Record<'superAdmin' | 'editor' | 'writer' | 'reviewer', User>
let articleId: number
let authorId: number
let report: QualitySample

const verified = (user: User) => ({ ...user, _strategy: 'totp' }) as User
const as = (user: User) => ({ user: verified(user), overrideAccess: false as const })
const rejectsOn = (promise: Promise<unknown>, path: string) =>
  expect(promise).rejects.toMatchObject({ data: { errors: [expect.objectContaining({ path })] } })

/** This quarter's report and the later one these tests open. */
const clear = () =>
  payload.db.deleteMany({
    collection: QUALITY_SAMPLES_SLUG,
    where: { period: { in: [quarterOf(new Date()), '2031-Q2'] } },
  })

const save = (user: User, data: Partial<QualitySample>) =>
  payload.update({ collection: QUALITY_SAMPLES_SLUG, id: report.id, data, depth: 0, ...as(user) })

const good = { metadata: 'ok', sources: 'ok', links: 'ok', terminology: 'notApplicable' } as const

describe('Quarterly quality sample', () => {
  beforeAll(async () => {
    payload = await getPayload({ config: await config })
    req = await createLocalReq({}, payload)
    await clear()
    const ready = await publishable(payload)
    const node = (await payload.create({
      collection: 'classification-nodes',
      data: {
        code: nextCode(),
        nameAr: `مجال ${tag}`,
        nameEn: `Domain ${tag}`,
        level: 'L1',
        status: 'approved',
      } as RequiredDataFromCollectionSlug<'classification-nodes'>,
      overrideAccess: true,
    })) as ClassificationNode
    const user = (name: string, data: Partial<User>) =>
      payload.create({
        collection: 'users',
        data: {
          email: `${tag}-${name}@example.test`,
          password: PASSWORD,
          role: 'editor',
          scopeNodes: [node.id],
          ...data,
        },
        overrideAccess: true,
      })
    // First: in an empty database the first account is made Super Admin.
    const superAdmin = await user('admin', { role: 'superAdmin', scopeNodes: [] })
    const editor = await user('editor', {})
    users = {
      superAdmin,
      editor,
      writer: await user('writer', {}),
      reviewer: await user('reviewer', {
        role: 'reviewer',
        scopeNodes: [],
        supervisor: editor.id,
      }),
    }
    const author = await payload.create({
      collection: 'authors',
      data: {
        nameAr: `مؤلف ${tag}`,
        user: users.writer.id,
      } as RequiredDataFromCollectionSlug<'authors'>,
      overrideAccess: true,
    })
    authorId = author.id
    const article = await payload.create({
      collection: 'articles',
      data: {
        titleAr: `مقالة ${tag}`,
        primaryNode: node.id,
        ...ready,
        authors: [author.id],
        _status: 'published',
      } as RequiredDataFromCollectionSlug<'articles'>,
      overrideAccess: true,
    })
    articleId = article.id
  })

  afterAll(async () => {
    await clear()
    await payload.delete({
      collection: 'articles',
      where: { titleAr: { like: tag } },
      overrideAccess: true,
    })
    await payload.delete({ collection: 'authors', id: authorId, overrideAccess: true })
    await cleanupTree(payload, { tag, codes: issued })
  })

  it('is opened once a quarter, by the schedule or the Super Admin', async () => {
    const make = (user: User, data: object = {}) =>
      payload.create({
        collection: QUALITY_SAMPLES_SLUG,
        data: data as never,
        depth: 0,
        ...as(user),
      })
    await expect(make(users.editor)).rejects.toThrow()
    // Nothing of the draw is taken from whoever asks for it.
    report = await make(users.superAdmin, {
      period: '1999-Q1',
      status: 'closed',
      articles: [{ article: articleId, title: 'منتقاة' }],
    })
    expect(report).toMatchObject({ period: quarterOf(new Date()), status: 'open' })
    expect(report.articles!.map((r) => r.title)).not.toContain('منتقاة')
    expect(report.articles!.length).toBeGreaterThan(0)
    expect(report.articles!.length).toBeLessThanOrEqual(10)
    await rejectsOn(make(users.superAdmin), 'period')
    expect(await openQuarterlySample(req)).toBeNull()

    const later = await openQuarterlySample(req, new Date('2031-04-01T05:00:00Z'))
    expect(later).toMatchObject({ period: '2031-Q2', status: 'open' })
  })

  it('notes what the server can see of each article', async () => {
    const sample = await drawSample(req)
    expect(sample!.articlesTotal).toBeGreaterThan(0)
    for (const row of sample!.articles) {
      expect(row.code).toMatch(/^MAA-/)
      expect(row.version).toBeTruthy()
      expect(Array.isArray(row.findings)).toBe(true)
    }
  })

  it('takes answers only: rows are neither added, dropped nor swapped', async () => {
    // Put this suite's article in the report whatever the draw was.
    await payload.db.updateOne({
      collection: QUALITY_SAMPLES_SLUG,
      id: report.id,
      data: {
        articles: [
          {
            id: 'row-own',
            article: articleId,
            code: 'MAA-000001',
            title: tag,
            findings: ['links'],
          },
          { id: 'row-two', article: null, code: 'MAA-000002', title: 'ثانية', findings: [] },
        ],
        terms: [],
      },
    })
    await expect(save(users.reviewer, { articles: [] })).rejects.toThrow()
    const saved = await save(users.editor, {
      articles: [
        { id: 'row-own', ...good, title: 'اسم آخر', findings: [] },
        { id: 'row-new', ...good, title: 'مضافة' },
      ] as never,
      status: 'closed',
      period: '1999-Q1',
    })
    expect(saved.status).toBe('open')
    expect(saved.period).toBe(report.period)
    expect(saved.articles).toHaveLength(2)
    expect(saved.articles![0]).toMatchObject({
      id: 'row-own',
      article: articleId,
      title: tag,
      findings: ['links'],
      ...good,
      checkedBy: users.editor.id,
    })
    expect(saved.articles![1]).toMatchObject({ id: 'row-two', title: 'ثانية' })
    expect(saved.articles![1].checkedBy ?? null).toBeNull()
  })

  it('keeps an author from checking their own article', async () => {
    await rejectsOn(
      save(users.writer, { articles: [{ id: 'row-own', ...good, note: 'ممتازة' }] as never }),
      'articles.0.metadata',
    )
    const other = await save(users.writer, {
      articles: [{ id: 'row-two', ...good, links: 'issue' }] as never,
    })
    expect(other.articles![1]).toMatchObject({ links: 'issue', checkedBy: users.writer.id })
    expect(other.articles![0]).toMatchObject({ checkedBy: users.editor.id })
  })

  it('is closed by the Super Admin, complete and with a conclusion, for good', async () => {
    const conclusion = 'روابط معطلة متكررة: تُراجع عند النشر.'
    // An error with no word on what it is.
    await rejectsOn(save(users.superAdmin, { status: 'closed', conclusion }), 'status')
    await save(users.editor, {
      articles: [{ id: 'row-two', ...good, links: 'issue', note: 'رابط المرجع الثاني' }] as never,
    })
    // An editor's word on the conclusion is dropped: it is the Super Admin's.
    expect((await save(users.editor, { conclusion })).conclusion).toBeNull()
    await rejectsOn(save(users.superAdmin, { status: 'closed' }), 'conclusion')
    const closed = await save(users.superAdmin, { status: 'closed', conclusion })
    expect(closed).toMatchObject({ status: 'closed', closedBy: users.superAdmin.id })
    expect(closed.closedAt).toBeTruthy()
    for (const user of [users.editor, users.superAdmin]) {
      await expect(save(user, { conclusion: 'غيرها' })).rejects.toThrow()
      await expect(
        payload.delete({ collection: QUALITY_SAMPLES_SLUG, id: report.id, ...as(user) }),
      ).rejects.toThrow()
    }
  })
})

import { getPayload, type Payload, type RequiredDataFromCollectionSlug } from 'payload'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'

import { relationId } from '@/access/roles'
import { WITHDRAWALS_SLUG } from '@/collections/Withdrawals'
import { loadArticlePage } from '@/lib/articlePage'
import { loadArticleVersion } from '@/lib/articleVersion'
import { resolveArticleSlug } from '@/lib/redirects'
import { loadWithdrawalNotice, loadWithdrawalNoticeById } from '@/lib/withdrawal'
import config from '@/payload.config'
import type { Article, ClassificationNode, User } from '@/payload-types'

import { publishable, type Publishable } from '../helpers/checklist'
import { cleanupTree, codeMaker } from '../helpers/tree'

/*
 * Withdrawal (P2-20; Doc 2 §9.3, COPE): recorded by the Super Admin with the scientific
 * editor; the article leaves the site but keeps its addresses, which show the notice; its
 * text is kept, whole, for staff; nothing about it changes afterwards.
 */

const PASSWORD = 'int-Local-Only-Pass-1!'
const tag = `withdrawal-${Date.now()}`
const { next: nextCode, issued } = codeMaker()

let payload: Payload
let ready: Publishable
let superAdmin: User
let editor: User
let reviewer: User
let field: ClassificationNode

const verified = (user: User) => ({ ...user, _strategy: 'totp' }) as User
const as = (user: User) => ({ user: verified(user), overrideAccess: false as const })
const anonymous = { overrideAccess: false as const }

const rejectsOn = (promise: Promise<unknown>, path: string) =>
  expect(promise).rejects.toMatchObject({ data: { errors: [expect.objectContaining({ path })] } })

let seq = 0
const live = (data: Partial<Article> = {}) =>
  payload.create({
    collection: 'articles',
    data: {
      titleAr: `مقالة ${tag} ${++seq}`,
      primaryNode: field.id,
      ...ready,
      summary: 'النص الأصلي',
      _status: 'published',
      ...data,
    } as Article,
    ...as(editor),
  })

const withdraw = (article: Article, user = superAdmin, data: Record<string, unknown> = {}) =>
  payload.create({
    collection: WITHDRAWALS_SLUG,
    data: {
      article: article.id,
      reason: 'ثبت اختلاق بيانات في المصدر الرئيس.',
      scientificEditor: editor.id,
      internalNote: 'محضر الاجتماع ١٢',
      ...data,
    } as RequiredDataFromCollectionSlug<typeof WITHDRAWALS_SLUG>,
    ...as(user),
  })

describe('Withdrawal', () => {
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
    const user = (name: string, data: Partial<User>) =>
      payload.create({
        collection: 'users',
        data: { email: `${tag}-${name}@example.test`, password: PASSWORD, ...data } as User,
        overrideAccess: true,
      })
    superAdmin = await user('admin', { role: 'superAdmin' })
    editor = await user('editor', { role: 'editor', scopeNodes: [field.id] })
    reviewer = await user('reviewer', { role: 'reviewer', supervisor: editor.id })
  })

  afterAll(async () => {
    // Withdrawal records and withdrawn articles are never removed through the API: this
    // test's own go straight from the database.
    const { docs } = await payload.find({
      collection: 'articles',
      where: { titleAr: { like: tag } },
      pagination: false,
      depth: 0,
      overrideAccess: true,
      select: { code: true },
    })
    await payload.db.deleteMany({
      collection: WITHDRAWALS_SLUG,
      where: { article: { in: docs.map((d) => d.id) } },
    })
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

  it('is the Super Admin’s to record, naming an active editor, for a live article once', async () => {
    const a = await live()
    await expect(withdraw(a, editor)).rejects.toThrow()
    await rejectsOn(withdraw(a, superAdmin, { scientificEditor: reviewer.id }), 'scientificEditor')

    const draftOnly = await payload.create({
      collection: 'articles',
      data: { titleAr: `مسودة ${tag}`, primaryNode: field.id } as Article,
      draft: true,
      ...as(editor),
    })
    await rejectsOn(withdraw(draftOnly), 'article')

    const record = await withdraw(a)
    expect(relationId(record.decidedBy ?? null)).toBe(superAdmin.id)
    expect(record.withdrawnAt).toBeTruthy()
    await expect(withdraw(a)).rejects.toThrow()
  })

  it('takes the article off the site, keeps it for staff, and its addresses show the notice', async () => {
    const a = await live()
    await withdraw(a)

    await expect(
      payload.findByID({ collection: 'articles', id: a.id, ...anonymous }),
    ).rejects.toThrow()
    const { totalDocs } = await payload.count({
      collection: 'articles',
      where: { id: { equals: a.id } },
      ...anonymous,
    })
    expect(totalDocs).toBe(0)

    const kept = await payload.findByID({ collection: 'articles', id: a.id, ...as(editor) })
    expect(kept).toMatchObject({ stage: 'withdrawn', summary: 'النص الأصلي' })

    expect(await loadArticleVersion(payload, a.code!, '1.0')).toBeNull()
    expect(await loadWithdrawalNotice(payload, a.code!)).toMatchObject({
      titleAr: a.titleAr,
      code: a.code,
      reason: 'ثبت اختلاق بيانات في المصدر الرئيس.',
    })
    // Its page address (P3-05) still resolves, to the notice instead of the text.
    expect(await resolveArticleSlug(payload, kept.slug!)).toEqual({ kind: 'article', id: a.id })
    expect(await loadArticlePage(payload, a.id)).toBeNull()
    expect(await loadWithdrawalNoticeById(payload, a.id)).toEqual(
      await loadWithdrawalNotice(payload, a.code!),
    )
    // Any other article has no notice.
    const other = await live()
    expect(await loadWithdrawalNotice(payload, other.code!)).toBeNull()
    expect(await loadWithdrawalNoticeById(payload, other.id)).toBeNull()
  })

  it('shows readers the reason and date only', async () => {
    const a = await live()
    await withdraw(a)
    const { docs } = await payload.find({
      collection: WITHDRAWALS_SLUG,
      where: { article: { equals: a.id } },
      ...anonymous,
    })
    expect(docs[0].reason).toBeTruthy()
    expect(docs[0].withdrawnAt).toBeTruthy()
    expect(docs[0].scientificEditor).toBeUndefined()
    expect(docs[0].internalNote).toBeUndefined()
    expect(docs[0].decidedBy).toBeUndefined()
  })

  it('freezes the article: no publication, archive, live write or deletion; drafts stay internal', async () => {
    const a = await live()
    await withdraw(a)
    const update = (data: Partial<Article>, draft = false) =>
      payload.update({ collection: 'articles', id: a.id, data, draft, ...as(editor) })

    const draft = await update({ summary: 'تعديل داخلي' }, true)
    expect(draft.stage).toBe('withdrawn')
    await rejectsOn(update({ _status: 'published' }), '_status')
    await rejectsOn(update({ archived: true }), '_status')
    // Changing the slug too (its lookup reads articles mid-save) changes nothing.
    await rejectsOn(update({ archived: true, slug: `آخر-${tag}` }), '_status')
    await rejectsOn(update({ _status: 'draft', slug: `آخر-${tag}` }), '_status')
    await expect(
      payload.delete({ collection: 'articles', id: a.id, ...as(superAdmin) }),
    ).rejects.toThrow()
    expect(
      (await payload.findByID({ collection: 'articles', id: a.id, overrideAccess: true })).stage,
    ).toBe('withdrawn')
  })

  it('never changes or removes the record, Super Admin included', async () => {
    const a = await live()
    const record = await withdraw(a)
    await expect(
      payload.update({
        collection: WITHDRAWALS_SLUG,
        id: record.id,
        data: { reason: 'سبب آخر' },
        ...as(superAdmin),
      }),
    ).rejects.toThrow()
    await expect(
      payload.delete({ collection: WITHDRAWALS_SLUG, id: record.id, ...as(superAdmin) }),
    ).rejects.toThrow()
  })
})

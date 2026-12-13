import { getPayload, type Payload, type RequiredDataFromCollectionSlug } from 'payload'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'

import { relationId } from '@/access/roles'
import { DECISIONS_SLUG } from '@/collections/EditorialDecisions'
import { WITHDRAWALS_SLUG } from '@/collections/Withdrawals'
import config from '@/payload.config'
import type { Article, ClassificationNode, EditorialDecision, User } from '@/payload-types'

import { publishable, type Publishable } from '../helpers/checklist'
import { cleanupTree, codeMaker } from '../helpers/tree'

/*
 * The editorial decision log (P2-25; Doc 2 §15.5, §14.2): append-only; policy exceptions by
 * the Super Admin, complaint outcomes and follow-ups by editors; review exceptions and
 * withdrawals entered by the server as they are decided; read by editors and the Super
 * Admin only.
 */

const PASSWORD = 'int-Local-Only-Pass-1!'
const tag = `decisions-${Date.now()}`
const { next: nextCode, issued } = codeMaker()

let payload: Payload
let ready: Publishable
let superAdmin: User
let editor: User
let otherEditor: User
let reviewer: User
let field: ClassificationNode

const verified = (user: User) => ({ ...user, _strategy: 'totp' }) as User
const as = (user: User) => ({ user: verified(user), overrideAccess: false as const })

const rejectsOn = (promise: Promise<unknown>, path: string) =>
  expect(promise).rejects.toMatchObject({ data: { errors: [expect.objectContaining({ path })] } })

type Entry = RequiredDataFromCollectionSlug<typeof DECISIONS_SLUG>

const record = (user: User, data: Partial<Entry>) =>
  payload.create({
    collection: DECISIONS_SLUG,
    data: {
      kind: 'complaint',
      summary: `قرار ${tag}`,
      decision: 'القرار',
      rationale: 'التسبيب',
      decidedBy: user.id,
      complaint: { complainant: 'reader', outcome: 'rejected' },
      ...data,
    } as Entry,
    ...as(user),
  })

let seq = 0
const draft = (data: Partial<Article> = {}) =>
  payload.create({
    collection: 'articles',
    data: { titleAr: `مقالة ${tag} ${++seq}`, primaryNode: field.id, ...ready, ...data } as Article,
    draft: true,
    ...as(editor),
  })

const entriesFor = async (articleId: number) =>
  (
    await payload.find({
      collection: DECISIONS_SLUG,
      where: { article: { equals: articleId } },
      sort: 'recordedAt',
      pagination: false,
      depth: 0,
      overrideAccess: true,
    })
  ).docs as EditorialDecision[]

describe('Editorial decision log', () => {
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
    superAdmin = await user('admin', { role: 'superAdmin', name: 'المشرف العام' })
    editor = await user('editor', { role: 'editor', scopeNodes: [field.id] })
    otherEditor = await user('other', { role: 'editor', scopeNodes: [field.id] })
    reviewer = await user('reviewer', { role: 'reviewer', supervisor: editor.id })
  })

  afterAll(async () => {
    const { docs } = await payload.find({
      collection: 'articles',
      where: { titleAr: { like: tag } },
      pagination: false,
      depth: 0,
      overrideAccess: true,
      select: { code: true },
    })
    const ids = docs.map((d) => d.id)
    // Append-only through the API: this test's entries and withdrawals go straight from the
    // database.
    await payload.db.deleteMany({
      collection: DECISIONS_SLUG,
      where: { or: [{ article: { in: ids } }, { summary: { like: tag } }] },
    })
    await payload.db.deleteMany({ collection: WITHDRAWALS_SLUG, where: { article: { in: ids } } })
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

  it('takes policy exceptions from the Super Admin only, with the clause and the approval', async () => {
    const policy = { clause: '6.2 الحد الأدنى للمراجعة', approval: 'محضر القيادة، ١ ديسمبر' }
    await rejectsOn(record(editor, { kind: 'policyException', policy }), 'kind')
    await rejectsOn(
      record(superAdmin, { kind: 'policyException', policy: { ...policy, approval: ' ' } }),
      'policy.approval',
    )
    const entry = await record(superAdmin, { kind: 'policyException', policy })
    expect(entry).toMatchObject({ kind: 'policyException', policy, decidedByName: 'المشرف العام' })
    expect(relationId(entry.recordedBy ?? null)).toBe(superAdmin.id)
    expect(entry.recordedAt).toBeTruthy()
    // The complaint fields don't ride along.
    expect(entry.complaint?.outcome ?? null).toBeNull()
  })

  it('refuses kinds the server records, reviewers, and a decider who is not active staff', async () => {
    for (const kind of ['reviewException', 'reviewExceptionRevoked', 'withdrawal'] as const) {
      await rejectsOn(record(superAdmin, { kind }), 'kind')
    }
    await expect(record(reviewer, {})).rejects.toThrow()
    await rejectsOn(record(editor, { decidedBy: reviewer.id }), 'decidedBy')
    await rejectsOn(record(editor, { decidedAt: '2999-01-01' }), 'decidedAt')
  })

  it('records a complaint judged by someone uninvolved, never an author of the article', async () => {
    const a = await draft()
    await rejectsOn(record(editor, { complaint: { complainant: 'reader' } }), 'complaint.outcome')
    await rejectsOn(
      record(editor, {
        complaint: { complainant: 'author', outcome: 'upheld', independent: false },
      }),
      'complaint.independenceNote',
    )
    const ok = await record(editor, {
      article: a.id,
      complaint: {
        complainant: 'author',
        outcome: 'partlyUpheld',
        independent: false,
        independenceNote: 'لا محرر آخر في المجال',
      },
    })
    expect(ok.complaint).toMatchObject({ outcome: 'partlyUpheld', independent: false })

    // Make `otherEditor` an author of the article: they can't decide a complaint on it.
    const author = await payload.create({
      collection: 'authors',
      data: { nameAr: `مؤلف ${tag}`, user: otherEditor.id } as never,
      overrideAccess: true,
    })
    await payload.update({
      collection: 'articles',
      id: a.id,
      data: { authors: [author.id] },
      draft: true,
      overrideAccess: true,
    })
    await rejectsOn(record(otherEditor, { article: a.id }), 'decidedBy')
  })

  it('appends a follow-up to an earlier entry, and never changes or removes one', async () => {
    const first = await record(editor, {})
    await rejectsOn(record(editor, { kind: 'followUp' }), 'follows')
    const next = await record(editor, {
      kind: 'followUp',
      follows: first.id,
      decision: 'أُبلغ مقدّم الشكوى بالنتيجة وتسبيبها.',
    })
    expect(relationId(next.follows ?? null)).toBe(first.id)

    for (const user of [editor, superAdmin]) {
      await expect(
        payload.update({
          collection: DECISIONS_SLUG,
          id: first.id,
          data: { rationale: 'معدّل' },
          ...as(user),
        }),
      ).rejects.toThrow()
      await expect(
        payload.delete({ collection: DECISIONS_SLUG, id: first.id, ...as(user) }),
      ).rejects.toThrow()
    }
  })

  it('is read by editors and the Super Admin only', async () => {
    const entry = await record(editor, {})
    for (const user of [editor, superAdmin]) {
      const seen = await payload.findByID({ collection: DECISIONS_SLUG, id: entry.id, ...as(user) })
      expect(seen.id).toBe(entry.id)
    }
    await expect(
      payload.findByID({ collection: DECISIONS_SLUG, id: entry.id, ...as(reviewer) }),
    ).rejects.toThrow()
    await expect(
      payload.findByID({ collection: DECISIONS_SLUG, id: entry.id, overrideAccess: false }),
    ).rejects.toThrow()
    // A session that hasn't passed 2FA reads nothing.
    await expect(
      payload.findByID({
        collection: DECISIONS_SLUG,
        id: entry.id,
        user: { ...editor, _strategy: 'local-jwt' } as User,
        overrideAccess: false,
      }),
    ).rejects.toThrow()
  })

  it('enters review exceptions as they are granted, changed and withdrawn, past autosaves', async () => {
    const a = await draft()
    const exception = (reason: string) =>
      ({ reviewException: { granted: true, reason } }) as Partial<Article>
    const save = (data: Partial<Article>, autosave = false) =>
      payload.update({
        collection: 'articles',
        id: a.id,
        data,
        draft: true,
        autosave,
        ...as(superAdmin),
      })

    // Autosaves while the reason is typed: nothing yet.
    await save(exception('عا'), true)
    await save(exception('عاجل'), true)
    expect(await entriesFor(a.id)).toHaveLength(0)

    await save(exception('عاجل للإطلاق'))
    let entries = await entriesFor(a.id)
    expect(entries).toHaveLength(1)
    expect(entries[0]).toMatchObject({ kind: 'reviewException', rationale: 'عاجل للإطلاق' })
    expect(relationId(entries[0].decidedBy ?? null)).toBe(superAdmin.id)

    // Saving again with the same exception adds nothing; a new reason is a new entry.
    await save({ summary: 'ملخص آخر' })
    expect(await entriesFor(a.id)).toHaveLength(1)
    await save(exception('سبب أوضح'))
    await save({ reviewException: { granted: false } } as Partial<Article>)
    entries = await entriesFor(a.id)
    expect(entries.map((e) => e.kind)).toEqual([
      'reviewException',
      'reviewException',
      'reviewExceptionRevoked',
    ])
  })

  it('enters an exception changed by server code without an account, not failing the save', async () => {
    const a = await draft()
    await payload.update({
      collection: 'articles',
      id: a.id,
      data: { reviewException: { granted: true, reason: 'نص برمجي' } } as Partial<Article>,
      draft: true,
      overrideAccess: true,
    })
    const [entry] = await entriesFor(a.id)
    expect(entry).toMatchObject({ kind: 'reviewException', decidedByName: null })
    expect(entry.decidedBy ?? null).toBeNull()
  })

  it('enters a withdrawal with the scientific editor as decider', async () => {
    const a = await payload.create({
      collection: 'articles',
      data: {
        titleAr: `مقالة ${tag} منشورة`,
        primaryNode: field.id,
        ...ready,
        _status: 'published',
      } as Article,
      ...as(editor),
    })
    const withdrawal = await payload.create({
      collection: WITHDRAWALS_SLUG,
      data: {
        article: a.id,
        reason: 'ثبت اختلاق بيانات.',
        scientificEditor: editor.id,
        internalNote: 'محضر ١٢',
      } as RequiredDataFromCollectionSlug<typeof WITHDRAWALS_SLUG>,
      ...as(superAdmin),
    })
    const [entry] = await entriesFor(a.id)
    expect(entry).toMatchObject({
      kind: 'withdrawal',
      rationale: 'ثبت اختلاق بيانات.',
      note: 'محضر ١٢',
    })
    expect(relationId(entry.decidedBy ?? null)).toBe(editor.id)
    expect(relationId(entry.recordedBy ?? null)).toBe(superAdmin.id)
    expect(relationId(entry.withdrawal ?? null)).toBe(withdrawal.id)
  })
})

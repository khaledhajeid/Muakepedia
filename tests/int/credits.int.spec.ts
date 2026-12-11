import { getPayload, type Payload, type RequiredDataFromCollectionSlug } from 'payload'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'

import { relationId } from '@/access/roles'
import { ar } from '@/i18n/ar'
import config from '@/payload.config'
import type { Article, Author, ClassificationNode, User } from '@/payload-types'

import { publishable, type Publishable, SIGNED_CHECKLIST } from '../helpers/checklist'
import { cleanupTree, codeMaker } from '../helpers/tree'

/*
 * Credits and disclosures (P2-22; Doc 2 §3.1, §8, §10): nobody approves their own article;
 * the scientific editor and consenting reviewers are named; conflict-of-interest and AI-use
 * disclosures, public only where the policy says so.
 */

const PASSWORD = 'int-Local-Only-Pass-1!'
const tag = `credits-${Date.now()}`
const { next: nextCode, issued } = codeMaker()

let payload: Payload
let ready: Publishable
let superAdmin: User
let editor: User
let other: User
let reviewer: User
let field: ClassificationNode
let editorAuthor: Author
let adminAuthor: Author

const verified = (user: User) => ({ ...user, _strategy: 'totp' }) as User
const as = (user: User) => ({ user: verified(user), overrideAccess: false as const })

const rejectsOn = (promise: Promise<unknown>, path: string) =>
  expect(promise).rejects.toMatchObject({ data: { errors: [expect.objectContaining({ path })] } })

let seq = 0
const draft = (data: Partial<Article> = {}, user = other) =>
  payload.create({
    collection: 'articles',
    data: {
      titleAr: `مقالة ${tag} ${++seq}`,
      primaryNode: field.id,
      ...ready,
      ...data,
    } as Article,
    draft: true,
    ...as(user),
  })

const publish = (id: number, data: Partial<Article> = {}, user = other) =>
  payload.update({
    collection: 'articles',
    id,
    data: { ...data, _status: 'published' },
    ...as(user),
  })

/** The article as a reader gets it through the API. */
const asReader = async (id: number) =>
  (
    await payload.find({
      collection: 'articles',
      where: { id: { equals: id } },
      depth: 0,
      overrideAccess: false,
    })
  ).docs[0] as Article

const author = (name: string, user?: User) =>
  payload.create({
    collection: 'authors',
    data: { nameAr: `${name} ${tag}`, user: user?.id } as RequiredDataFromCollectionSlug<'authors'>,
    overrideAccess: true,
  })

describe('Credits and disclosures', () => {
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
    other = await user('other', { role: 'editor', scopeNodes: [field.id] })
    reviewer = await user('reviewer', { role: 'reviewer', supervisor: editor.id })
    editorAuthor = await author('المحرر المؤلف', editor)
    adminAuthor = await author('المشرف المؤلف', superAdmin)
  })

  afterAll(async () => {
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

  describe('authors and their accounts', () => {
    it('lets only the Super Admin link or unlink an author’s account, and hides the link', async () => {
      const a = await author('مؤلف للربط')
      await payload.update({
        collection: 'authors',
        id: a.id,
        data: { user: reviewer.id },
        ...as(editor),
      })
      const id = (x: Author) => relationId(x.user ?? null)
      const read = () => payload.findByID({ collection: 'authors', id: a.id, overrideAccess: true })
      expect(id(await read())).toBeNull()

      await payload.update({
        collection: 'authors',
        id: a.id,
        data: { user: reviewer.id },
        ...as(superAdmin),
      })
      expect(id(await read())).toBe(reviewer.id)

      // An editor can't unlink themselves to publish their own article.
      await payload.update({
        collection: 'authors',
        id: editorAuthor.id,
        data: { user: null },
        ...as(editor),
      })
      expect(
        id(await payload.findByID({ collection: 'authors', id: editorAuthor.id, depth: 0 })),
      ).toBe(editor.id)

      const pub = await payload.findByID({
        collection: 'authors',
        id: a.id,
        depth: 0,
        overrideAccess: false,
      })
      expect(pub).not.toHaveProperty('user')
    })

    it('keeps one author per account', async () => {
      await expect(author('مؤلف ثانٍ للحساب', editor)).rejects.toThrow()
    })
  })

  describe('nobody approves their own article (Doc 2 §3.1)', () => {
    it('refuses a publication by one of the authors, even the Super Admin', async () => {
      const a = await draft({ authors: [editorAuthor.id, adminAuthor.id] })
      await rejectsOn(publish(a.id, {}, editor), '_status')
      await rejectsOn(publish(a.id, {}, superAdmin), '_status')
      expect((await publish(a.id, {}, other))._status).toBe('published')
    })

    it('refuses the author’s signature on the checklist', async () => {
      const a = await draft({
        authors: [editorAuthor.id],
        checklist: { ...SIGNED_CHECKLIST, signed: false },
      })
      await rejectsOn(
        payload.update({
          collection: 'articles',
          id: a.id,
          data: { checklist: SIGNED_CHECKLIST },
          draft: true,
          ...as(editor),
        }),
        'checklist.signed',
      )
    })

    it('refuses an exception granted by an author', async () => {
      const a = await draft({ authors: [adminAuthor.id], reviews: [] })
      await rejectsOn(
        payload.update({
          collection: 'articles',
          id: a.id,
          data: { reviewException: { granted: true, reason: 'عاجل' } },
          draft: true,
          ...as(superAdmin),
        }),
        'reviewException.granted',
      )
    })

    it('does not count, or declare, a review by one of the authors', async () => {
      const reviews = [
        { kind: 'editorial' as const, reviewerName: 'محرر', completedAt: '2026-11-01T12:00:00Z' },
        { kind: 'internal' as const, reviewer: editor.id, completedAt: '2026-11-02T12:00:00Z' },
        { kind: 'specialist' as const, reviewer: editor.id, completedAt: '2026-11-02T12:00:00Z' },
      ]
      // Editors pick only themselves or their reviewers from the team; the Super Admin anyone.
      const unsigned = { ...SIGNED_CHECKLIST, signed: false }
      // An author records no reviews of their own article (P2-23: they don't even see them).
      const own = await draft({ authors: [editorAuthor.id], reviews, checklist: unsigned }, editor)
      expect(own.reviewLevel).toBe('none')
      const a = await draft(
        { authors: [editorAuthor.id], reviews, checklist: unsigned },
        superAdmin,
      )
      expect(a.reviewLevel).toBe('editorial')
      await rejectsOn(publish(a.id, { checklist: SIGNED_CHECKLIST }, superAdmin), 'reviews')

      const b = await draft({ reviews }, editor)
      expect(b.reviewLevel).toBe('specialist')
      expect((await publish(b.id, {}, superAdmin))._status).toBe('published')
    })
  })

  describe('the scientific editor', () => {
    it('is whoever publishes unless chosen, and named for readers', async () => {
      const a = await draft()
      const published = await publish(a.id)
      expect(relationId(published.scientificEditor ?? null)).toBe(other.id)
      const read = await asReader(a.id)
      expect(read.scientificEditorName).toBe(other.name)
      expect(read).not.toHaveProperty('scientificEditor')

      const b = await draft({ scientificEditor: editor.id }, superAdmin)
      expect(relationId((await publish(b.id, {}, superAdmin)).scientificEditor ?? null)).toBe(
        editor.id,
      )
    })

    it('is an editor or the Super Admin, never an author, chosen by a publisher', async () => {
      await expect(
        draft({ authors: [editorAuthor.id], scientificEditor: editor.id }, editor),
      ).rejects.toMatchObject({
        data: {
          errors: [{ path: 'scientificEditor', message: ar.articles.errors.editorIsAuthor }],
        },
      })
      await rejectsOn(draft({ scientificEditor: reviewer.id }, superAdmin), 'scientificEditor')
      const a = await draft({ scientificEditor: superAdmin.id }, reviewer)
      expect(a.scientificEditor ?? null).toBeNull()
    })
  })

  describe('reviewers', () => {
    it('leave the article editable by another editor in scope', async () => {
      const a = await draft(
        {
          reviews: [
            ...ready.reviews,
            { kind: 'specialist', reviewer: reviewer.id, completedAt: '2026-11-03T12:00:00Z' },
          ],
          scientificEditor: editor.id,
        },
        superAdmin,
      )
      const saved = await payload.update({
        collection: 'articles',
        id: a.id,
        data: { summary: 'موجز آخر' },
        draft: true,
        ...as(other),
      })
      expect(saved.summary).toBe('موجز آخر')
    })

    it('are named for readers only with their consent', async () => {
      const a = await draft({
        reviews: [
          {
            kind: 'editorial',
            reviewer: other.id,
            completedAt: '2026-11-01T12:00:00Z',
            credited: true,
          },
          { kind: 'internal', reviewerName: 'مراجع متحفظ', completedAt: '2026-11-02T12:00:00Z' },
          {
            kind: 'external',
            reviewerName: 'د. محكّمة',
            completedAt: '2026-11-03T12:00:00Z',
            credited: true,
          },
        ],
      })
      await publish(a.id)
      const read = await asReader(a.id)
      expect(read.creditedReviewers?.map(({ name, kind }) => ({ name, kind }))).toEqual([
        { name: other.name, kind: 'editorial' },
        { name: 'د. محكّمة', kind: 'external' },
      ])
      expect(read.reviews ?? []).toEqual([])
    })
  })

  describe('disclosures (checklist item 11)', () => {
    it('needs both questions answered, with a statement for a declared conflict', async () => {
      const a = await draft({ disclosures: {} })
      await rejectsOn(publish(a.id), 'checklist')
      await rejectsOn(
        publish(a.id, { disclosures: { coi: 'declared', aiUse: 'none' } }),
        'checklist',
      )
      const done = await publish(a.id, {
        disclosures: { coi: 'declared', coiStatement: 'تلقى المؤلف منحة بحثية.', aiUse: 'none' },
      })
      expect(done._status).toBe('published')
    })

    it('shows readers the conflict statement and a substantial AI use, never the internal detail', async () => {
      const a = await draft({
        acknowledgements: 'نشكر مختبر الأحياء الدقيقة.',
        disclosures: {
          coi: 'none',
          coiStatement: 'نص قديم',
          aiUse: 'assisted',
          aiTools: 'مترجم آلي',
          aiPurpose: 'ترجمة مسودة أولى',
          aiStatement: 'لا يظهر',
        },
      })
      await publish(a.id)
      let read = await asReader(a.id)
      expect(read.acknowledgements).toBe('نشكر مختبر الأحياء الدقيقة.')
      expect(read.disclosures).toEqual({ coi: 'none', aiUse: 'assisted' })

      await publish(a.id, {
        checklist: SIGNED_CHECKLIST,
        disclosures: {
          coi: 'declared',
          coiStatement: 'يعمل أحد المؤلفين في الجهة الممولة.',
          aiUse: 'substantial',
          aiTools: 'نموذج لغوي',
          aiPurpose: 'صياغة الفقرات الأولى',
          aiStatement: 'استُعمل نموذج لغوي في صياغة أولى راجعها المؤلفون.',
        },
      })
      read = await asReader(a.id)
      expect(read.disclosures).toEqual({
        coi: 'declared',
        coiStatement: 'يعمل أحد المؤلفين في الجهة الممولة.',
        aiUse: 'substantial',
        aiStatement: 'استُعمل نموذج لغوي في صياغة أولى راجعها المؤلفون.',
      })

      const staff = await payload.findByID({ collection: 'articles', id: a.id, ...as(reviewer) })
      expect(staff.disclosures?.aiTools).toBe('نموذج لغوي')
    })
  })
})

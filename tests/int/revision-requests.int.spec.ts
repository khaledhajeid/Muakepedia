import { sql } from '@payloadcms/db-postgres'
import { getPayload, type Payload, type RequiredDataFromCollectionSlug } from 'payload'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'

import { relationId } from '@/access/roles'
import config from '@/payload.config'
import type { Article, ClassificationNode, RevisionRequest, User } from '@/payload-types'

import { cleanupTree, codeMaker } from '../helpers/tree'

/*
 * Revision requests (P2-11): a reviewer's draft goes to their supervising editor, who alone
 * (with the Super Admin) may publish it; publishing approves the request. Against the real
 * database.
 */

const PASSWORD = 'int-Local-Only-Pass-1!'
const tag = `revisions-${Date.now()}`
const email = (name: string) => `${tag}-${name}@example.test`
const { next: nextCode, issued } = codeMaker()

let payload: Payload
let superAdmin: User
let editor: User
let colleague: User
let reviewer: User
let otherReviewer: User
let field: ClassificationNode

const verified = (user: User) => ({ ...user, _strategy: 'totp' }) as User
const as = (user: User) => ({ user: verified(user), overrideAccess: false as const })

const rejectsOn = (promise: Promise<unknown>, path: string) =>
  expect(promise).rejects.toMatchObject({ data: { errors: [expect.objectContaining({ path })] } })

let titleSeq = 0
const liveArticle = () =>
  payload.create({
    collection: 'articles',
    data: {
      titleAr: `مقالة ${tag} ${++titleSeq}`,
      primaryNode: field.id,
      summary: 'الأصل',
      _status: 'published',
    } as Article,
    ...as(editor),
  })

const draftBy = (user: User, id: number, summary: string) =>
  payload.update({
    collection: 'articles',
    id,
    data: { summary },
    draft: true,
    ...as(user),
  })

/** Publishes the latest draft as the admin form sends it, after opening it. */
const publishAs = async (user: User, id: number) => {
  const latest = await payload.findByID({
    collection: 'articles',
    id,
    draft: true,
    depth: 0,
    overrideAccess: true,
  })
  return payload.update({
    collection: 'articles',
    id,
    data: { ...latest, _status: 'published' },
    ...as(user),
  })
}

const submit = (user: User, article: number, note?: string) =>
  payload.create({
    collection: 'revision-requests',
    data: { article, note } as RequiredDataFromCollectionSlug<'revision-requests'>,
    ...as(user),
  })

const setStatus = (user: User, id: number, status: RevisionRequest['status']) =>
  payload.update({ collection: 'revision-requests', id, data: { status }, ...as(user) })

const getRequest = (id: number) =>
  payload.findByID({ collection: 'revision-requests', id, depth: 0, overrideAccess: true })

const live = (id: number) =>
  payload.findByID({ collection: 'articles', id, depth: 0, overrideAccess: true })

describe('Revision requests', () => {
  beforeAll(async () => {
    payload = await getPayload({ config: await config })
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
    field = await payload.create({
      collection: 'classification-nodes',
      data: {
        code: nextCode(),
        nameAr: `حقل ${tag}`,
        nameEn: `Field ${tag}`,
        level: 'L2',
        parent: domain.id,
        parentRelationType: 'genusSpecies',
        status: 'approved',
      } as RequiredDataFromCollectionSlug<'classification-nodes'>,
      overrideAccess: true,
    })

    const seed = (n: string, data: Partial<User>) =>
      payload.create({
        collection: 'users',
        data: { email: email(n), password: PASSWORD, role: 'reviewer', ...data },
        overrideAccess: true,
      })
    superAdmin = await seed('admin', { role: 'superAdmin' })
    editor = await seed('editor', { role: 'editor', scopeNodes: [domain.id] })
    // Same subtree, but not the reviewer's supervisor.
    colleague = await seed('colleague', { role: 'editor', scopeNodes: [domain.id] })
    reviewer = await seed('reviewer', { supervisor: editor.id })
    otherReviewer = await seed('reviewer2', { supervisor: colleague.id })
  })

  afterAll(async () => {
    await payload.delete({
      collection: 'articles',
      where: { titleAr: { like: tag } },
      overrideAccess: true,
    })
    await payload.delete({
      collection: 'users',
      where: { email: { like: tag } },
      overrideAccess: true,
    })
    await cleanupTree(payload, { tag, codes: issued })
  })

  describe('approving reviewers’ drafts', () => {
    it('only the reviewer’s supervising editor or a Super Admin publishes them', async () => {
      const article = await liveArticle()
      const draft = await draftBy(reviewer, article.id, 'تعديل المراجع')
      expect((draft.pendingReviewers ?? []).map((r) => relationId(r))).toEqual([reviewer.id])
      // Where the P2-11 migration's backfill writes it.
      const { rows } = (await (
        payload.db as unknown as { drizzle: { execute: (q: unknown) => Promise<unknown> } }
      ).drizzle.execute(
        sql`SELECT r."path" FROM "_articles_v_rels" r JOIN "_articles_v" v ON v."id" = r."parent_id"
            WHERE v."parent_id" = ${article.id} AND v."latest" = true AND r."users_id" IS NOT NULL`,
      )) as { rows: { path: string }[] }
      expect(rows.map((r) => r.path)).toEqual(['version.pendingReviewers'])

      // A colleague in the same subtree can open the draft but not publish it.
      await rejectsOn(publishAs(colleague, article.id), '_status')
      // Nor by saving a draft of their own on top first.
      await draftBy(colleague, article.id, 'تعديل الزميل فوق تعديل المراجع')
      await rejectsOn(publishAs(colleague, article.id), '_status')
      expect((await live(article.id)).summary).toBe('الأصل')

      const published = await publishAs(editor, article.id)
      expect(published.summary).toBe('تعديل الزميل فوق تعديل المراجع')
      expect(published.pendingReviewers ?? []).toEqual([])

      // Once approved, the colleague publishes their own changes as before.
      await draftBy(colleague, article.id, 'تعديل لاحق')
      expect((await publishAs(colleague, article.id)).summary).toBe('تعديل لاحق')
    })

    it('needs every reviewer’s approver when reviewers of two editors drafted', async () => {
      const article = await liveArticle()
      await draftBy(reviewer, article.id, 'المراجع الأول')
      await draftBy(otherReviewer, article.id, 'المراجع الثاني')
      await rejectsOn(publishAs(editor, article.id), '_status')
      await rejectsOn(publishAs(colleague, article.id), '_status')
      expect((await publishAs(superAdmin, article.id)).summary).toBe('المراجع الثاني')
    })
  })

  describe('submitting', () => {
    it('assigns the reviewer’s latest draft to their supervisor', async () => {
      const article = await liveArticle()
      await rejectsOn(submit(reviewer, article.id), 'article')
      await draftBy(reviewer, article.id, 'اقتراح')

      const request = await payload.create({
        collection: 'revision-requests',
        data: {
          article: article.id,
          note: '  صحّحت الموجز  ',
          // Set by the server, whatever is sent.
          assignedEditor: colleague.id,
          submitter: otherReviewer.id,
          status: 'approved',
        } as RequiredDataFromCollectionSlug<'revision-requests'>,
        ...as(reviewer),
      })
      expect(request.status).toBe('pending')
      expect(request.note).toBe('صحّحت الموجز')
      expect(relationId(request.submitter ?? null)).toBe(reviewer.id)
      expect(relationId(request.assignedEditor ?? null)).toBe(editor.id)
      expect(request.submittedAt).toBeTruthy()

      const versions = await payload.findVersions({
        collection: 'articles',
        where: { parent: { equals: article.id } },
        sort: '-updatedAt',
        depth: 0,
        overrideAccess: true,
      })
      const latest = versions.docs[0]
      const published = versions.docs.find((v) => v.version._status === 'published')!
      expect(request.version).toBe(Number(latest.id))
      expect(request.baseVersion).toBe(Number(published.id))

      // One open request per reviewer and article.
      await rejectsOn(submit(reviewer, article.id), 'article')
    })

    it('is for reviewers only', async () => {
      const article = await liveArticle()
      await expect(submit(editor, article.id)).rejects.toThrow()
      await expect(submit(superAdmin, article.id)).rejects.toThrow()
    })

    it('shows each editor only the requests assigned to them', async () => {
      const article = await liveArticle()
      await draftBy(reviewer, article.id, 'اقتراح للقائمة')
      const request = await submit(reviewer, article.id)
      const visible = async (user: User) =>
        (
          await payload.find({
            collection: 'revision-requests',
            where: { id: { equals: request.id } },
            ...as(user),
          })
        ).totalDocs
      expect(await visible(editor)).toBe(1)
      expect(await visible(superAdmin)).toBe(1)
      expect(await visible(reviewer)).toBe(1)
      expect(await visible(colleague)).toBe(0)
      expect(await visible(otherReviewer)).toBe(0)
      await expect(
        payload.find({ collection: 'revision-requests', overrideAccess: false }),
      ).rejects.toThrow()
    })
  })

  describe('deciding', () => {
    it('lets the editor ask for changes and the reviewer resubmit', async () => {
      const article = await liveArticle()
      await draftBy(reviewer, article.id, 'نسخة أولى')
      const request = await submit(reviewer, article.id)

      await expect(setStatus(colleague, request.id, 'changesRequested')).rejects.toThrow()
      await rejectsOn(setStatus(reviewer, request.id, 'changesRequested'), 'status')
      await rejectsOn(setStatus(editor, request.id, 'approved'), 'status')

      const asked = await payload.update({
        collection: 'revision-requests',
        id: request.id,
        data: { status: 'changesRequested', comments: [{ body: 'أضف مرجعًا للفقرة الثانية' }] },
        ...as(editor),
      })
      expect(asked.status).toBe('changesRequested')
      expect(relationId(asked.decidedBy ?? null)).toBe(editor.id)
      expect(asked.comments).toHaveLength(1)
      expect(relationId(asked.comments![0].author ?? null)).toBe(editor.id)
      expect(asked.comments![0].at).toBeTruthy()

      await draftBy(reviewer, article.id, 'نسخة ثانية')
      // Comments are append-only: an edit to the editor's comment is ignored.
      const resubmitted = await payload.update({
        collection: 'revision-requests',
        id: request.id,
        data: {
          status: 'pending',
          comments: [{ ...asked.comments![0], body: 'لم يُطلب شيء' }, { body: 'أضفت المرجع' }],
        },
        ...as(reviewer),
      })
      expect(resubmitted.status).toBe('pending')
      expect(resubmitted.decidedBy ?? null).toBeNull()
      expect(resubmitted.comments!.map((c) => c.body)).toEqual([
        'أضف مرجعًا للفقرة الثانية',
        'أضفت المرجع',
      ])
      expect(resubmitted.version).toBeGreaterThan(request.version!)
    })

    it('approves open requests when the editor publishes', async () => {
      const article = await liveArticle()
      await draftBy(reviewer, article.id, 'للاعتماد')
      const request = await submit(reviewer, article.id)
      // Republishing the live row (a bulk publish) leaves the draft aside: nothing approved.
      await payload.update({
        collection: 'articles',
        where: { id: { equals: article.id } },
        data: { _status: 'published' },
        ...as(colleague),
      })
      expect((await getRequest(request.id)).status).toBe('pending')
      // That republish became the latest version; the reviewer saves their draft again.
      await draftBy(reviewer, article.id, 'للاعتماد')
      await publishAs(editor, article.id)

      const approved = await getRequest(request.id)
      expect(approved.status).toBe('approved')
      expect(relationId(approved.decidedBy ?? null)).toBe(editor.id)
      expect(approved.decidedAt).toBeTruthy()
      expect((await live(article.id)).summary).toBe('للاعتماد')
    })

    it('keeps closed requests as they are', async () => {
      const article = await liveArticle()
      await draftBy(reviewer, article.id, 'للسحب')
      const request = await submit(reviewer, article.id)
      await expect(setStatus(otherReviewer, request.id, 'withdrawn')).rejects.toThrow()
      expect((await setStatus(reviewer, request.id, 'withdrawn')).status).toBe('withdrawn')
      await rejectsOn(setStatus(reviewer, request.id, 'pending'), 'status')
      await rejectsOn(
        payload.update({
          collection: 'revision-requests',
          id: request.id,
          data: { note: 'تغيير' },
          ...as(reviewer),
        }),
        'status',
      )
      // A new request can follow.
      expect((await submit(reviewer, article.id)).status).toBe('pending')

      const rejected = await liveArticle()
      await draftBy(reviewer, rejected.id, 'مرفوض')
      const other = await submit(reviewer, rejected.id)
      expect((await setStatus(editor, other.id, 'rejected')).status).toBe('rejected')
    })

    it('goes with its article when a Super Admin hard-deletes it', async () => {
      const article = await liveArticle()
      await draftBy(reviewer, article.id, 'للحذف')
      const request = await submit(reviewer, article.id)
      await payload.delete({ collection: 'articles', id: article.id, ...as(superAdmin) })
      await expect(getRequest(request.id)).rejects.toThrow()
    })
  })
})

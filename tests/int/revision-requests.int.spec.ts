import { sql } from '@payloadcms/db-postgres'
import {
  createLocalReq,
  getPayload,
  type Payload,
  type RequiredDataFromCollectionSlug,
  restoreVersionOperation,
} from 'payload'
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'

import { relationId } from '@/access/roles'
import config from '@/payload.config'
import type { Article, ClassificationNode, RevisionRequest, User } from '@/payload-types'
import { approveEndpoint } from '@/revisions/approve'

import { cleanupTree, codeMaker } from '../helpers/tree'
import { publishable, type Publishable, SIGNED_CHECKLIST } from '../helpers/checklist'

/*
 * Revision requests (P2-11): a reviewer's draft goes to their supervising editor, who alone
 * (with the Super Admin) may publish it; publishing approves the request. The review
 * (P2-12): approving through the endpoint, rejecting (which discards the draft), emails and
 * reassignment. Against the real database.
 */

const PASSWORD = 'int-Local-Only-Pass-1!'
const tag = `revisions-${Date.now()}`
const email = (name: string) => `${tag}-${name}@example.test`
const { next: nextCode, issued } = codeMaker()

let payload: Payload
let ready: Publishable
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
      ...ready,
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

/** Publishes the latest draft as the admin form sends it, after opening it and signing. */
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
    data: { ...latest, checklist: SIGNED_CHECKLIST, _status: 'published' },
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

const latestDraft = (id: number) =>
  payload.findByID({ collection: 'articles', id, draft: true, depth: 0, overrideAccess: true })

/** POST /api/revision-requests/:id/approve as `user`. */
const approve = async (user: User, id: number) => {
  const req = await createLocalReq({ user: verified(user) }, payload)
  req.routeParams = { id: String(id) }
  return approveEndpoint.handler(req)
}

type Sent = { to: string; subject: string; html: string }
const sent: Sent[] = []

describe('Revision requests', () => {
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
    vi.spyOn(payload, 'sendEmail').mockImplementation(async (message) => {
      sent.push(message as Sent)
      return undefined
    })
  })

  beforeEach(() => {
    sent.length = 0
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
    vi.restoreAllMocks()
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
  describe('reviewing', () => {
    it('approves by publishing exactly the submitted draft', async () => {
      const article = await liveArticle()
      await draftBy(reviewer, article.id, 'للاعتماد من الشاشة')
      const request = await submit(reviewer, article.id, 'صحّحت التاريخ')
      expect(sent.map((m) => m.to)).toEqual([editor.email])
      expect(sent[0].html).toContain('صحّحت التاريخ')

      // Another editor doesn't even see it; the reviewer can't approve.
      expect((await approve(colleague, request.id)).status).toBe(404)
      expect((await approve(reviewer, request.id)).status).toBe(403)

      // Saved after it was submitted: the editor reviews the current draft instead.
      await draftBy(reviewer, article.id, 'تعديل بعد التقديم')
      const stale = await approve(editor, request.id)
      expect(stale.status).toBe(409)
      expect((await live(article.id)).summary).toBe('الأصل')

      await payload.update({
        collection: 'revision-requests',
        id: request.id,
        data: { status: 'changesRequested', comments: [{ body: 'أعد التقديم' }] },
        ...as(editor),
      })
      await setStatus(reviewer, request.id, 'pending')
      expect((await approve(editor, request.id)).status).toBe(200)

      expect((await live(article.id)).summary).toBe('تعديل بعد التقديم')
      const approved = await getRequest(request.id)
      expect(approved.status).toBe('approved')
      expect(relationId(approved.decidedBy ?? null)).toBe(editor.id)
      // The reviewer hears of each decision.
      expect(sent.filter((m) => m.to === reviewer.email)).toHaveLength(2)
      // Only a pending request is approved.
      expect((await approve(editor, request.id)).status).toBe(409)
    })

    it('asks for changes only with a comment saying which', async () => {
      const article = await liveArticle()
      await draftBy(reviewer, article.id, 'بلا تعليق')
      const request = await submit(reviewer, article.id)
      await rejectsOn(setStatus(editor, request.id, 'changesRequested'), 'comments')
    })

    it('rejecting puts the live version back as the draft', async () => {
      const article = await liveArticle()
      await draftBy(reviewer, article.id, 'مقترح مرفوض')
      const request = await submit(reviewer, article.id)
      sent.length = 0
      expect((await setStatus(editor, request.id, 'rejected')).status).toBe('rejected')
      expect(sent.map((m) => m.to)).toEqual([reviewer.email])

      const draft = await latestDraft(article.id)
      expect(draft.summary).toBe('الأصل')
      expect(draft.pendingReviewers ?? []).toEqual([])
      expect((await live(article.id)).summary).toBe('الأصل')
      // Nothing of the reviewer's is left waiting: the colleague publishes as before.
      await draftBy(colleague, article.id, 'تعديل الزميل')
      expect((await publishAs(colleague, article.id)).summary).toBe('تعديل الزميل')
    })

    it('keeps the draft when someone else worked on it too', async () => {
      const article = await liveArticle()
      await draftBy(colleague, article.id, 'عمل الزميل')
      await draftBy(reviewer, article.id, 'عمل الزميل والمراجع')
      const request = await submit(reviewer, article.id)
      await setStatus(editor, request.id, 'rejected')
      const draft = await latestDraft(article.id)
      expect(draft.summary).toBe('عمل الزميل والمراجع')
      expect((draft.pendingReviewers ?? []).map((r) => relationId(r))).toEqual([reviewer.id])
    })

    it('refuses to approve a draft autosaved after it was submitted', async () => {
      const article = await liveArticle()
      const autosave = (summary: string) =>
        payload.update({
          collection: 'articles',
          id: article.id,
          data: { summary },
          draft: true,
          autosave: true,
          ...as(reviewer),
        })
      await autosave('كما قُدّم')
      const request = await submit(reviewer, article.id)
      // Autosave rewrites the same version: its id stays, its content doesn't.
      await autosave('بعد التقديم دون مراجعة')
      expect((await approve(editor, request.id)).status).toBe(409)
      expect((await live(article.id)).summary).toBe('الأصل')
    })

    it('rejects even when a template now asks the live version for more', async () => {
      const node = await payload.create({
        collection: 'classification-nodes',
        data: {
          code: nextCode(),
          nameAr: `حقل القالب ${tag}`,
          nameEn: `Template field ${tag}`,
          level: 'L2',
          parent: relationId(field.parent ?? null),
          parentRelationType: 'genusSpecies',
          status: 'approved',
        } as RequiredDataFromCollectionSlug<'classification-nodes'>,
        overrideAccess: true,
      })
      const article = await payload.create({
        collection: 'articles',
        data: {
          titleAr: `مقالة ${tag} قالب`,
          primaryNode: node.id,
          ...ready,
          summary: 'الأصل',
          _status: 'published',
        } as Article,
        ...as(editor),
      })
      const template = await payload.create({
        collection: 'infobox-templates',
        data: {
          name: `قالب ${tag}`,
          fields: [{ key: 'era', label: 'الحقبة', kind: 'text', required: true }],
        } as RequiredDataFromCollectionSlug<'infobox-templates'>,
        overrideAccess: true,
      })
      try {
        await payload.update({
          collection: 'classification-nodes',
          id: node.id,
          data: { infoboxTemplate: template.id },
          overrideAccess: true,
        })
        await draftBy(reviewer, article.id, 'مقترح مرفوض')
        const request = await submit(reviewer, article.id)
        expect((await setStatus(editor, request.id, 'rejected')).status).toBe('rejected')
        expect((await latestDraft(article.id)).summary).toBe('الأصل')
      } finally {
        await payload.delete({ collection: 'articles', id: article.id, overrideAccess: true })
        await payload.update({
          collection: 'classification-nodes',
          id: node.id,
          data: { infoboxTemplate: null },
          overrideAccess: true,
        })
        await payload.delete({
          collection: 'infobox-templates',
          id: template.id,
          overrideAccess: true,
        })
      }
    })

    it('restoring an older version approves nobody’s request', async () => {
      const article = await liveArticle()
      const { docs } = await payload.findVersions({
        collection: 'articles',
        where: { parent: { equals: article.id } },
        sort: '-updatedAt',
        limit: 1,
        depth: 0,
        overrideAccess: true,
      })
      await draftBy(reviewer, article.id, 'تعديل المراجع')
      const request = await submit(reviewer, article.id)
      sent.length = 0

      // As a draft, by an editor who isn't the reviewer's: it publishes nothing.
      // (The operation itself: the local API's `restoreVersion` drops `draft`.)
      await restoreVersionOperation({
        collection: payload.collections.articles,
        id: docs[0].id,
        draft: true,
        depth: 0,
        overrideAccess: false,
        req: await createLocalReq({ user: verified(colleague) }, payload),
      })
      expect((await latestDraft(article.id)).summary).toBe('الأصل')
      // Over the live row, by the supervising editor: the reviewer's changes are put aside.
      await draftBy(reviewer, article.id, 'تعديل ثانٍ')
      await payload.restoreVersion({
        collection: 'articles',
        id: String(docs[0].id),
        ...as(editor),
      })
      expect((await live(article.id)).summary).toBe('الأصل')
      expect((await getRequest(request.id)).status).toBe('pending')
      expect(sent.filter((m) => m.to === reviewer.email)).toEqual([])
      expect((await approve(editor, request.id)).status).toBe(409)
    })

    it('lets the scope publish changes of someone no longer a reviewer', async () => {
      const promoted = await payload.create({
        collection: 'users',
        data: {
          email: email('promoted'),
          password: PASSWORD,
          role: 'reviewer',
          supervisor: editor.id,
        },
        overrideAccess: true,
      })
      const article = await liveArticle()
      await draftBy(promoted, article.id, 'قبل الترقية')
      await rejectsOn(publishAs(colleague, article.id), '_status')
      await payload.update({
        collection: 'users',
        id: promoted.id,
        data: { role: 'editor', supervisor: null },
        overrideAccess: true,
      })
      expect((await publishAs(colleague, article.id)).summary).toBe('قبل الترقية')
    })

    it('moves open requests to the reviewer’s new supervisor', async () => {
      const moving = await payload.create({
        collection: 'users',
        data: {
          email: email('moving'),
          password: PASSWORD,
          role: 'reviewer',
          supervisor: editor.id,
        },
        overrideAccess: true,
      })
      const article = await liveArticle()
      await draftBy(moving, article.id, 'قبل النقل')
      const request = await submit(moving, article.id)
      sent.length = 0

      await payload.update({
        collection: 'users',
        id: moving.id,
        data: { supervisor: colleague.id },
        ...as(superAdmin),
      })
      expect(relationId((await getRequest(request.id)).assignedEditor ?? null)).toBe(colleague.id)
      expect(sent.map((m) => m.to)).toEqual([colleague.email])
      expect((await approve(editor, request.id)).status).toBe(404)
      expect((await approve(colleague, request.id)).status).toBe(200)
      expect((await live(article.id)).summary).toBe('قبل النقل')
    })
  })
})

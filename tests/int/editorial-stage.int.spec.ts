import {
  createLocalReq,
  getPayload,
  type Payload,
  type RequiredDataFromCollectionSlug,
  restoreVersionOperation,
} from 'payload'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'

import { relationId } from '@/access/roles'
import config from '@/payload.config'
import type { Article, ClassificationNode, User } from '@/payload-types'

import { publishable, type Publishable, SIGNED_CHECKLIST } from '../helpers/checklist'
import { REVIEWED_C } from '../helpers/reviews'
import { cleanupTree, codeMaker } from '../helpers/tree'

/*
 * Editorial stages and the declared review (P2-18; Doc 2 §6.2, §6.4, §15): the minimum
 * review per level before publication, or the Super Admin's exception; a badge that says
 * only what was recorded; stages beside `_status`, with «under revision» shown to readers.
 */

const PASSWORD = 'int-Local-Only-Pass-1!'
const tag = `stage-${Date.now()}`
const { next: nextCode, issued } = codeMaker()

let payload: Payload
let ready: Publishable
let superAdmin: User
let editor: User
let reviewer: User
let field: ClassificationNode

const verified = (user: User) => ({ ...user, _strategy: 'totp' }) as User
const as = (user: User) => ({ user: verified(user), overrideAccess: false as const })

const rejectsOn = (promise: Promise<unknown>, path: string) =>
  expect(promise).rejects.toMatchObject({ data: { errors: [expect.objectContaining({ path })] } })

const day = '2026-11-01T12:00:00Z'
const review = (kind: string, reviewerName = `مراجع ${kind}`) => ({
  kind,
  reviewerName,
  completedAt: day,
})

let seq = 0
const draft = (data: Partial<Article> = {}, user = editor) =>
  payload.create({
    collection: 'articles',
    data: {
      titleAr: `مقالة ${tag} ${++seq}`,
      primaryNode: field.id,
      level: 'C',
      summary: ready.summary,
      authors: ready.authors,
      references: ready.references,
      disclosures: ready.disclosures,
      relations: ready.relations,
      primaryDossier: ready.primaryDossier,
      ...data,
    } as Article,
    draft: true,
    ...as(user),
  })

const save = (id: number, data: Partial<Article>, user = editor, asDraft = true) =>
  payload.update({ collection: 'articles', id, data, draft: asDraft, ...as(user) })

const publish = (id: number, data: Partial<Article> = {}, user = editor) =>
  payload.update({
    collection: 'articles',
    id,
    data: { checklist: SIGNED_CHECKLIST, ...data, _status: 'published' },
    ...as(user),
  })

const live = (id: number) =>
  payload.findByID({ collection: 'articles', id, depth: 0, overrideAccess: false })

describe('Editorial stages and declared review', () => {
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

  describe('the review minimum before publication (table 7)', () => {
    it('C: scientific editing and an independent internal review', async () => {
      const a = await draft()
      await rejectsOn(publish(a.id), 'reviews')
      await rejectsOn(
        publish(a.id, { reviews: [review('editorial')] as Article['reviews'] }),
        'reviews',
      )
      const done = await publish(a.id, { reviews: REVIEWED_C as Article['reviews'] })
      expect(done).toMatchObject({
        _status: 'published',
        stage: 'published',
        reviewLevel: 'editorial',
      })
    })

    it('A: an external peer review; a specialist’s is not enough', async () => {
      const a = await draft({ level: 'A' })
      const specialist = [review('editorial'), review('specialist')] as Article['reviews']
      await rejectsOn(publish(a.id, { reviews: specialist }), 'reviews')
      const done = await publish(a.id, {
        reviews: [...specialist!, review('external')] as Article['reviews'],
      })
      expect(done.reviewLevel).toBe('external')
    })

    it('B: a specialist review, internal or external', async () => {
      const b = await draft({ level: 'B' })
      const done = await publish(b.id, {
        reviews: [review('editorial'), review('specialist')] as Article['reviews'],
      })
      expect(done.reviewLevel).toBe('specialist')
    })

    it('D: two terminology checks by two different people', async () => {
      const d = await draft({ level: 'D' })
      await rejectsOn(
        publish(d.id, {
          reviews: [
            review('terminology', 'فلان'),
            review('terminology', ' فلان '),
          ] as Article['reviews'],
        }),
        'reviews',
      )
      const done = await publish(d.id, {
        reviews: [
          { kind: 'terminology', reviewer: editor.id, completedAt: day },
          review('terminology', 'فلان'),
        ] as Article['reviews'],
      })
      expect(done.reviewLevel).toBe('terminology')
    })

    it('names each reviewer and keeps who recorded the review', async () => {
      const a = await draft()
      await rejectsOn(
        save(a.id, { reviews: [{ kind: 'editorial', completedAt: day }] as Article['reviews'] }),
        'reviews.0.reviewer',
      )
      const saved = await save(a.id, { reviews: REVIEWED_C as Article['reviews'] })
      expect(saved.reviews?.map((r) => relationId(r.recordedBy ?? null))).toEqual([
        editor.id,
        editor.id,
      ])
    })

    it('credits a review changed in substance to whoever changed it', async () => {
      const a = await draft()
      const first = await save(a.id, { reviews: REVIEWED_C as Article['reviews'] }, superAdmin)
      const rows = first.reviews!.map((r) => ({
        ...r,
        recordedBy: relationId(r.recordedBy ?? null),
      }))
      const edited = await save(a.id, {
        reviews: [
          rows[0],
          { ...rows[1], kind: 'external', reviewerName: 'محكّم' },
        ] as Article['reviews'],
      })
      expect(edited.reviews?.map((r) => relationId(r.recordedBy ?? null))).toEqual([
        superAdmin.id,
        editor.id,
      ])
    })

    it('keeps records, exception and stage when a reviewer restores an older version', async () => {
      const a = await publish(
        (await draft({ reviews: [review('editorial')] as Article['reviews'] })).id,
        { reviews: REVIEWED_C as Article['reviews'] },
      )
      const { docs } = await payload.findVersions({
        collection: 'articles',
        where: { parent: { equals: a.id } },
        sort: 'updatedAt',
        limit: 1,
        depth: 0,
        overrideAccess: true,
      })
      await save(
        a.id,
        { reviewException: { granted: true, reason: 'سبب' } } as Partial<Article>,
        superAdmin,
      )
      await save(a.id, { stage: 'underRevision' })
      await restoreVersionOperation({
        collection: payload.collections.articles,
        id: docs[0].id,
        draft: true,
        depth: 0,
        overrideAccess: false,
        req: await createLocalReq({ user: verified(reviewer) }, payload),
      })
      const after = await payload.findByID({
        collection: 'articles',
        id: a.id,
        draft: true,
        overrideAccess: true,
      })
      expect(after.reviews).toHaveLength(2)
      expect(after.reviewException?.granted).toBe(true)
      expect(after.stage).toBe('underRevision')
      expect((await live(a.id)).stage).toBe('underRevision')
    })
  })

  describe('the declared review (§15)', () => {
    it('is worked out from the records alone, whatever a caller sends', async () => {
      const a = await draft({ reviewLevel: 'external' } as Partial<Article>)
      expect(a.reviewLevel).toBe('none')
      const forged = await save(a.id, { reviewLevel: 'external' } as Partial<Article>, superAdmin)
      expect(forged.reviewLevel).toBe('none')
    })

    it('keeps the records from readers and reviewers, and a reviewer’s save keeps them', async () => {
      const a = await publish((await draft({ reviews: REVIEWED_C as Article['reviews'] })).id)
      const seen = await live(a.id)
      expect(seen.reviewLevel).toBe('editorial')
      expect(seen.reviews ?? []).toEqual([])
      expect(seen.reviewException?.reason ?? null).toBeNull()

      const theirs = await payload.findByID({ collection: 'articles', id: a.id, ...as(reviewer) })
      expect(theirs.reviews ?? []).toEqual([])
      await save(a.id, { summary: 'تعديل المراجع', reviews: [] }, reviewer)
      const after = await payload.findByID({
        collection: 'articles',
        id: a.id,
        draft: true,
        overrideAccess: true,
      })
      expect(after.reviews).toHaveLength(2)
      expect(after.summary).toBe('تعديل المراجع')
    })
  })

  describe('exceptions (§15.5)', () => {
    it('only the Super Admin grants one, with a reason; the page still says what was recorded', async () => {
      const a = await draft({ reviews: [review('editorial')] as Article['reviews'] })
      const exception = { granted: true, reason: 'مادة إطلاق ضرورية' }

      // An editor's attempt is dropped: the minimum still applies.
      await save(a.id, { reviewException: exception } as Partial<Article>)
      await rejectsOn(publish(a.id), 'reviews')

      await rejectsOn(
        save(
          a.id,
          { reviewException: { granted: true, reason: ' ' } } as Partial<Article>,
          superAdmin,
        ),
        'reviewException.reason',
      )
      const granted = await save(
        a.id,
        { reviewException: exception } as Partial<Article>,
        superAdmin,
      )
      expect(relationId(granted.reviewException?.grantedBy ?? null)).toBe(superAdmin.id)
      expect(granted.reviewException?.grantedAt).toBeTruthy()

      const done = await publish(a.id)
      expect(done).toMatchObject({ _status: 'published', reviewLevel: 'editorial' })
    })
  })

  describe('stages (table 8)', () => {
    it('moves through the stages before publication; approved needs the minimum review', async () => {
      const a = await draft()
      expect(a.stage).toBe('draft')
      expect((await save(a.id, { stage: 'editing' })).stage).toBe('editing')
      expect((await save(a.id, { stage: 'peerReview' })).stage).toBe('peerReview')
      await rejectsOn(save(a.id, { stage: 'approved' }), 'stage')
      await rejectsOn(save(a.id, { stage: 'underRevision' }), 'stage')
      const approved = await save(a.id, {
        stage: 'approved',
        reviews: REVIEWED_C as Article['reviews'],
      })
      expect(approved.stage).toBe('approved')
      expect((await publish(a.id)).stage).toBe('published')
    })

    it('shows readers an article under revision until the revision is published', async () => {
      const a = await publish((await draft({ reviews: REVIEWED_C as Article['reviews'] })).id)
      await rejectsOn(save(a.id, { stage: 'editing' }), 'stage')
      await rejectsOn(save(a.id, { stage: 'withdrawn' }), 'stage')

      await save(a.id, { stage: 'underRevision', summary: 'تصحيح جوهري' })
      const seen = await live(a.id)
      expect(seen.stage).toBe('underRevision')
      expect(seen.summary).not.toBe('تصحيح جوهري')

      // Called off: back to published.
      await save(a.id, { stage: 'published' })
      expect((await live(a.id)).stage).toBe('published')

      await save(a.id, { stage: 'underRevision' })
      await publish(a.id)
      expect(await live(a.id)).toMatchObject({ stage: 'published', summary: 'تصحيح جوهري' })
    })

    it('is the editors’ to set, not reviewers’', async () => {
      const a = await draft({}, reviewer)
      const saved = await save(a.id, { stage: 'peerReview' }, reviewer)
      expect(saved.stage).toBe('draft')
    })
  })
})

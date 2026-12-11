import {
  createLocalReq,
  getPayload,
  type Payload,
  type PayloadRequest,
  type RequiredDataFromCollectionSlug,
} from 'payload'
import sharp from 'sharp'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'

import { relationId } from '@/access/roles'
import { CHECKLISTS_SLUG } from '@/collections/ArticleChecklists'
import { quality } from '@/dashboard/data'
import type { AutoResult } from '@/editorial/checklist'
import { checklistEndpoint } from '@/endpoints/articleChecklist'
import config from '@/payload.config'
import type { Article, ClassificationNode, Media, User } from '@/payload-types'

import { publishable, type Publishable, SIGNED_CHECKLIST } from '../helpers/checklist'
import { cleanupTree, codeMaker } from '../helpers/tree'

/*
 * The pre-publication quality checklist (P2-21; Doc 2 §13.1, Appendix A): sixteen items,
 * checked by the server or attested by the editor, signed by the scientific editor, needed
 * for every published version and kept with it.
 */

const PASSWORD = 'int-Local-Only-Pass-1!'
const tag = `checklist-${Date.now()}`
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

const UNSIGNED = { ...SIGNED_CHECKLIST, signed: false }

let seq = 0
/** A draft with everything but what a test leaves out; unsigned unless it says so. */
const draft = (data: Partial<Article> = {}, user = editor) =>
  payload.create({
    collection: 'articles',
    data: {
      titleAr: `مقالة ${tag} ${++seq}`,
      primaryNode: field.id,
      ...ready,
      checklist: UNSIGNED,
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
    data: { ...data, _status: 'published' },
    ...as(user),
  })

const records = (articleId: number) =>
  payload.find({
    collection: CHECKLISTS_SLUG,
    where: { article: { equals: articleId } },
    sort: 'createdAt',
    depth: 0,
    overrideAccess: true,
  })

const t = (text: string) => ({ type: 'text', text, format: 0, version: 1 })
const p = (...children: object[]) => ({ type: 'paragraph', version: 1, children })
const linkTo = (id: number) =>
  ({
    root: {
      type: 'root',
      version: 1,
      children: [
        p(t('انظر '), {
          type: 'link',
          version: 3,
          fields: {
            linkType: 'internal',
            newTab: false,
            doc: { relationTo: 'articles', value: id },
          },
          children: [t('المقالة')],
        }),
      ],
    },
  }) as unknown as Article['body']

const image = async () => {
  const png = await sharp({ create: { width: 16, height: 16, channels: 3, background: '#335' } })
    .png()
    .toBuffer()
  return payload.create({
    collection: 'media',
    data: { alt: `صورة ${tag}`, credit: 'موسوعة مُواكب', license: 'own' } as Media,
    file: { data: png, mimetype: 'image/png', name: `${tag}-${++seq}.png`, size: png.length },
    overrideAccess: true,
  })
}

/** The endpoint's answer for a user, as the admin panel asks it. */
const checks = async (id: number, user: User) => {
  const req = (await createLocalReq({ user: verified(user) as never }, payload)) as PayloadRequest
  req.routeParams = { id: String(id) }
  const res = await checklistEndpoint.handler(req)
  return { status: res.status, items: ((await res.json()) as { items?: AutoResult[] }).items }
}

describe('Quality checklist', () => {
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
    // Hard deleting an article takes its checklists with it.
    await payload.delete({
      collection: 'articles',
      where: { titleAr: { like: tag } },
      overrideAccess: true,
    })
    await payload.delete({
      collection: 'media',
      where: { alt: { like: tag } },
      overrideAccess: true,
    })
    await cleanupTree(payload, { tag, codes: issued })
    await payload.delete({
      collection: 'users',
      where: { email: { like: tag } },
      overrideAccess: true,
    })
  })

  describe('the server’s items', () => {
    it('publishes nothing until every item is met and the list signed', async () => {
      const a = await draft({ summary: '', references: [] })
      await rejectsOn(publish(a.id), 'checklist')
      await expect(publish(a.id)).rejects.toMatchObject({
        data: { errors: [{ message: expect.stringContaining('١٦') }] },
      })

      const { items } = await checks(a.id, editor)
      const failing = items!.filter((r) => !r.ok).map((r) => r.item)
      expect(failing).toEqual(['minReferences', 'metadata'])
      expect(items!.find((r) => r.item === 'metadata')).toMatchObject({ missing: ['summary'] })

      await save(a.id, {
        summary: 'موجز',
        references: ready.references,
        checklist: SIGNED_CHECKLIST,
      })
      expect((await checks(a.id, editor)).items!.every((r) => r.ok)).toBe(true)
      expect((await publish(a.id))._status).toBe('published')
    })

    it('needs the level’s minimum references and tier rule', async () => {
      const a = await draft({ references: ready.references.slice(0, 2) })
      await save(a.id, { checklist: SIGNED_CHECKLIST })
      await rejectsOn(publish(a.id), 'checklist')
      const refs = (await checks(a.id, editor)).items!.find((r) => r.item === 'minReferences')
      expect(refs).toMatchObject({ ok: false, count: 2, min: 3 })
      expect((await publish(a.id, { references: ready.references.slice(0, 3) }))._status).toBe(
        'published',
      )
    })

    it('needs every image approved, and internal links to articles readers can see', async () => {
      const target = await draft()
      const lead = await image()
      const a = await draft({ leadMedia: lead.id, body: linkTo(target.id) })
      await save(a.id, { checklist: SIGNED_CHECKLIST })
      await payload.update({
        collection: 'media',
        id: lead.id,
        data: { status: 'pending' },
        overrideAccess: true,
      })
      await rejectsOn(publish(a.id), 'checklist')
      const { items } = await checks(a.id, editor)
      expect(items!.filter((r) => !r.ok)).toMatchObject([
        { item: 'media', incomplete: 1 },
        { item: 'links', unpublished: 1 },
      ])

      await payload.update({
        collection: 'media',
        id: lead.id,
        data: { status: 'approved' },
        overrideAccess: true,
      })
      await publish(target.id, { checklist: SIGNED_CHECKLIST })
      expect((await publish(a.id))._status).toBe('published')
    })

    it('answers the panel for staff, past 2FA, and nobody else', async () => {
      const a = await draft()
      expect((await checks(a.id, reviewer)).status).toBe(200)
      expect((await checks(999_999_999, editor)).status).toBe(404)
      const unverified = (await createLocalReq(
        { user: { ...editor, _strategy: 'local-jwt' } as never },
        payload,
      )) as PayloadRequest
      unverified.routeParams = { id: String(a.id) }
      expect((await checklistEndpoint.handler(unverified)).status).toBe(403)
      const req = await createLocalReq({}, payload)
      req.routeParams = { id: String(a.id) }
      expect((await checklistEndpoint.handler(req)).status).toBe(403)
    })
  })

  describe('the editor’s attestations and signature', () => {
    it('are the editors’: a reviewer can neither attest nor sign', async () => {
      const a = await draft({}, reviewer)
      const saved = await save(a.id, { checklist: SIGNED_CHECKLIST }, reviewer)
      expect(saved.checklist).toMatchObject({ definition: false, signed: false })
    })

    it('signs only a complete list, stamped by the server', async () => {
      const a = await draft({ checklist: { ...UNSIGNED, originality: false } })
      await rejectsOn(
        save(a.id, { checklist: { ...SIGNED_CHECKLIST, originality: false } }),
        'checklist.signed',
      )
      const signed = await save(a.id, {
        checklist: {
          ...SIGNED_CHECKLIST,
          signedBy: superAdmin.id,
          signedAt: '2020-01-01T00:00:00Z',
        },
      })
      expect(relationId(signed.checklist?.signedBy ?? null)).toBe(editor.id)
      expect(signed.checklist?.signedAt?.slice(0, 4)).toBe(String(new Date().getUTCFullYear()))

      // Another save keeps the signature; withdrawing an attestation withdraws it.
      const again = await save(a.id, { summary: 'موجز آخر' }, superAdmin)
      expect(relationId(again.checklist?.signedBy ?? null)).toBe(editor.id)
      const withdrawn = await save(a.id, { checklist: { ...SIGNED_CHECKLIST, language: false } })
      expect(withdrawn.checklist).toMatchObject({ signed: false, signedBy: null, signedAt: null })
    })
  })

  describe('the record', () => {
    it('keeps each signed version, and asks a new signature for the next', async () => {
      const a = await draft({ checklist: SIGNED_CHECKLIST })
      const live = await publish(a.id)
      expect(live.checklist).toMatchObject({ signed: false, definition: true })

      const first = (await records(a.id)).docs
      expect(first).toHaveLength(1)
      expect(first[0]).toMatchObject({ version: '1.0' })
      expect(relationId(first[0].signedBy ?? null)).toBe(editor.id)
      expect(first[0].items).toHaveLength(16)
      expect(first[0].items?.find((i) => i.item === 'links')?.method).toBe('both')

      // A correction is a new version: it needs a new signature.
      await rejectsOn(publish(a.id, { summary: 'تصحيح' }), 'checklist')
      await publish(a.id, { summary: 'تصحيح', checklist: { signed: true } })
      expect((await records(a.id)).docs.map((r) => r.version)).toEqual(['1.0', '1.1'])
    })

    it('is not needed to archive, and nobody writes one through the API', async () => {
      const a = await draft({ checklist: SIGNED_CHECKLIST })
      await publish(a.id)
      const archived = await save(a.id, { archived: true }, editor, false)
      expect(archived.archived).toBe(true)
      expect((await records(a.id)).totalDocs).toBe(1)

      const record = (await records(a.id)).docs[0]
      await expect(
        payload.create({
          collection: CHECKLISTS_SLUG,
          data: { article: a.id, version: '9.0' },
          ...as(superAdmin),
        }),
      ).rejects.toThrow()
      await expect(
        payload.update({
          collection: CHECKLISTS_SLUG,
          id: record.id,
          data: { version: '9.0' },
          ...as(superAdmin),
        }),
      ).rejects.toThrow()
      await expect(
        payload.delete({ collection: CHECKLISTS_SLUG, id: record.id, ...as(superAdmin) }),
      ).rejects.toThrow()
      // Staff read them; visitors don't.
      expect(
        (await payload.count({ collection: CHECKLISTS_SLUG, ...as(reviewer) })).totalDocs,
      ).toBeGreaterThan(0)
      await expect(
        payload.count({ collection: CHECKLISTS_SLUG, overrideAccess: false }),
      ).rejects.toThrow()
    })

    it('fills the dashboard’s «checklist passed» row with the current versions', async () => {
      const req = await createLocalReq({ user: verified(editor) as never }, payload)
      const before = (await quality(req))!.checklist
      const a = await draft({ checklist: SIGNED_CHECKLIST })
      await publish(a.id)
      const after = (await quality(req))!.checklist
      expect(after.of - before.of).toBe(1)
      expect(after.met - before.met).toBe(1)
    })
  })
})

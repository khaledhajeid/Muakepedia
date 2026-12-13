import {
  createLocalReq,
  getPayload,
  type Payload,
  type PayloadRequest,
  type RequiredDataFromCollectionSlug,
} from 'payload'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'

import { relationId } from '@/access/roles'
import { quality } from '@/dashboard/data'
import { checkArticle } from '@/editorial/loadChecklist'
import { STANDARDS_SLUG } from '@/editorial/standards'
import config from '@/payload.config'
import type { Article, ClassificationNode, User } from '@/payload-types'

import { publishable, type Publishable, SIGNED_CHECKLIST } from '../helpers/checklist'
import { cleanupTree, codeMaker } from '../helpers/tree'

/*
 * Article relations (P2-24; Doc 1 assumption 6, Doc 2 §10, Appendix A item 13): upward,
 * downward and associative links an article records with its versions, read from both
 * ends, needed for publication and measured on the dashboard.
 */

const PASSWORD = 'int-Local-Only-Pass-1!'
const tag = `relations-${Date.now()}`
const { next: nextCode, issued } = codeMaker()

let payload: Payload
let ready: Publishable
let editor: User
let field: ClassificationNode

const verified = (user: User) => ({ ...user, _strategy: 'totp' }) as User
const as = (user: User) => ({ user: verified(user), overrideAccess: false as const })

const rejectsWith = (promise: Promise<unknown>, message: string) =>
  expect(promise).rejects.toMatchObject({
    data: { errors: [expect.objectContaining({ message })] },
  })

type Rel = { article: number; type: 'broader' | 'narrower' | 'related' }

let seq = 0
const draft = (data: Partial<Article> = {}) =>
  payload.create({
    collection: 'articles',
    data: {
      titleAr: `مقالة ${tag} ${++seq}`,
      primaryNode: field.id,
      ...ready,
      relations: [],
      ...data,
    } as Article,
    draft: true,
    ...as(editor),
  })

const save = (id: number, data: Partial<Article>) =>
  payload.update({ collection: 'articles', id, data, draft: true, ...as(editor) })

const publish = (id: number, data: Partial<Article> = {}) =>
  payload.update({
    collection: 'articles',
    id,
    data: { ...data, _status: 'published' },
    ...as(editor),
  })

/** A published article under the shared upper draft, with any links of its own. */
const live = async (relations: Rel[] = []) => {
  const a = await draft()
  return publish(a.id, { relations: [...ready.relations, ...relations] })
}

const linksItem = async (id: number) => {
  const doc = await payload.findByID({
    collection: 'articles',
    id,
    draft: true,
    depth: 0,
    overrideAccess: true,
  })
  const req = (await createLocalReq({}, payload)) as PayloadRequest
  return (await checkArticle(req, doc)).find((r) => r.item === 'links')
}

const errors = {
  self: 'لا تُربط المقالة بنفسها.',
  duplicate: 'المقالة مذكورة أكثر من مرة. اجمع العلاقة في سطر واحد.',
  closed: 'لا تُضاف علاقة بمقالة مؤرشفة أو مسحوبة.',
  cycle: 'تجعل هذه العلاقات المقالة أعلى من نفسها عبر سلسلة من العلاقات الصاعدة.',
}

describe('Article relations', () => {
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
      } as User,
      overrideAccess: true,
    })
  })

  afterAll(async () => {
    await payload.updateGlobal({
      slug: STANDARDS_SLUG,
      data: { minRelations: null },
      overrideAccess: true,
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

  it('needs an upper or lower article to publish (item 13)', async () => {
    const a = await draft()
    await expect(publish(a.id)).rejects.toMatchObject({
      data: { errors: [expect.objectContaining({ path: 'checklist' })] },
    })
    expect(await linksItem(a.id)).toMatchObject({ ok: false, hierarchy: false, relations: 0 })

    // An associative link alone does not place it.
    const other = await live()
    await save(a.id, { relations: [{ article: other.id, type: 'related' }] })
    expect(await linksItem(a.id)).toMatchObject({ ok: false, hierarchy: false, relations: 1 })

    const published = await publish(a.id, {
      relations: [
        { article: other.id, type: 'related' },
        { article: ready.relations[0].article, type: 'broader' },
      ],
    })
    expect(published._status).toBe('published')
  })

  it('counts a link a published article makes to this one, read from this end', async () => {
    const upper = await draft()
    expect(await linksItem(upper.id)).toMatchObject({ hierarchy: false })
    // A published article lists `upper` as its broader article: `upper` is placed above it.
    await live([{ article: upper.id, type: 'broader' }])
    expect(await linksItem(upper.id)).toMatchObject({ ok: true, hierarchy: true, relations: 1 })
    expect((await publish(upper.id))._status).toBe('published')
  })

  it('applies the standards’ minimum links', async () => {
    const [x, y] = [await live(), await live()]
    await payload.updateGlobal({
      slug: STANDARDS_SLUG,
      data: { minRelations: 3 },
      overrideAccess: true,
    })
    try {
      const a = await draft({ relations: [...ready.relations, { article: x.id, type: 'related' }] })
      expect(await linksItem(a.id)).toMatchObject({ ok: false, relations: 2, minRelations: 3 })
      await expect(publish(a.id)).rejects.toBeTruthy()
      await save(a.id, {
        relations: [
          ...ready.relations,
          { article: x.id, type: 'related' },
          { article: y.id, type: 'related' },
        ],
      })
      expect((await publish(a.id))._status).toBe('published')
    } finally {
      await payload.updateGlobal({
        slug: STANDARDS_SLUG,
        data: { minRelations: null },
        overrideAccess: true,
      })
    }
  })

  it('refuses a link to itself, a repeated article and a new link to an archived one', async () => {
    const a = await draft()
    await rejectsWith(save(a.id, { relations: [{ article: a.id, type: 'related' }] }), errors.self)
    const b = await live()
    await rejectsWith(
      save(a.id, {
        relations: [
          { article: b.id, type: 'related' },
          { article: b.id, type: 'broader' },
        ],
      }),
      errors.duplicate,
    )
    const gone = await live()
    await payload.update({
      collection: 'articles',
      id: gone.id,
      data: { archived: true },
      overrideAccess: true,
    })
    await rejectsWith(
      save(a.id, { relations: [{ article: gone.id, type: 'related' }] }),
      errors.closed,
    )
  })

  it('drops other articles’ links to a deleted article, so they still publish', async () => {
    const target = await live()
    const a = await live([{ article: target.id, type: 'related' }])
    await payload.delete({ collection: 'articles', id: target.id, overrideAccess: true })
    const again = await publish(a.id, { checklist: SIGNED_CHECKLIST })
    expect(again.relations?.map((r) => relationId(r.article))).not.toContain(target.id)
  })

  it('refuses a type that contradicts the other article', async () => {
    const b = await live()
    // `c` (published) says b is its broader article: b may list c only as narrower.
    const c = await live([{ article: b.id, type: 'broader' }])
    await expect(
      payload.update({
        collection: 'articles',
        id: b.id,
        data: { relations: [...ready.relations, { article: c.id, type: 'broader' }] },
        draft: true,
        ...as(editor),
      }),
    ).rejects.toMatchObject({
      data: { errors: [expect.objectContaining({ path: 'relations.1.article' })] },
    })
    const ok = await payload.update({
      collection: 'articles',
      id: b.id,
      data: { relations: [...ready.relations, { article: c.id, type: 'narrower' }] },
      draft: true,
      ...as(editor),
    })
    expect(ok.relations).toHaveLength(2)
  })

  it('refuses a circle of upward links', async () => {
    const top = await live()
    const mid = await live([{ article: top.id, type: 'broader' }])
    const low = await live([{ article: mid.id, type: 'broader' }])
    await rejectsWith(
      save(top.id, { relations: [{ article: low.id, type: 'broader' }] }),
      errors.cycle,
    )
    expect((await save(top.id, { relations: [{ article: low.id, type: 'related' }] })).id).toBe(
      top.id,
    )
  })

  it('keeps links with the version: a draft’s links wait for its publication', async () => {
    const a = await live()
    const b = await live()
    await save(a.id, { relations: [...ready.relations, { article: b.id, type: 'related' }] })
    const liveRow = await payload.findByID({
      collection: 'articles',
      id: a.id,
      depth: 0,
      overrideAccess: true,
    })
    expect(liveRow.relations).toHaveLength(1)
    // b sees nothing from a until a's draft is published.
    expect(await linksItem(b.id)).toMatchObject({ relations: 1 })
    // Each version is signed for (P2-21).
    await publish(a.id, { checklist: SIGNED_CHECKLIST })
    expect(await linksItem(b.id)).toMatchObject({ relations: 2 })
  })

  it('shows readers links between published articles only', async () => {
    const a = await live()
    const anon = await payload.find({
      collection: 'articles',
      where: { 'relations.article': { equals: ready.relations[0].article } },
      depth: 1,
      overrideAccess: false,
    })
    expect(anon.docs.map((d) => d.id)).toContain(a.id)
    const mine = anon.docs.find((d) => d.id === a.id)!
    // The upper article is a draft: readers get its id, never its content.
    expect(typeof mine.relations?.[0]?.article).toBe('number')
  })

  it('fills the dashboard’s minimum semantic links row', async () => {
    const q = await quality(
      (await createLocalReq({ user: verified(editor) as never }, payload)) as PayloadRequest,
    )
    expect(q?.links.of).toBeGreaterThan(0)
    expect(q!.links.met).toBeLessThanOrEqual(q!.links.of)
  })
})

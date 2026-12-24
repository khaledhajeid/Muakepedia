import { getPayload, type Payload, type RequiredDataFromCollectionSlug } from 'payload'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'

import { resolveArticleCode, resolveArticleSlug } from '@/lib/redirects'
import { loadTombstoneByCode, loadTombstoneBySlug } from '@/lib/tombstone'
import config from '@/payload.config'
import type { Article, ClassificationNode, User } from '@/payload-types'

import { cleanupTree, codeMaker } from '../helpers/tree'
import { publishable, type Publishable, SIGNED_CHECKLIST } from '../helpers/checklist'

/*
 * The archived-article tombstone (P3-19): what an archived article's addresses show, from
 * its slug (current or old) and its code, against the real database. Never for a live
 * article or one that was never public.
 */

const PASSWORD = 'int-Local-Only-Pass-1!'
const tag = `tombstone-${Date.now()}`
const { next: nextCode, issued } = codeMaker()

let payload: Payload
let ready: Publishable
let editor: User
let domain: ClassificationNode
let field: ClassificationNode

const verified = (user: User) => ({ ...user, _strategy: 'totp' }) as User
const as = (user: User) => ({ user: verified(user), overrideAccess: false as const })

let nameSeq = 0
const node = (data: Partial<ClassificationNode>) =>
  payload.create({
    collection: 'classification-nodes',
    data: {
      code: nextCode(),
      nameAr: `مدخل ${tag} ${++nameSeq}`,
      nameEn: `Node ${tag} ${nameSeq}`,
      status: 'approved',
      ...(data.level !== 'L1' && { parentRelationType: 'genusSpecies' as const }),
      ...data,
    } as RequiredDataFromCollectionSlug<'classification-nodes'>,
    overrideAccess: true,
  })

let titleSeq = 0
const article = (data: Partial<Article> = {}) =>
  payload.create({
    collection: 'articles',
    data: {
      titleAr: `مقالة ${tag} ${++titleSeq}`,
      primaryNode: field.id,
      ...ready,
      _status: 'published',
      ...data,
    } as Article,
    ...as(editor),
  })

const edit = (id: number, data: Partial<Article>) =>
  payload.update({
    collection: 'articles',
    id,
    data: { checklist: SIGNED_CHECKLIST, ...data },
    ...as(editor),
  })

describe('Archived-article tombstone', () => {
  beforeAll(async () => {
    payload = await getPayload({ config: await config })
    ready = await publishable(payload)
    domain = await node({ level: 'L1' })
    field = await node({ level: 'L2', parent: domain.id })
    editor = await payload.create({
      collection: 'users',
      data: {
        email: `${tag}-editor@example.test`,
        password: PASSWORD,
        role: 'editor',
        scopeNodes: [domain.id],
      } as User,
      overrideAccess: true,
    })
  })

  afterAll(async () => {
    await payload.delete({
      collection: 'redirects',
      where: { from: { like: tag } },
      overrideAccess: true,
    })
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

  it("shows an archived article's title, code and node from its slug, old slug and code", async () => {
    const a = await article({ slug: `قديم-${tag}` })
    await edit(a.id, { slug: `جديد-${tag}` })
    const archived = await edit(a.id, { archived: true })
    const expected = {
      titleAr: archived.titleAr,
      code: archived.code,
      node: { code: field.code, nameAr: field.nameAr },
    }

    expect(await resolveArticleSlug(payload, `جديد-${tag}`)).toEqual({ kind: 'gone' })
    expect(await resolveArticleSlug(payload, `قديم-${tag}`)).toEqual({ kind: 'gone' })
    expect(await loadTombstoneBySlug(payload, `جديد-${tag}`)).toEqual(expected)
    // Percent-encoded, as browsers send it, and by the slug it had before.
    expect(await loadTombstoneBySlug(payload, encodeURIComponent(`جديد-${tag}`))).toEqual(expected)
    expect(await loadTombstoneBySlug(payload, `قديم-${tag}`)).toEqual(expected)

    expect(await resolveArticleCode(payload, archived.code!)).toEqual({ kind: 'gone' })
    expect(await loadTombstoneByCode(payload, archived.code!)).toEqual(expected)
    expect(await loadTombstoneByCode(payload, archived.code!.toLowerCase())).toEqual(expected)
  })

  it('has none for a live article, a draft, or anything that is not a code', async () => {
    const live = await article()
    expect(await loadTombstoneBySlug(payload, live.slug!)).toBeNull()
    expect(await loadTombstoneByCode(payload, live.code!)).toBeNull()

    // Never public: no tombstone, so its title stays staff's.
    const draft = await payload.create({
      collection: 'articles',
      data: {
        titleAr: `مسودة ${tag} ${++titleSeq}`,
        primaryNode: field.id,
        slug: `مسودة-${tag}`,
      } as Article,
      draft: true,
      ...as(editor),
    })
    await payload.update({
      collection: 'articles',
      id: draft.id,
      data: { archived: true },
      draft: true,
      overrideAccess: true,
    })
    expect(await loadTombstoneBySlug(payload, `مسودة-${tag}`)).toBeNull()
    if (draft.code) expect(await loadTombstoneByCode(payload, draft.code)).toBeNull()

    for (const code of ['', 'MAA-', 'MAA-12', 'MAK-SCI', '1 OR 1=1', '%E0%A4%A'])
      expect(await loadTombstoneByCode(payload, code)).toBeNull()
    expect(await loadTombstoneBySlug(payload, '%E0%A4%A')).toBeNull()
    expect(await loadTombstoneBySlug(payload, `لا-شيء-${tag}`)).toBeNull()
  })
})

import { getPayload, type Payload, type RequiredDataFromCollectionSlug } from 'payload'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'

import { loadHome } from '@/lib/home'
import config from '@/payload.config'
import type { Article, ClassificationNode, User } from '@/payload-types'

import { publishable, type Publishable } from '../helpers/checklist'
import { cleanupTree, codeMaker } from '../helpers/tree'

/*
 * The home page's data (P3-02): the tree's approved domains, featured articles (order,
 * end date) and the latest ones, all as a visitor sees them.
 */

const PASSWORD = 'int-Local-Only-Pass-1!'
const tag = `home-${Date.now()}`
const { next: nextCode, issued } = codeMaker()

let payload: Payload
let ready: Publishable
let editor: User
let domain: ClassificationNode
let proposed: ClassificationNode
let field: ClassificationNode

const as = (user: User) => ({
  user: { ...user, _strategy: 'totp' } as User,
  overrideAccess: false as const,
})

let seq = 0
const article = (data: Partial<Article> = {}, status: 'published' | 'draft' = 'published') =>
  payload.create({
    collection: 'articles',
    data: {
      titleAr: `مقالة ${tag} ${++seq}`,
      primaryNode: field.id,
      ...ready,
      _status: status,
      ...data,
    } as Article,
    ...(status === 'draft' ? { draft: true } : {}),
    ...as(editor),
  })

const node = (data: Partial<ClassificationNode>) =>
  payload.create({
    collection: 'classification-nodes',
    data: {
      code: nextCode(),
      nameEn: `Node ${tag}`,
      status: 'approved',
      ...data,
    } as RequiredDataFromCollectionSlug<'classification-nodes'>,
    overrideAccess: true,
  })

describe('Home page data', () => {
  beforeAll(async () => {
    payload = await getPayload({ config: await config })
    ready = await publishable(payload)
    domain = await node({ nameAr: `مجال ${tag}`, level: 'L1' })
    proposed = await node({ nameAr: `مجال مقترح ${tag}`, level: 'L1', status: 'proposed' })
    field = await node({
      nameAr: `حقل ${tag}`,
      level: 'L2',
      parent: domain.id,
      parentRelationType: 'genusSpecies',
    } as Partial<ClassificationNode>)
    editor = await payload.create({
      collection: 'users',
      data: {
        email: `${tag}-editor@example.test`,
        password: PASSWORD,
        role: 'editor',
        scopeNodes: [domain.id],
      },
      overrideAccess: true,
    })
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

  it('lists the approved domains only', async () => {
    const home = await loadHome(payload)
    const codes = home.domains.map((d) => d.code)
    expect(codes).toContain(domain.code)
    expect(codes).not.toContain(proposed.code)
    expect(home.domains.find((d) => d.code === domain.code)?.name).toBe(`مجال ${tag}`)
    expect(home.treeVersion).toMatch(/^\d+\.\d+$/)
  })

  it('shows featured articles in order until their end date, and the rest as latest', async () => {
    const later = await article({ featured: true, featuredOrder: 2 })
    const first = await article({ featured: true, featuredOrder: 1 })
    const ended = await article({ featured: true, featuredUntil: '2020-01-01T00:00:00.000Z' })
    const plain = await article()
    const draft = await article({ featured: true }, 'draft')
    const archived = await article({ featured: true })
    await payload.update({
      collection: 'articles',
      id: archived.id,
      data: { archived: true },
      ...as(editor),
    })

    const home = await loadHome(payload)
    const featured = home.featured.map((a) => a.id)
    const latest = home.latest.map((a) => a.id)

    expect(featured.indexOf(first.id)).toBeGreaterThanOrEqual(0)
    expect(featured.indexOf(first.id)).toBeLessThan(featured.indexOf(later.id))
    for (const id of [ended.id, plain.id, draft.id, archived.id]) expect(featured).not.toContain(id)

    expect(latest).toContain(plain.id)
    expect(latest).toContain(ended.id)
    for (const id of [first.id, later.id, draft.id, archived.id]) expect(latest).not.toContain(id)

    const teaser = home.latest.find((a) => a.id === plain.id)!
    expect(teaser).toMatchObject({
      code: plain.code,
      title: plain.titleAr,
      domain: `مجال ${tag}`,
      domainCode: domain.code,
      href: `/مقالة/${plain.slug}`,
    })
    expect(teaser.publishedAt).toBeTruthy()
  })
})

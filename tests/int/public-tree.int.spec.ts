import { getPayload, type Payload, type RequiredDataFromCollectionSlug } from 'payload'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'

import { loadPublicTree } from '@/lib/publicTree'
import config from '@/payload.config'
import type { Article, ClassificationNode, User } from '@/payload-types'

import { publishable, type Publishable } from '../helpers/checklist'
import { cleanupTree, codeMaker } from '../helpers/tree'

/*
 * The public tree (P3-03): approved nodes only, nested, with public article counts over each
 * subtree.
 */

const PASSWORD = 'int-Local-Only-Pass-1!'
const tag = `ptree-${Date.now()}`
const { next: nextCode, issued } = codeMaker()

let payload: Payload
let ready: Publishable
let editor: User
let domain: ClassificationNode
let field: ClassificationNode
let hidden: ClassificationNode

const as = (user: User) => ({
  user: { ...user, _strategy: 'totp' } as User,
  overrideAccess: false as const,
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

let seq = 0
const article = (primaryNode: number, status: 'published' | 'draft' = 'published') =>
  payload.create({
    collection: 'articles',
    data: {
      titleAr: `مقالة ${tag} ${++seq}`,
      primaryNode,
      ...ready,
      _status: status,
    } as Article,
    ...(status === 'draft' ? { draft: true } : {}),
    ...as(editor),
  })

describe('Public classification tree', () => {
  beforeAll(async () => {
    payload = await getPayload({ config: await config })
    ready = await publishable(payload)
    domain = await node({ nameAr: `مجال ${tag}`, level: 'L1' })
    field = await node({
      nameAr: `حقل ${tag}`,
      level: 'L2',
      parent: domain.id,
      parentRelationType: 'genusSpecies',
    } as Partial<ClassificationNode>)
    hidden = await node({
      nameAr: `حقل مقترح ${tag}`,
      level: 'L2',
      parent: domain.id,
      parentRelationType: 'genusSpecies',
      status: 'proposed',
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

  it('shows approved nodes under public parents, with public articles counted up the tree', async () => {
    await article(field.id)
    await article(field.id)
    await article(domain.id)
    await article(field.id, 'draft')

    const { tree, nodes, version } = await loadPublicTree(payload)
    const ours = tree.find((b) => b.id === domain.id)!
    expect(ours).toBeTruthy()
    expect(ours.children.map((c) => c.id)).toEqual([field.id])
    expect(ours.count).toBe(3)
    expect(ours.children[0].count).toBe(2)

    const ids = nodes.map((n) => n.id)
    expect(ids).toContain(field.id)
    expect(ids).not.toContain(hidden.id)
    expect(version).toMatch(/^\d+\.\d+$/)
  })
})

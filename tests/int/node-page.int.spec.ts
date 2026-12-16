import { getPayload, type Payload, type RequiredDataFromCollectionSlug } from 'payload'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'

import { loadNodePage } from '@/lib/nodePage'
import config from '@/payload.config'
import type { Article, ClassificationNode, User } from '@/payload-types'

import { publishable, type Publishable } from '../helpers/checklist'
import { cleanupTree, codeMaker } from '../helpers/tree'

/*
 * A node's public page (P3-04): its card, trail, approved branches, knowledge links between
 * public nodes, and the public articles placed at it or linked to it.
 */

const PASSWORD = 'int-Local-Only-Pass-1!'
const tag = `npage-${Date.now()}`
const { next: nextCode, issued } = codeMaker()

let payload: Payload
let ready: Publishable
let editor: User
let domain: ClassificationNode
let field: ClassificationNode
let branch: ClassificationNode
let hidden: ClassificationNode
let other: ClassificationNode
let pending: ClassificationNode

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

let named = 0
const under = (parent: ClassificationNode, level: ClassificationNode['level'], extra = {}) =>
  node({
    nameAr: `عقدة ${tag} ${level} ${++named}`,
    level,
    parent: parent.id,
    parentRelationType: 'genusSpecies',
    ...extra,
  } as Partial<ClassificationNode>)

const link = (from: number, to: number, type: string, note?: string) =>
  payload.create({
    collection: 'node-relations',
    data: { from, to, type, note } as RequiredDataFromCollectionSlug<'node-relations'>,
    overrideAccess: true,
  })

let seq = 0
const article = (data: Partial<Article>, status: 'published' | 'draft' = 'published') =>
  payload.create({
    collection: 'articles',
    data: {
      titleAr: `مقالة ${tag} ${++seq}`,
      ...ready,
      ...data,
      _status: status,
    } as Article,
    ...(status === 'draft' ? { draft: true } : {}),
    ...as(editor),
  })

describe('Classification node page', () => {
  beforeAll(async () => {
    payload = await getPayload({ config: await config })
    ready = await publishable(payload)
    domain = await node({ nameAr: `مجال ${tag}`, level: 'L1' })
    field = await under(domain, 'L2', {
      definition: 'تعريف الحقل.\nسطر ثان.',
      definitionSource: 'مرجع التعريف',
      scope: 'نطاق الحقل',
      includes: [{ item: 'يدخل أ' }],
      excludes: [{ item: 'لا يدخل ب' }],
      synonymsAr: [{ name: 'مرادف' }],
      alternatesEn: [{ name: 'Alt name' }],
      sources: [{ citation: 'مصدر تصنيفي' }],
    })
    branch = await under(field, 'L3')
    hidden = await under(field, 'L3', { status: 'proposed' })
    other = await under(domain, 'L2', { nameAr: `حقل آخر ${tag}` })
    pending = await under(domain, 'L2', { status: 'proposed' })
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
    await link(field.id, other.id, 'applied', 'ملاحظة')
    await link(other.id, field.id, 'foundational')
    await link(field.id, pending.id, 'associative') // unapproved end: not shown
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

  it('shows the card, trail, approved branches and public links', async () => {
    const page = (await loadNodePage(payload, field.id))!
    expect(page.node).toMatchObject({
      code: field.code,
      archived: false,
      definition: 'تعريف الحقل.\nسطر ثان.',
      definitionSource: 'مرجع التعريف',
      scope: 'نطاق الحقل',
      includes: ['يدخل أ'],
      excludes: ['لا يدخل ب'],
      synonyms: ['مرادف'],
      alternatesEn: ['Alt name'],
      sources: ['مصدر تصنيفي'],
    })
    expect(page.trail.map((n) => n.id)).toEqual([domain.id])
    expect(page.children.map((n) => n.id)).toEqual([branch.id])
    expect(page.links.map((l) => [l.node.id, l.type, l.note])).toEqual([
      [other.id, 'applied', 'ملاحظة'],
    ])
    expect(page.linkedFrom.map((l) => [l.node.id, l.type])).toEqual([[other.id, 'foundational']])
  })

  it('lists public articles placed here, linked here, and counts the subtree', async () => {
    const here = await article({ primaryNode: field.id })
    const below = await article({ primaryNode: branch.id })
    const linked = await article({
      primaryNode: other.id,
      crossLinks: [{ node: field.id, type: 'associative' }],
    })
    await article({ primaryNode: field.id }, 'draft')

    const page = (await loadNodePage(payload, field.id))!
    expect(page.articles.map((a) => a.id)).toEqual([here.id])
    expect(page.articles[0].href).toMatch(/^\/a\/MAA-.+\/v\/1\.0$/)
    expect(page.related.map((a) => a.id)).toEqual([linked.id])
    expect(page.count).toBe(2)
    expect(page.children.find((c) => c.id === branch.id)?.count).toBe(1)
    expect(below.id).toBeTruthy()
  })

  it('has no page for a node readers cannot see', async () => {
    expect(await loadNodePage(payload, hidden.id)).toBeNull()
    expect(await loadNodePage(payload, pending.id)).toBeNull()
    expect(await loadNodePage(payload, 2_000_000_000)).toBeNull()
  })

  it('keeps an archived node’s page, out of the tree', async () => {
    await payload.update({
      collection: 'classification-nodes',
      id: other.id,
      data: { status: 'archived', changeReason: `أرشفة ${tag}` } as Partial<ClassificationNode>,
      overrideAccess: true,
    })
    const page = (await loadNodePage(payload, other.id))!
    expect(page.node.archived).toBe(true)
    expect(page.trail.map((n) => n.id)).toEqual([domain.id])
    // Links need both ends approved: the field no longer shows them.
    const fieldPage = (await loadNodePage(payload, field.id))!
    expect(fieldPage.links).toEqual([])
    expect(fieldPage.linkedFrom).toEqual([])
  })
})

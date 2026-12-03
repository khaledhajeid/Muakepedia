import { getPayload, type Payload, type RequiredDataFromCollectionSlug, type Where } from 'payload'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'

import config from '@/payload.config'
import type { ClassificationNode, NodeRelation, User } from '@/payload-types'

/*
 * NodeRelations (P1-06): typed knowledge links between nodes and their integrity rules,
 * against the real database.
 */

const PASSWORD = 'int-Local-Only-Pass-1!'
const tag = `links-${Date.now()}`
const email = (name: string) => `${tag}-${name}@example.test`

let payload: Payload
let superAdmin: User
let editor: User
let engineer: User

const verified = (user: User) => ({ ...user, _strategy: 'totp' }) as User
const as = (user: User) => ({ user: verified(user), overrideAccess: false as const })

const rejectsOn = (promise: Promise<unknown>, path: string) =>
  expect(promise).rejects.toMatchObject({
    data: { errors: [expect.objectContaining({ path })] },
  })

const letters = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ'
let seq = Math.floor(Math.random() * 26 ** 3)
const nextCode = () => {
  seq = (seq + 7919) % 26 ** 3
  return `MAK-${letters[Math.floor(seq / 676)]}${letters[Math.floor(seq / 26) % 26]}${letters[seq % 26]}`
}

let nameSeq = 0
const node = (data: Partial<ClassificationNode> & Pick<ClassificationNode, 'level'>) =>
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

const linkData = (from: number, to: number, type: NodeRelation['type']) =>
  ({ from, to, type }) as RequiredDataFromCollectionSlug<'node-relations'>

const link = (from: number, to: number, type: NodeRelation['type'], user?: User) =>
  payload.create({
    collection: 'node-relations',
    data: linkData(from, to, type),
    depth: 0,
    ...(user ? as(user) : { overrideAccess: true }),
  })

let math: ClassificationNode
let computing: ClassificationNode
let health: ClassificationNode
let nursing: ClassificationNode
let draft: ClassificationNode

describe('NodeRelations', () => {
  beforeAll(async () => {
    payload = await getPayload({ config: await config })
    const seed = (name: string, data: Partial<User>) =>
      payload.create({
        collection: 'users',
        data: { email: email(name), password: PASSWORD, role: 'reviewer', ...data },
        overrideAccess: true,
      })
    superAdmin = await seed('super', { role: 'superAdmin' })
    editor = await seed('editor', { role: 'editor' })
    engineer = await seed('engineer', { role: 'editor', capabilities: ['knowledgeEngineer'] })

    const nsc = await node({ level: 'L1' })
    const cis = await node({ level: 'L1' })
    health = await node({ level: 'L1' })
    math = await node({ level: 'L2', parent: nsc.id })
    computing = await node({ level: 'L2', parent: cis.id })
    nursing = await node({ level: 'L2', parent: health.id })
    draft = await node({ level: 'L2', parent: cis.id, status: 'proposed' })
  })

  afterAll(async () => {
    const ours = await payload.find({
      collection: 'classification-nodes',
      where: { nameEn: { like: tag } },
      pagination: false,
      depth: 0,
      overrideAccess: true,
    })
    const ids = ours.docs.map((d) => d.id)
    await payload.delete({
      collection: 'node-relations',
      where: { or: [{ from: { in: ids } }, { to: { in: ids } }] },
      overrideAccess: true,
    })
    for (const d of ours.docs.sort((a, b) => (b.path?.length ?? 0) - (a.path?.length ?? 0))) {
      await payload.delete({ collection: 'classification-nodes', id: d.id, overrideAccess: true })
    }
    await payload.delete({
      collection: 'users',
      where: { email: { like: `${tag}-` } },
      overrideAccess: true,
    })
  })

  it('records a typed link with a readable label (Table 13: MAT → CSC foundational)', async () => {
    const created = await link(math.id, computing.id, 'foundational', engineer)
    expect(created.label).toBe(`${math.code} ← ${computing.code} (تأسيسية)`)
    expect(created.date).toBeTruthy()
  })

  describe('integrity', () => {
    it('rejects a self-link', async () => {
      await rejectsOn(link(math.id, math.id, 'associative'), 'to')
    })

    it('rejects a link restating the hierarchy', async () => {
      await rejectsOn(link(health.id, nursing.id, 'thematic'), 'to')
      await rejectsOn(link(nursing.id, health.id, 'applied'), 'to')
    })

    it('rejects a new link to an archived node', async () => {
      const old = await node({ level: 'L1', status: 'archived' })
      await rejectsOn(link(math.id, old.id, 'associative'), 'to')
    })

    it('rejects duplicates, and reversed duplicates where the type allows one direction', async () => {
      await link(computing.id, nursing.id, 'applied')
      await rejectsOn(link(computing.id, nursing.id, 'applied'), 'type')
      // Applied can run both ways (each field applied in the other).
      await expect(link(nursing.id, computing.id, 'applied')).resolves.toBeTruthy()

      await link(math.id, nursing.id, 'thematic')
      await rejectsOn(link(nursing.id, math.id, 'thematic'), 'type')

      // math → computing foundational exists from the first test.
      await rejectsOn(link(computing.id, math.id, 'foundational'), 'type')
      // A different type between the same pair is a different link.
      await expect(link(math.id, computing.id, 'methodological')).resolves.toBeTruthy()
    })

    it('keeps the two ends fixed; type and note stay editable', async () => {
      const created = await link(health.id, computing.id, 'associative')
      const edited = await payload.update({
        collection: 'node-relations',
        id: created.id,
        data: { note: 'ملاحظة', to: math.id },
        depth: 0,
        ...as(engineer),
      })
      expect(edited).toMatchObject({ note: 'ملاحظة', to: computing.id })
      await rejectsOn(
        payload.update({
          collection: 'node-relations',
          id: created.id,
          data: { to: math.id },
          overrideAccess: true,
        }),
        'from',
      )
      const retyped = await payload.update({
        collection: 'node-relations',
        id: created.id,
        data: { type: 'thematic' },
        ...as(superAdmin),
      })
      expect(retyped.label).toContain('موضوعية')
    })

    it('a node with links cannot be deleted', async () => {
      const lone = await node({ level: 'L1' })
      await link(lone.id, math.id, 'associative')
      await expect(
        payload.delete({ collection: 'classification-nodes', id: lone.id, ...as(superAdmin) }),
      ).rejects.toThrow('روابط')
    })
  })

  describe('permissions', () => {
    it('an editor without the knowledge-engineer capability cannot add or remove links', async () => {
      await expect(link(health.id, math.id, 'methodological', editor)).rejects.toThrow()
      const existing = await link(health.id, math.id, 'regional')
      await expect(
        payload.delete({ collection: 'node-relations', id: existing.id, ...as(editor) }),
      ).rejects.toThrow()
    })

    it('the public sees only links between approved nodes; the node card lists them', async () => {
      await link(draft.id, nursing.id, 'applied')
      const ours: Where = { or: [{ from: { equals: nursing.id } }, { to: { equals: nursing.id } }] }

      const publicLinks = await payload.find({
        collection: 'node-relations',
        where: ours,
        overrideAccess: false,
        depth: 0,
        pagination: false,
      })
      expect(publicLinks.docs.map((d) => d.from)).not.toContain(draft.id)
      expect(publicLinks.totalDocs).toBeGreaterThan(0)

      const staff = await payload.find({
        collection: 'node-relations',
        where: ours,
        depth: 0,
        pagination: false,
        ...as(editor),
      })
      expect(staff.totalDocs).toBe(publicLinks.totalDocs + 1)

      const card = await payload.findByID({
        collection: 'classification-nodes',
        id: computing.id,
        depth: 0,
        ...as(editor),
      })
      expect(card.linksOut?.docs?.length).toBeGreaterThan(0)
      expect(card.linksIn?.docs?.length).toBeGreaterThan(0)

      // The public card filters joined links by the same rule.
      const publicCard = await payload.findByID({
        collection: 'classification-nodes',
        id: nursing.id,
        depth: 0,
        overrideAccess: false,
      })
      const incoming = (publicCard.linksIn?.docs ?? []).map((d) =>
        typeof d === 'object' ? d.id : d,
      )
      expect(incoming.length).toBe(publicLinks.docs.filter((d) => d.to === nursing.id).length)
    })
  })
})

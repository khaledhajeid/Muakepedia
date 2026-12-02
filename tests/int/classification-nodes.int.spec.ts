import {
  createLocalReq,
  getPayload,
  type Payload,
  type RequiredDataFromCollectionSlug,
} from 'payload'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'

import { scopedAccess, scopeForRequest, scopeWhere } from '@/access/scope'
import config from '@/payload.config'
import type { ClassificationNode, User } from '@/payload-types'

/*
 * ClassificationNodes (P1-05): PDF rules, derived paths, permissions, and the P1-04
 * scope library running against the real database.
 */

const PASSWORD = 'int-Local-Only-Pass-1!'
const tag = `tree-${Date.now()}`
const email = (name: string) => `${tag}-${name}@example.test`

let payload: Payload
let superAdmin: User
let editor: User
let engineer: User
let reviewer: User

const verified = (user: User) => ({ ...user, _strategy: 'totp' }) as User
const as = (user: User) => ({ user: verified(user), overrideAccess: false as const })

// Unique three-letter codes for this run, so reruns never collide.
const letters = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ'
let seq = Math.floor(Math.random() * 26 ** 3)
const nextCode = () => {
  seq = (seq + 7919) % 26 ** 3
  const n = seq
  return `MAK-${letters[Math.floor(n / 676)]}${letters[Math.floor(n / 26) % 26]}${letters[n % 26]}`
}

type NodeData = Partial<ClassificationNode> & Pick<ClassificationNode, 'level'>
let nameSeq = 0
const nodeData = (data: NodeData) =>
  ({
    code: nextCode(),
    nameAr: `مدخل ${tag} ${++nameSeq}`,
    nameEn: `Node ${tag} ${nameSeq}`,
    ...(data.level !== 'L1' && { parentRelationType: 'genusSpecies' as const }),
    ...data,
  }) as RequiredDataFromCollectionSlug<'classification-nodes'>

const node = (data: NodeData) =>
  payload.create({ collection: 'classification-nodes', data: nodeData(data), overrideAccess: true })

/** Fails with a validation error on `path`, not just any error. */
const rejectsOn = (promise: Promise<unknown>, path: string) =>
  expect(promise).rejects.toMatchObject({
    data: { errors: [expect.objectContaining({ path })] },
  })

const get = (id: number) =>
  payload.findByID({ collection: 'classification-nodes', id, depth: 0, overrideAccess: true })

async function seedUser(name: string, data: Partial<User>): Promise<User> {
  return payload.create({
    collection: 'users',
    data: { email: email(name), password: PASSWORD, role: 'reviewer', ...data },
    overrideAccess: true,
  })
}

let domainA: ClassificationNode
let domainB: ClassificationNode
let fieldA: ClassificationNode
let fieldB: ClassificationNode
let disciplineA: ClassificationNode
let branchA: ClassificationNode

describe('ClassificationNodes', () => {
  beforeAll(async () => {
    payload = await getPayload({ config: await config })
    superAdmin = await seedUser('super', { role: 'superAdmin' })
    editor = await seedUser('editor', { role: 'editor' })
    engineer = await seedUser('engineer', { role: 'editor', capabilities: ['knowledgeEngineer'] })
    reviewer = await seedUser('reviewer', { supervisor: editor.id })

    domainA = await node({ level: 'L1', status: 'approved' })
    domainB = await node({ level: 'L1' })
    fieldA = await node({ level: 'L2', parent: domainA.id })
    fieldB = await node({ level: 'L2', parent: domainB.id })
    disciplineA = await node({ level: 'L3', parent: fieldA.id })
    branchA = await node({ level: 'L4', parent: disciplineA.id })
  })

  afterAll(async () => {
    const { docs } = await payload.find({
      collection: 'classification-nodes',
      where: { nameEn: { like: tag } },
      pagination: false,
      depth: 0,
      overrideAccess: true,
    })
    // Leaves first: a node with branches cannot be deleted.
    for (const d of docs.sort((a, b) => (b.path?.length ?? 0) - (a.path?.length ?? 0))) {
      await payload.delete({ collection: 'classification-nodes', id: d.id, overrideAccess: true })
    }
    await payload.delete({
      collection: 'users',
      where: { email: { like: `${tag}-` } },
      overrideAccess: true,
    })
  })

  describe('paths', () => {
    it('stores the ancestor-or-self path on create', () => {
      expect(domainA.path).toBe(`/${domainA.id}/`)
      expect(branchA.path).toBe(`/${domainA.id}/${fieldA.id}/${disciplineA.id}/${branchA.id}/`)
    })

    it('rewrites the whole subtree when a node moves', async () => {
      const discipline = await node({ level: 'L3', parent: fieldA.id })
      const branch = await node({ level: 'L4', parent: discipline.id })
      const topic = await node({ level: 'L5', parent: branch.id })

      const moved = await payload.update({
        collection: 'classification-nodes',
        id: discipline.id,
        data: { parent: fieldB.id },
        ...as(superAdmin),
      })
      expect(moved.path).toBe(`/${domainB.id}/${fieldB.id}/${discipline.id}/`)
      expect((await get(branch.id)).path).toBe(`${moved.path}${branch.id}/`)
      expect((await get(topic.id)).path).toBe(`${moved.path}${branch.id}/${topic.id}/`)
    })

    it('never accepts a path from input', async () => {
      const created = await payload.create({
        collection: 'classification-nodes',
        data: nodeData({ level: 'L1', path: '/1/' }),
        ...as(superAdmin),
      })
      expect(created.path).toBe(`/${created.id}/`)
      const updated = await payload.update({
        collection: 'classification-nodes',
        id: created.id,
        data: { path: `/${domainA.id}/${created.id}/` },
        ...as(superAdmin),
      })
      expect(updated.path).toBe(`/${created.id}/`)
    })
  })

  describe('codes (§9.2)', () => {
    it('normalizes case and rejects anything but MAK- and three capital letters', async () => {
      const code = nextCode()
      const created = await node({ level: 'L1', code: ` ${code.toLowerCase()} ` })
      expect(created.code).toBe(code)
      for (const bad of ['MAK-AB', 'MAK-ABCD', 'MAA-ABC', 'MAK-A1C']) {
        await rejectsOn(node({ level: 'L1', code: bad }), 'code')
      }
    })

    it('never reuses a code', async () => {
      await rejectsOn(node({ level: 'L1', code: domainA.code }), 'code')
    })

    it('keeps a code fixed after creation, even with access overridden', async () => {
      const kept = await payload.update({
        collection: 'classification-nodes',
        id: domainB.id,
        data: { code: nextCode() },
        ...as(superAdmin),
      })
      expect(kept.code).toBe(domainB.code)
      await rejectsOn(
        payload.update({
          collection: 'classification-nodes',
          id: domainB.id,
          data: { code: nextCode() },
          overrideAccess: true,
        }),
        'code',
      )
    })
  })

  describe('graded hierarchy (§4)', () => {
    it.each([
      ['a domain with a parent', 'parent', () => ({ level: 'L1' as const, parent: domainA.id })],
      ['a field without a parent', 'parent', () => ({ level: 'L2' as const })],
      ['a field under a field', 'parent', () => ({ level: 'L2' as const, parent: fieldA.id })],
      [
        'a topic under a discipline',
        'parent',
        () => ({ level: 'L5' as const, parent: disciplineA.id }),
      ],
      [
        'a node without a relation type',
        'parentRelationType',
        () => ({ level: 'L2' as const, parent: domainA.id, parentRelationType: null }),
      ],
    ])('rejects %s', async (_, field, data) => {
      await rejectsOn(node(data()), field)
    })

    it('refuses to change the level of a node with branches', async () => {
      const branchOfField = await node({ level: 'L3', parent: fieldB.id })
      await node({ level: 'L4', parent: branchOfField.id })
      await rejectsOn(
        payload.update({
          collection: 'classification-nodes',
          id: fieldB.id,
          data: { level: 'L3', parent: fieldA.id },
          overrideAccess: true,
        }),
        'level',
      )
    })

    it('archives a node only after its branches, and never deletes one with branches', async () => {
      await rejectsOn(
        payload.update({
          collection: 'classification-nodes',
          id: fieldA.id,
          data: { status: 'archived' },
          ...as(superAdmin),
        }),
        'status',
      )
      await expect(
        payload.delete({ collection: 'classification-nodes', id: fieldA.id, ...as(superAdmin) }),
      ).rejects.toThrow('يُؤرشف')
    })

    it('approves a node only under an approved parent, and keeps that true', async () => {
      // fieldA sits under the approved domainA; fieldB under the proposed domainB.
      await rejectsOn(
        payload.update({
          collection: 'classification-nodes',
          id: fieldB.id,
          data: { status: 'approved' },
          ...as(superAdmin),
        }),
        'status',
      )
      const domain = await node({ level: 'L1', status: 'approved' })
      await node({ level: 'L2', parent: domain.id, status: 'approved' })
      await rejectsOn(
        payload.update({
          collection: 'classification-nodes',
          id: domain.id,
          data: { status: 'underReview' },
          ...as(superAdmin),
        }),
        'status',
      )
    })

    it('adds nothing under an archived node', async () => {
      const archived = await node({ level: 'L1', status: 'archived' })
      await rejectsOn(node({ level: 'L2', parent: archived.id }), 'parent')
    })
  })

  describe('no duplicate entries (§12.4)', () => {
    it('rejects a name that differs only in hamza, diacritics or tatweel', async () => {
      const base = await node({ level: 'L1', nameAr: `الإحصاء ${tag}` })
      await rejectsOn(node({ level: 'L1', nameAr: `الاحـصَاء ${tag}` }), 'nameAr')
      expect(base.nameKey).toBe(`الاحصاء ${tag}`)
    })

    it('rejects a name already recorded as another entry’s synonym, and vice versa', async () => {
      await node({ level: 'L1', synonymsAr: [{ name: `علم الحياة ${tag}` }] })
      await rejectsOn(node({ level: 'L1', nameAr: `علم الحياه ${tag}` }), 'nameAr')
      await rejectsOn(node({ level: 'L1', synonymsAr: [{ name: domainA.nameAr }] }), 'nameAr')
    })
  })

  describe('permissions', () => {
    it('editors and reviewers cannot change the tree', async () => {
      for (const user of [editor, reviewer]) {
        await expect(
          payload.create({
            collection: 'classification-nodes',
            data: nodeData({ level: 'L4', parent: disciplineA.id }),
            ...as(user),
          }),
        ).rejects.toThrow()
        await expect(
          payload.update({
            collection: 'classification-nodes',
            id: branchA.id,
            data: { definition: 'x' },
            ...as(user),
          }),
        ).rejects.toThrow()
      }
    })

    it('a knowledge engineer makes minor changes (L4/L5) only', async () => {
      const branch = await payload.create({
        collection: 'classification-nodes',
        data: nodeData({ level: 'L4', parent: disciplineA.id }),
        ...as(engineer),
      })
      expect(branch.path).toBe(`${disciplineA.path}${branch.id}/`)

      await expect(
        payload.create({
          collection: 'classification-nodes',
          data: nodeData({ level: 'L3', parent: fieldA.id }),
          ...as(engineer),
        }),
      ).rejects.toThrow()
      await expect(
        payload.update({
          collection: 'classification-nodes',
          id: disciplineA.id,
          data: { definition: 'x' },
          ...as(engineer),
        }),
      ).rejects.toThrow()

      // A move or re-level is major: those fields are ignored for the engineer.
      const other = await node({ level: 'L3', parent: fieldB.id })
      const edited = await payload.update({
        collection: 'classification-nodes',
        id: branch.id,
        data: { definition: 'تعريف', parent: other.id, level: 'L5' },
        depth: 0,
        ...as(engineer),
      })
      expect(edited).toMatchObject({ definition: 'تعريف', parent: disciplineA.id, level: 'L4' })
    })

    it('only a super admin deletes nodes', async () => {
      const leaf = await node({ level: 'L5', parent: branchA.id })
      await expect(
        payload.delete({ collection: 'classification-nodes', id: leaf.id, ...as(engineer) }),
      ).rejects.toThrow()
      await payload.delete({ collection: 'classification-nodes', id: leaf.id, ...as(superAdmin) })
    })

    it('the public sees approved nodes only; staff see the whole tree after 2FA', async () => {
      const ours = { nameEn: { like: tag } }
      const publicDocs = await payload.find({
        collection: 'classification-nodes',
        where: ours,
        overrideAccess: false,
        pagination: false,
      })
      expect(publicDocs.docs.map((d) => d.status)).not.toContain('proposed')
      expect(publicDocs.docs.map((d) => d.id)).toContain(domainA.id)

      const unverified = await payload.find({
        collection: 'classification-nodes',
        where: ours,
        user: { ...reviewer, _strategy: 'local-jwt' } as User,
        overrideAccess: false,
        pagination: false,
      })
      expect(unverified.totalDocs).toBe(publicDocs.totalDocs)

      const staff = await payload.find({
        collection: 'classification-nodes',
        where: ours,
        pagination: false,
        ...as(reviewer),
      })
      expect(staff.totalDocs).toBeGreaterThan(publicDocs.totalDocs)
    })
  })

  describe('editor scope against the database (P1-04)', () => {
    const idsIn = async (where: ReturnType<typeof scopeWhere>) => {
      if (where === false) return []
      const { docs } = await payload.find({
        collection: 'classification-nodes',
        where: { and: [where, { nameEn: { like: tag } }] },
        pagination: false,
        depth: 0,
        overrideAccess: true,
      })
      return docs.map((d) => d.id)
    }

    it('the path filter returns exactly the subtree', async () => {
      const ids = await idsIn(scopeWhere([fieldA.id]))
      expect(ids).toEqual(expect.arrayContaining([fieldA.id, disciplineA.id, branchA.id]))
      expect(ids).not.toContain(domainA.id)
      expect(ids).not.toContain(fieldB.id)
      expect(await idsIn(scopeWhere([]))).toEqual([])
    })

    it('only a super admin assigns scope nodes', async () => {
      const self = await payload.update({
        collection: 'users',
        id: editor.id,
        data: { scopeNodes: [domainB.id] },
        ...as(editor),
      })
      expect(self.scopeNodes ?? []).toEqual([])

      editor = await payload.update({
        collection: 'users',
        id: editor.id,
        data: { scopeNodes: [fieldA.id] },
        depth: 0,
        ...as(superAdmin),
      })
      expect(editor.scopeNodes).toEqual([fieldA.id])
    })

    it('an editor and their reviewers resolve to the same scope, applied by scopedAccess', async () => {
      for (const user of [editor, reviewer]) {
        const req = await createLocalReq({ user: verified(user) }, payload)
        expect(await scopeForRequest(req)).toEqual({ all: false, roots: [fieldA.id] })

        const where = await scopedAccess()({ req })
        expect(typeof where).toBe('object')
        const ids = await idsIn(where as ReturnType<typeof scopeWhere>)
        expect(ids).toContain(branchA.id)
        expect(ids).not.toContain(fieldB.id)
      }
    })

    it('scope nodes are cleared when an editor stops being an editor', async () => {
      const temp = await seedUser('temp-editor', { role: 'editor', scopeNodes: [domainA.id] })
      const demoted = await payload.update({
        collection: 'users',
        id: temp.id,
        data: { role: 'reviewer', supervisor: editor.id },
        ...as(superAdmin),
      })
      expect(demoted.scopeNodes ?? []).toEqual([])
    })
  })
})

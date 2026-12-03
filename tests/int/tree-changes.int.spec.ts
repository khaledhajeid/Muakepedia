import { getPayload, type Payload, type RequiredDataFromCollectionSlug } from 'payload'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'

import config from '@/payload.config'
import type { ClassificationNode, NodeChange, TreeRelease, User } from '@/payload-types'
import { compareVersions } from '@/tree/changes'

import { cleanupTree, codeMaker } from '../helpers/tree'

/*
 * NodeChanges + TreeReleases (P1-07): the change log every node and link change writes,
 * the retired-code register, and the release cycle, against the real database.
 */

const PASSWORD = 'int-Local-Only-Pass-1!'
const tag = `changes-${Date.now()}`
const email = (name: string) => `${tag}-${name}@example.test`
const { next: nextCode, issued: codes } = codeMaker()
const releases: number[] = []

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

let nameSeq = 0
const nodeData = (data: Partial<ClassificationNode> & Pick<ClassificationNode, 'level'>) =>
  ({
    code: nextCode(),
    nameAr: `مدخل ${tag} ${++nameSeq}`,
    nameEn: `Node ${tag} ${nameSeq}`,
    status: 'approved',
    ...(data.level !== 'L1' && { parentRelationType: 'genusSpecies' as const }),
    ...data,
  }) as RequiredDataFromCollectionSlug<'classification-nodes'>

const node = (data: Parameters<typeof nodeData>[0], user = superAdmin, reason?: string) =>
  payload.create({
    collection: 'classification-nodes',
    data: { ...nodeData(data), ...(reason && { changeReason: reason }) },
    depth: 0,
    ...as(user),
  })

const history = async (nodeId: number) =>
  (
    await payload.find({
      collection: 'node-changes',
      where: { node: { equals: nodeId } },
      sort: 'createdAt',
      depth: 0,
      pagination: false,
      overrideAccess: true,
    })
  ).docs

const last = async (nodeId: number): Promise<NodeChange> => (await history(nodeId)).at(-1)!

/** The next free release number after everything already in the database. */
const nextVersion = async (step = 1) => {
  const { docs } = await payload.find({
    collection: 'tree-releases',
    pagination: false,
    depth: 0,
    overrideAccess: true,
  })
  const latest =
    docs
      .map((r) => r.version)
      .sort(compareVersions)
      .at(-1) ?? '0.0'
  const [major, minor] = latest.split('.').map(Number)
  return `${major}.${minor + step}`
}

const release = async (version: string, user = superAdmin) => {
  const created = await payload.create({
    collection: 'tree-releases',
    data: { version } as RequiredDataFromCollectionSlug<'tree-releases'>,
    depth: 0,
    ...as(user),
  })
  releases.push(created.id)
  return created
}

describe('NodeChanges and TreeReleases', () => {
  beforeAll(async () => {
    payload = await getPayload({ config: await config })
    const open = await payload.count({
      collection: 'tree-releases',
      where: { status: { equals: 'draft' } },
      overrideAccess: true,
    })
    // The release tests open and publish their own draft.
    if (open.totalDocs) throw new Error('Test database has an open tree release; close it first.')

    const seed = (name: string, data: Partial<User>) =>
      payload.create({
        collection: 'users',
        data: { email: email(name), password: PASSWORD, role: 'reviewer', ...data },
        overrideAccess: true,
      })
    superAdmin = await seed('super', { role: 'superAdmin' })
    editor = await seed('editor', { role: 'editor' })
    engineer = await seed('engineer', { role: 'editor', capabilities: ['knowledgeEngineer'] })
  })

  afterAll(() => cleanupTree(payload, { tag, codes, releases }))

  describe('change log', () => {
    it('records a creation with its approver and reason; the reason is not stored on the card', async () => {
      const created = await node({ level: 'L1' }, superAdmin, 'من الجدول ٦ في المنهجية')
      expect(created).not.toHaveProperty('changeReason')

      const entry = await last(created.id)
      expect(entry).toMatchObject({
        entity: 'node',
        type: 'created',
        nodeCode: created.code,
        approver: superAdmin.id,
        reason: 'من الجدول ٦ في المنهجية',
      })
      expect(entry.diff).toMatchObject({ nameAr: { from: null, to: created.nameAr } })
    })

    it('records edits with the changed fields only, and skips saves that change nothing', async () => {
      const domain = await node({ level: 'L1' })
      await payload.update({
        collection: 'classification-nodes',
        id: domain.id,
        data: { definition: 'تعريف محرَّر', changeReason: 'تحسين التعريف' },
        ...as(superAdmin),
      })
      const edit = await last(domain.id)
      expect(edit).toMatchObject({ type: 'updated', reason: 'تحسين التعريف' })
      expect(edit.diff).toEqual({ definition: { from: null, to: 'تعريف محرَّر' } })

      const before = (await history(domain.id)).length
      await payload.update({
        collection: 'classification-nodes',
        id: domain.id,
        data: { definition: 'تعريف محرَّر' },
        ...as(superAdmin),
      })
      expect(await history(domain.id)).toHaveLength(before)
    })

    it('names moves and archiving', async () => {
      const a = await node({ level: 'L1' })
      const b = await node({ level: 'L1' })
      const field = await node({ level: 'L2', parent: a.id })
      await payload.update({
        collection: 'classification-nodes',
        id: field.id,
        data: { parent: b.id },
        ...as(superAdmin),
      })
      expect(await last(field.id)).toMatchObject({
        type: 'moved',
        diff: { parent: { from: a.id, to: b.id } },
      })

      await payload.update({
        collection: 'classification-nodes',
        id: field.id,
        data: { status: 'archived' },
        ...as(superAdmin),
      })
      expect((await last(field.id)).type).toBe('archived')
    })

    it('records link changes on the source node, and keeps a removed link readable', async () => {
      const a = await node({ level: 'L1' })
      const b = await node({ level: 'L1' })
      const link = await payload.create({
        collection: 'node-relations',
        data: {
          from: a.id,
          to: b.id,
          type: 'associative',
          changeReason: 'تداخل موضوعي',
        } as RequiredDataFromCollectionSlug<'node-relations'>,
        depth: 0,
        ...as(engineer),
      })
      expect(await last(a.id)).toMatchObject({
        entity: 'link',
        type: 'linkAdded',
        target: b.id,
        link: link.id,
        linkLabel: link.label,
        approver: engineer.id,
        reason: 'تداخل موضوعي',
      })

      await payload.update({
        collection: 'node-relations',
        id: link.id,
        data: { note: 'ملاحظة' },
        ...as(engineer),
      })
      expect((await last(a.id)).type).toBe('linkUpdated')

      await payload.delete({ collection: 'node-relations', id: link.id, ...as(engineer) })
      expect(await last(a.id)).toMatchObject({
        type: 'linkRemoved',
        link: null,
        linkLabel: link.label,
      })
    })

    it('records deletions, and a deleted code is retired for good', async () => {
      const lone = await node({ level: 'L1' })
      await payload.delete({ collection: 'classification-nodes', id: lone.id, ...as(superAdmin) })

      const { docs } = await payload.find({
        collection: 'node-changes',
        where: { and: [{ nodeCode: { equals: lone.code } }, { type: { equals: 'deleted' } }] },
        depth: 0,
        overrideAccess: true,
      })
      expect(docs).toHaveLength(1)
      // Earlier entries keep the code after the node row is gone.
      expect(
        (
          await payload.count({
            collection: 'node-changes',
            where: { nodeCode: { equals: lone.code } },
            overrideAccess: true,
          })
        ).totalDocs,
      ).toBe(2)

      await rejectsOn(
        payload.create({
          collection: 'classification-nodes',
          data: nodeData({ level: 'L1', code: lone.code }),
          overrideAccess: true,
        }),
        'code',
      )
    })

    it('is append-only, even for the Super Admin', async () => {
      const domain = await node({ level: 'L1' })
      const entry = await last(domain.id)
      await expect(
        payload.update({
          collection: 'node-changes',
          id: entry.id,
          data: { reason: 'تعديل' },
          ...as(superAdmin),
        }),
      ).rejects.toThrow()
      await expect(
        payload.delete({ collection: 'node-changes', id: entry.id, ...as(superAdmin) }),
      ).rejects.toThrow()
      await expect(
        payload.create({
          collection: 'node-changes',
          data: { entity: 'node', type: 'created', nodeCode: 'MAK-ZZZ' },
          ...as(superAdmin),
        }),
      ).rejects.toThrow()
    })

    it('staff read the log and a node card lists it; the public reads neither', async () => {
      const domain = await node({ level: 'L1' })

      const staffCard = await payload.findByID({
        collection: 'classification-nodes',
        id: domain.id,
        depth: 0,
        ...as(editor),
      })
      expect(staffCard.history?.docs?.length).toBe(1)

      const publicCard = await payload.findByID({
        collection: 'classification-nodes',
        id: domain.id,
        depth: 0,
        overrideAccess: false,
      })
      expect(publicCard.history?.docs ?? []).toHaveLength(0)
      await expect(
        payload.find({ collection: 'node-changes', overrideAccess: false }),
      ).rejects.toThrow()
    })
  })

  describe('releases', () => {
    let draft: TreeRelease

    it('a new release opens as a draft and adopts the changes recorded while none was open', async () => {
      const loose = await node({ level: 'L1' })
      expect((await last(loose.id)).release).toBeNull()

      draft = await payload.create({
        collection: 'tree-releases',
        data: {
          version: await nextVersion(),
          status: 'published',
        } as RequiredDataFromCollectionSlug<'tree-releases'>,
        depth: 0,
        ...as(superAdmin),
      })
      releases.push(draft.id)
      expect(draft).toMatchObject({ status: 'draft', publishedAt: null })
      expect((await last(loose.id)).release).toBe(draft.id)

      // Changes made while it is open go straight into it.
      const later = await node({ level: 'L1' })
      expect((await last(later.id)).release).toBe(draft.id)
    })

    it('allows one open release at a time, with numbers that only move forward', async () => {
      await rejectsOn(release(await nextVersion()), 'version')
      await rejectsOn(release(draft.version), 'version')
      await rejectsOn(release('0.0'), 'version')
      await rejectsOn(release('2'), 'version')
    })

    it('publishing needs the public summary, stamps the date and freezes the release', async () => {
      await rejectsOn(
        payload.update({
          collection: 'tree-releases',
          id: draft.id,
          data: { status: 'published' },
          ...as(superAdmin),
        }),
        'summary',
      )

      const published = await payload.update({
        collection: 'tree-releases',
        id: draft.id,
        data: { status: 'published', summary: 'إضافة فروع تخصصية بعد الدورة البحثية الأولى.' },
        ...as(superAdmin),
      })
      expect(published.publishedAt).toBeTruthy()

      await rejectsOn(
        payload.update({
          collection: 'tree-releases',
          id: draft.id,
          data: { status: 'draft' },
          ...as(superAdmin),
        }),
        'status',
      )
      const fixed = await payload.update({
        collection: 'tree-releases',
        id: draft.id,
        data: { summary: 'إضافة فروع تخصصية.', publishedAt: '2000-01-01T00:00:00.000Z' },
        ...as(superAdmin),
      })
      expect(fixed).toMatchObject({
        summary: 'إضافة فروع تخصصية.',
        publishedAt: published.publishedAt,
      })
      await expect(
        payload.delete({ collection: 'tree-releases', id: draft.id, ...as(superAdmin) }),
      ).rejects.toThrow('ثابت')
    })

    it('an open draft can be withdrawn; only the Super Admin manages releases', async () => {
      await expect(release(await nextVersion(), engineer)).rejects.toThrow()
      const next = await release(await nextVersion())
      await expect(
        payload.delete({ collection: 'tree-releases', id: next.id, ...as(editor) }),
      ).rejects.toThrow()
      await payload.delete({ collection: 'tree-releases', id: next.id, ...as(superAdmin) })
    })

    it('the public sees published releases only', async () => {
      const open = await release(await nextVersion())
      const { docs } = await payload.find({
        collection: 'tree-releases',
        where: { id: { in: [draft.id, open.id] } },
        depth: 0,
        overrideAccess: false,
      })
      expect(docs.map((r) => r.id)).toEqual([draft.id])
      await payload.delete({ collection: 'tree-releases', id: open.id, ...as(superAdmin) })
    })
  })
})

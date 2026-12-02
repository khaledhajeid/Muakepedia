import { getPayload, type Payload } from 'payload'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'

import config from '@/payload.config'
import type { User } from '@/payload-types'

/*
 * Server-side access matrix for staff accounts (P1-02). Every call below runs with
 * overrideAccess: false and an explicit acting user, exactly like an admin request.
 */

const PASSWORD = 'int-Local-Only-Pass-1!'
const tag = `roles-${Date.now()}`
const email = (name: string) => `${tag}-${name}@example.test`

let payload: Payload
let superAdmin: User
let editorA: User
let editorB: User
let reviewerA: User
let reviewerB: User

const as = (user: User) => ({ user, overrideAccess: false as const })

async function seed(name: string, data: Partial<User>): Promise<User> {
  return payload.create({
    collection: 'users',
    data: { email: email(name), password: PASSWORD, role: 'reviewer', ...data },
    overrideAccess: true,
  })
}

describe('Users access', () => {
  beforeAll(async () => {
    payload = await getPayload({ config: await config })
    superAdmin = await seed('super', { role: 'superAdmin' })
    editorA = await seed('editor-a', { role: 'editor' })
    editorB = await seed('editor-b', { role: 'editor' })
    reviewerA = await seed('reviewer-a', { supervisor: editorA.id })
    reviewerB = await seed('reviewer-b', { supervisor: editorB.id })
  })

  afterAll(async () => {
    await payload.delete({
      collection: 'users',
      where: { email: { like: `${tag}-` } },
      overrideAccess: true,
    })
  })

  const visibleTo = async (user: User) => {
    const { docs } = await payload.find({
      collection: 'users',
      where: { email: { like: `${tag}-` } },
      limit: 100,
      ...as(user),
    })
    return docs.map((d) => d.email).sort()
  }

  it('an editor sees only themself and their own reviewers', async () => {
    expect(await visibleTo(editorA)).toEqual([email('editor-a'), email('reviewer-a')].sort())
  })

  it('a reviewer sees only themself', async () => {
    expect(await visibleTo(reviewerA)).toEqual([email('reviewer-a')])
  })

  it('a super admin sees everyone', async () => {
    expect(await visibleTo(superAdmin)).toHaveLength(5)
  })

  it('an account an editor creates is always their reviewer, whatever is submitted', async () => {
    const created = await payload.create({
      collection: 'users',
      data: {
        email: email('escalate'),
        password: PASSWORD,
        role: 'superAdmin',
        supervisor: editorB.id,
        capabilities: ['knowledgeEngineer'],
      },
      ...as(editorA),
    })
    expect(created.role).toBe('reviewer')
    expect(created.supervisor).toMatchObject({ id: editorA.id })
    expect(created.capabilities ?? []).toEqual([])
  })

  it('a reviewer cannot create accounts', async () => {
    await expect(
      payload.create({
        collection: 'users',
        data: { email: email('nope'), password: PASSWORD, role: 'reviewer' },
        ...as(reviewerA),
      }),
    ).rejects.toThrow()
  })

  it('nobody but a super admin can change role or capabilities', async () => {
    const self = await payload.update({
      collection: 'users',
      id: editorA.id,
      data: { role: 'superAdmin', capabilities: ['knowledgeEngineer'] },
      ...as(editorA),
    })
    expect(self.role).toBe('editor')
    expect(self.capabilities ?? []).toEqual([])

    const promoted = await payload.update({
      collection: 'users',
      id: editorB.id,
      data: { capabilities: ['knowledgeEngineer'] },
      ...as(superAdmin),
    })
    expect(promoted.capabilities).toEqual(['knowledgeEngineer'])
  })

  it("an editor cannot take over a reviewer's login", async () => {
    await expect(
      payload.update({
        collection: 'users',
        id: reviewerA.id,
        data: { password: 'Taken-Over-Pass-1!' },
        ...as(editorA),
      }),
    ).rejects.toThrow()
    await expect(
      payload.update({
        collection: 'users',
        id: reviewerA.id,
        data: { email: email('hijacked') },
        ...as(editorA),
      }),
    ).rejects.toThrow()
  })

  it("an editor cannot touch another editor's reviewer", async () => {
    await expect(
      payload.update({
        collection: 'users',
        id: reviewerB.id,
        data: { active: false },
        ...as(editorA),
      }),
    ).rejects.toThrow()
  })

  it('a reviewer cannot deactivate or reactivate themself', async () => {
    const self = await payload.update({
      collection: 'users',
      id: reviewerB.id,
      data: { active: false },
      ...as(reviewerB),
    })
    expect(self.active).toBe(true)
  })

  it('a deactivated reviewer is locked out', async () => {
    const off = await payload.update({
      collection: 'users',
      id: reviewerA.id,
      data: { active: false },
      ...as(editorA),
    })
    expect(off.active).toBe(false)

    await expect(
      payload.login({
        collection: 'users',
        data: { email: email('reviewer-a'), password: PASSWORD },
      }),
    ).rejects.toThrow()

    // An existing session stops working too: access checks treat the account as signed out.
    await expect(
      payload.findByID({ collection: 'users', id: reviewerA.id, ...as(off) }),
    ).rejects.toThrow()
  })

  it('only a super admin deletes accounts', async () => {
    await expect(
      payload.delete({ collection: 'users', id: reviewerA.id, ...as(editorA) }),
    ).rejects.toThrow()
  })

  it('a reviewer must have a supervising editor', async () => {
    await expect(
      payload.create({
        collection: 'users',
        data: { email: email('orphan'), password: PASSWORD, role: 'reviewer' },
        ...as(superAdmin),
      }),
    ).rejects.toThrow()
  })

  it('the last active super admin cannot be demoted', async () => {
    const others = await payload.count({
      collection: 'users',
      where: {
        and: [
          { role: { equals: 'superAdmin' } },
          { active: { not_equals: false } },
          { id: { not_equals: superAdmin.id } },
        ],
      },
      overrideAccess: true,
    })
    // Locally the seeded admin also exists; on CI's fresh database this one is alone.
    if (others.totalDocs > 0) return

    await expect(
      payload.update({
        collection: 'users',
        id: superAdmin.id,
        data: { role: 'editor' },
        ...as(superAdmin),
      }),
    ).rejects.toThrow('آخر مدير عام')
  })
})

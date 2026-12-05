import { createLocalReq, getPayload, type Payload } from 'payload'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'

import { INVITING } from '@/auth/invite'
import { resetTotpEndpoint } from '@/auth/resetTotp'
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

/** Acts as `user` in a session that has passed 2FA, as payload-totp's strategy marks it. */
const verified = (user: User) => ({ ...user, _strategy: 'totp' }) as User
const as = (user: User) => ({ user: verified(user), overrideAccess: false as const })
/** The same user before entering a 2FA code (password-only session). */
const unverified = (user: User) => ({
  user: { ...user, _strategy: 'local-jwt' } as User,
  overrideAccess: false as const,
})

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

  it('an account an editor invites is always their reviewer, whatever is submitted', async () => {
    const req = await createLocalReq({ user: verified(editorA) }, payload)
    req.context[INVITING] = true
    const created = await payload.create({
      collection: 'users',
      data: {
        email: email('escalate'),
        password: PASSWORD,
        role: 'superAdmin',
        supervisor: editorB.id,
        capabilities: ['knowledgeEngineer'],
      },
      overrideAccess: false,
      req,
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
    // The password field is closed to editors on other accounts, so the value is dropped
    // (or refused): either way the reviewer's password stays theirs.
    await payload
      .update({
        collection: 'users',
        id: reviewerA.id,
        data: { password: 'Taken-Over-Pass-1!' },
        ...as(editorA),
      })
      .catch(() => null)
    await expect(
      payload.login({
        collection: 'users',
        data: { email: email('reviewer-a'), password: 'Taken-Over-Pass-1!' },
      }),
    ).rejects.toThrow()
    const own = await payload.login({
      collection: 'users',
      data: { email: email('reviewer-a'), password: PASSWORD },
    })
    expect(own.user?.id).toBe(reviewerA.id)
    await expect(
      payload.update({
        collection: 'users',
        id: reviewerA.id,
        data: { email: email('hijacked') },
        ...as(editorA),
      }),
    ).rejects.toThrow()
  })

  it('owners and Super Admin can still change a password', async () => {
    const canLogin = async (who: string, password: string) =>
      (await payload.login({ collection: 'users', data: { email: email(who), password } })).user?.id
    const fresh = await seed('pw-owner', { supervisor: editorA.id })
    await payload.update({
      collection: 'users',
      id: fresh.id,
      data: { password: 'Owner-Chosen-Pass-77' },
      ...as(fresh),
    })
    expect(await canLogin('pw-owner', 'Owner-Chosen-Pass-77')).toBe(fresh.id)
    await payload.update({
      collection: 'users',
      id: fresh.id,
      data: { password: 'Admin-Reset-Pass-88' },
      ...as(superAdmin),
    })
    expect(await canLogin('pw-owner', 'Admin-Reset-Pass-88')).toBe(fresh.id)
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
    await payload.login({
      collection: 'users',
      data: { email: email('reviewer-a'), password: PASSWORD },
    })
    const sessions = async () =>
      (
        (await payload.findByID({
          collection: 'users',
          id: reviewerA.id,
          overrideAccess: true,
          showHiddenFields: true,
        })) as User & { sessions?: unknown[] | null }
      ).sessions ?? []
    expect((await sessions()).length).toBeGreaterThan(0)

    const off = await payload.update({
      collection: 'users',
      id: reviewerA.id,
      data: { active: false },
      ...as(editorA),
    })
    expect(off.active).toBe(false)
    // Its sessions end, so Payload's own checks (token refresh, edit locks) refuse it too.
    expect(await sessions()).toEqual([])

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

  describe('two-factor enforcement', () => {
    it('a password-only session without 2FA set up is refused everything but its own account', async () => {
      await expect(
        payload.find({ collection: 'users', ...unverified(superAdmin) }).then((r) => r.totalDocs),
      ).resolves.toBe(1)
      await expect(
        payload.create({
          collection: 'users',
          data: { email: email('pre2fa'), password: PASSWORD, role: 'editor' },
          ...unverified(superAdmin),
        }),
      ).rejects.toThrow()
    })

    it('an enrolled account is refused until this session enters a code', async () => {
      const enrolled = await payload.update({
        collection: 'users',
        id: editorB.id,
        data: { totpSecret: 'JBSWY3DPEHPK3PXP' },
        overrideAccess: true,
      })
      const asSeenByAuth = await payload.findByID({
        collection: 'users',
        id: enrolled.id,
        overrideAccess: true,
      })
      expect(asSeenByAuth.hasTotp).toBe(true)
      await expect(
        payload.find({ collection: 'users', ...unverified(asSeenByAuth) }),
      ).rejects.toThrow()
      const { totalDocs } = await payload.find({ collection: 'users', ...as(asSeenByAuth) })
      expect(totalDocs).toBeGreaterThan(0)
    })

    it('a super admin can reset another account’s 2FA; nobody else can', async () => {
      const call = async (actor: User, targetId: number) => {
        const req = await createLocalReq({ user: actor }, payload)
        req.routeParams = { id: String(targetId) }
        return resetTotpEndpoint.handler(req)
      }
      expect((await call(verified(editorA), editorB.id)).status).toBe(403)
      expect(
        (await call({ ...superAdmin, _strategy: 'local-jwt' } as User, editorB.id)).status,
      ).toBe(403)
      expect((await call(verified(superAdmin), superAdmin.id)).status).toBe(400)
      expect((await call(verified(superAdmin), editorB.id)).status).toBe(200)

      const after = await payload.findByID({
        collection: 'users',
        id: editorB.id,
        overrideAccess: true,
      })
      expect(after.hasTotp).toBe(false)
    })
  })

  describe('password policy', () => {
    it('rejects a weak password on create', async () => {
      await expect(
        payload.create({
          collection: 'users',
          data: { email: email('weak'), password: 'short-1', role: 'editor' },
          ...as(superAdmin),
        }),
      ).rejects.toMatchObject({
        data: { errors: [expect.objectContaining({ message: expect.stringContaining('12') })] },
      })
    })

    it('rejects a weak password on reset as well', async () => {
      const token = await payload.forgotPassword({
        collection: 'users',
        data: { email: email('editor-a') },
        disableEmail: true,
      })
      await expect(
        payload.resetPassword({
          collection: 'users',
          data: { token: String(token), password: 'password1234' },
          overrideAccess: true,
        }),
      ).rejects.toThrow()
    })
  })
})

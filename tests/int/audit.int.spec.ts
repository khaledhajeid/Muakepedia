import {
  createLocalReq,
  getPayload,
  type Payload,
  type RequiredDataFromCollectionSlug,
} from 'payload'
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest'

import { auditSettled } from '@/audit/AuditLog'
import { inviteAccount } from '@/auth/invite'
import config from '@/payload.config'
import type { Article, AuditLog, ClassificationNode, User } from '@/payload-types'

import { cleanupTree, codeMaker } from '../helpers/tree'
import { publishable, type Publishable, SIGNED_CHECKLIST } from '../helpers/checklist'

/*
 * The audit log (P1-16): every change and sign-in in the admin leaves one entry, written
 * by hooks only and readable by Super Admin only, against the real database.
 */

const PASSWORD = 'int-Local-Only-Pass-1!'
const tag = `audit-${Date.now()}`
const email = (name: string) => `${tag}-${name}@example.test`
const { next: nextCode, issued } = codeMaker()

let payload: Payload
let ready: Publishable
let superAdmin: User
let editor: User
let node: ClassificationNode

const verified = (user: User) => ({ ...user, _strategy: 'totp' }) as User
const as = (user: User) => ({ user: verified(user), overrideAccess: false as const })

const entries = async (entity: string, id: number | string): Promise<AuditLog[]> =>
  (
    await payload.find({
      collection: 'audit-log',
      where: { entity: { equals: entity }, docId: { equals: String(id) } },
      sort: 'createdAt',
      depth: 0,
      pagination: false,
      overrideAccess: true,
    })
  ).docs

const actions = async (entity: string, id: number | string) =>
  (await entries(entity, id)).map((e) => e.action)

describe('Audit log', () => {
  beforeAll(async () => {
    payload = await getPayload({ config: await config })
    ready = await publishable(payload)
    const seed = (n: string, data: Partial<User>) =>
      payload.create({
        collection: 'users',
        data: { email: email(n), password: PASSWORD, role: 'reviewer', ...data },
        overrideAccess: true,
      })
    superAdmin = await seed('admin', { role: 'superAdmin' })
    editor = await seed('editor', { role: 'editor' })
    node = await payload.create({
      collection: 'classification-nodes',
      data: {
        code: nextCode(),
        nameAr: `مدخل ${tag}`,
        nameEn: `Node ${tag}`,
        status: 'approved',
        level: 'L1',
      } as RequiredDataFromCollectionSlug<'classification-nodes'>,
      overrideAccess: true,
    })
  })

  afterAll(async () => {
    await payload.delete({
      collection: 'articles',
      where: { titleAr: { like: tag } },
      overrideAccess: true,
    })
    await payload.delete({
      collection: 'authors',
      where: { nameAr: { like: tag } },
      overrideAccess: true,
    })
    await cleanupTree(payload, { tag, codes: issued })
    await payload.delete({
      collection: 'users',
      where: { email: { like: `${tag}-` } },
      overrideAccess: true,
    })
    await payload.delete({
      collection: 'audit-log',
      where: {
        or: [
          { actorEmail: { like: tag } },
          { docTitle: { like: tag } },
          { docId: { equals: String(node.id) } },
        ],
      },
      overrideAccess: true,
    })
  })

  it('records who created, changed and deleted a document, and which fields changed', async () => {
    const author = await payload.create({
      collection: 'authors',
      data: { nameAr: `مؤلف ${tag}` },
      ...as(superAdmin),
    })
    await payload.update({
      collection: 'authors',
      id: author.id,
      data: { nameAr: `مؤلف ${tag} المعدَّل` },
      ...as(superAdmin),
    })
    // Saving without a change leaves nothing to record.
    await payload.update({
      collection: 'authors',
      id: author.id,
      data: { nameAr: `مؤلف ${tag} المعدَّل` },
      ...as(superAdmin),
    })
    await payload.delete({ collection: 'authors', id: author.id, ...as(superAdmin) })

    const log = await entries('authors', author.id)
    expect(log.map((e) => e.action)).toEqual(['create', 'update', 'delete'])
    for (const entry of log) {
      expect(entry.actor).toBe(superAdmin.id)
      expect(entry.actorEmail).toBe(superAdmin.email)
      expect(entry.entityLabel).not.toBe('authors')
    }
    expect(log[1].changedFields).toContain('nameAr')
    expect(log[1].changedFields).not.toContain('updatedAt')
    expect(log[2].docTitle).toBe(`مؤلف ${tag} المعدَّل`)
  })

  it('records publishing and unpublishing, and drafts saved by hand, but not autosaves', async () => {
    const base = {
      titleAr: `مقالة ${tag}`,
      primaryNode: node.id,
      ...ready,
    } as Article
    const draft = await payload.create({
      collection: 'articles',
      data: base,
      draft: true,
      ...as(superAdmin),
    })
    await payload.update({
      collection: 'articles',
      id: draft.id,
      data: { titleAr: `مقالة ${tag} ١` },
      draft: true,
      autosave: true,
      ...as(superAdmin),
    })
    await payload.update({
      collection: 'articles',
      id: draft.id,
      data: { titleAr: `مقالة ${tag} ٢` },
      draft: true,
      ...as(superAdmin),
    })
    await payload.update({
      collection: 'articles',
      id: draft.id,
      data: { _status: 'published' },
      ...as(superAdmin),
    })
    await payload.update({
      collection: 'articles',
      id: draft.id,
      data: { _status: 'draft' },
      ...as(superAdmin),
    })

    expect(await actions('articles', draft.id)).toEqual([
      'create',
      'update',
      'publish',
      'unpublish',
    ])

    // Claiming an autosave does not hide a change that no autosave could make.
    await payload.update({
      collection: 'articles',
      id: draft.id,
      data: { _status: 'published', checklist: SIGNED_CHECKLIST },
      draft: true,
      autosave: true,
      ...as(superAdmin),
    })
    expect((await actions('articles', draft.id)).at(-1)).toBe('publish')
    await payload.update({
      collection: 'users',
      id: editor.id,
      data: { name: `محرر ${tag}` },
      autosave: true,
      draft: true,
      ...as(superAdmin),
    })
    const named = (await entries('users', editor.id)).filter((e) => e.action === 'update')
    expect(named.some((e) => (e.changedFields as string[] | null)?.includes('name'))).toBe(true)
  })

  it('records an unpublish while a draft is pending', async () => {
    const live = await payload.create({
      collection: 'articles',
      data: {
        titleAr: `مقالة ${tag} حية`,
        primaryNode: node.id,
        ...ready,
        _status: 'published',
      } as Article,
      ...as(superAdmin),
    })
    await payload.update({
      collection: 'articles',
      id: live.id,
      data: { summary: `ملخص ${tag}` },
      draft: true,
      ...as(superAdmin),
    })
    await payload.update({
      collection: 'articles',
      id: live.id,
      data: { _status: 'draft' },
      ...as(superAdmin),
    })
    expect((await actions('articles', live.id)).at(-1)).toBe('unpublish')
  })

  it('names a password change without its value, and logs invites and resets by name', async () => {
    await payload.update({
      collection: 'users',
      id: editor.id,
      data: { password: 'a-New-Password-For-Audit-77' },
      ...as(editor),
    })
    // The account's own creation (by the test setup, with no one signed in) comes first.
    const log = await entries('users', editor.id)
    const [created] = log
    const change = log[log.length - 1]
    expect(created.action).toBe('create')
    expect(created.actor ?? null).toBeNull()
    expect(created.actorEmail).toBe('النظام')
    expect(change.action).toBe('update')
    expect(change.changedFields).toEqual(['password'])
    expect(JSON.stringify(change)).not.toContain('a-New-Password-For-Audit-77')

    const send = vi.spyOn(payload, 'sendEmail').mockResolvedValue(undefined)
    try {
      const req = await createLocalReq({ user: verified(editor) }, payload)
      const { user } = await inviteAccount(req, { email: email('invited') })
      // The set-password token written by the invite is not an update of its own.
      expect(await actions('users', user.id)).toEqual(['create', 'invite'])
      expect((await entries('users', user.id))[1].actor).toBe(editor.id)
    } finally {
      send.mockRestore()
    }
  })

  it('records sign-ins and password resets', async () => {
    await payload.login({
      collection: 'users',
      data: { email: email('admin'), password: PASSWORD },
    })
    await auditSettled()
    const [login] = (await entries('users', superAdmin.id)).filter((e) => e.action === 'login')
    expect(login.actor).toBe(superAdmin.id)

    const token = await payload.forgotPassword({
      collection: 'users',
      data: { email: email('admin') },
      disableEmail: true,
      overrideAccess: true,
    })
    await payload.resetPassword({
      collection: 'users',
      data: { token: token as string, password: 'Reset-Audit-Password-88' },
      overrideAccess: true,
    })
    await auditSettled()
    expect(await actions('users', superAdmin.id)).toContain('passwordReset')
  })

  it('is read by Super Admin only, and written by no one through the API', async () => {
    const seen = await payload.find({ collection: 'audit-log', limit: 1, ...as(superAdmin) })
    expect(seen.totalDocs).toBeGreaterThan(0)
    await expect(
      payload.find({ collection: 'audit-log', limit: 1, ...as(editor) }),
    ).rejects.toThrow()
    // Without 2FA, not even Super Admin.
    await expect(
      payload.find({
        collection: 'audit-log',
        limit: 1,
        user: { ...superAdmin, _strategy: 'local-jwt' } as User,
        overrideAccess: false,
      }),
    ).rejects.toThrow()

    const [entry] = seen.docs
    await expect(
      payload.create({
        collection: 'audit-log',
        data: { action: 'login', entity: 'users' },
        ...as(superAdmin),
      }),
    ).rejects.toThrow()
    await expect(
      payload.update({
        collection: 'audit-log',
        id: entry.id,
        data: { actorEmail: 'someone@else.test' },
        ...as(superAdmin),
      }),
    ).rejects.toThrow()
    await expect(
      payload.delete({ collection: 'audit-log', id: entry.id, ...as(superAdmin) }),
    ).rejects.toThrow()
  })
})

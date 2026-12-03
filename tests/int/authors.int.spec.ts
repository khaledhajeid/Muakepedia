import { getPayload, type Payload } from 'payload'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'

import config from '@/payload.config'
import type { Author, User } from '@/payload-types'

/*
 * Authors (P1-09): public profiles with a private email, Arabic slugs that survive a
 * rename, validated ORCID iDs, and who may manage them, against the real database.
 */

const PASSWORD = 'int-Local-Only-Pass-1!'
const tag = `authors-${Date.now()}`
const email = (name: string) => `${tag}-${name}@example.test`
// Arabic names unique to this run, so slugs never collide with real or earlier rows.
const run = String(Date.now()).replace(/\d/g, (d) => '٠١٢٣٤٥٦٧٨٩'[Number(d)])
const name = (n: string) => `${n} ${run}`
const ORCID = '0000-0002-1825-0097'

let payload: Payload
let superAdmin: User
let editor: User
let reviewer: User

const verified = (user: User) => ({ ...user, _strategy: 'totp' }) as User
const as = (user: User) => ({ user: verified(user), overrideAccess: false as const })
const anonymous = { overrideAccess: false as const }

const rejectsOn = (promise: Promise<unknown>, path: string) =>
  expect(promise).rejects.toMatchObject({ data: { errors: [expect.objectContaining({ path })] } })

const author = (data: Partial<Author>, user = editor) =>
  payload.create({
    collection: 'authors',
    data: { nameAr: name('مؤلف'), nameEn: `Author ${tag}`, ...data } as Author,
    ...as(user),
  })

describe('Authors', () => {
  beforeAll(async () => {
    payload = await getPayload({ config: await config })
    await payload.delete({
      collection: 'authors',
      where: { orcid: { equals: ORCID } },
      overrideAccess: true,
    })
    const seed = (n: string, data: Partial<User>) =>
      payload.create({
        collection: 'users',
        data: { email: email(n), password: PASSWORD, role: 'reviewer', ...data },
        overrideAccess: true,
      })
    superAdmin = await seed('super', { role: 'superAdmin' })
    editor = await seed('editor', { role: 'editor' })
    reviewer = await seed('reviewer', { role: 'reviewer', supervisor: editor.id })
  })

  afterAll(async () => {
    await payload.delete({
      collection: 'authors',
      where: { nameEn: { like: tag } },
      overrideAccess: true,
    })
    await payload.delete({
      collection: 'users',
      where: { email: { like: `${tag}-` } },
      overrideAccess: true,
    })
  })

  describe('profiles', () => {
    it('makes an Arabic slug from the name and keeps it through a rename', async () => {
      const created = await author({ nameAr: `  د. مُحمّـد ${run} ` })
      expect(created.nameAr).toBe(`د. مُحمّـد ${run}`)
      expect(created.slug).toBe(`د-محمد-${run}`)
      expect(created.nameKey).toBe(`د. محمد ${run}`)

      const renamed = await payload.update({
        collection: 'authors',
        id: created.id,
        data: { nameAr: `محمد علي ${run}` },
        ...as(editor),
      })
      expect(renamed.slug).toBe(created.slug)
      expect(renamed.nameKey).toBe(`محمد علي ${run}`)

      // Clearing the slug makes a new one from the current name.
      const cleared = await payload.update({
        collection: 'authors',
        id: created.id,
        data: { slug: '' },
        ...as(editor),
      })
      expect(cleared.slug).toBe(`محمد-علي-${run}`)
    })

    it('numbers namesakes, normalizes a chosen slug and refuses one already in use', async () => {
      const first = await author({ nameAr: name('سارة') })
      const second = await author({ nameAr: name('سارة') })
      expect(second.slug).toBe(`${first.slug}-2`)

      const chosen = await author({ slug: `  Sara Ahmed ${run}! ` })
      expect(chosen.slug).toBe(`sara-ahmed-${run}`)
      await rejectsOn(author({ slug: first.slug! }), 'slug')
      await rejectsOn(author({ slug: '—' }), 'slug')
    })

    it('stores a valid ORCID in its bare form and refuses wrong or repeated ones', async () => {
      const created = await author({ orcid: `https://orcid.org/${ORCID}` })
      expect(created.orcid).toBe(ORCID)
      await rejectsOn(author({ orcid: '0000-0002-1825-0098' }), 'orcid')
      await rejectsOn(author({ orcid: ORCID }), 'orcid')

      const cleared = await payload.update({
        collection: 'authors',
        id: created.id,
        data: { orcid: '' },
        ...as(editor),
      })
      expect(cleared.orcid).toBeNull()
    })
  })

  describe('access', () => {
    it('the public reads profiles but never the email; staff read it', async () => {
      const created = await author({ email: ` ${tag}-Writer@Example.test ` })
      expect(created.email).toBe(`${tag}-writer@example.test`)

      const pub = await payload.findByID({ collection: 'authors', id: created.id, ...anonymous })
      expect(pub).toMatchObject({ nameAr: created.nameAr, slug: created.slug })
      expect(pub).not.toHaveProperty('email')

      const staff = await payload.findByID({
        collection: 'authors',
        id: created.id,
        ...as(reviewer),
      })
      expect(staff.email).toBe(created.email)

      // A password-only session (no 2FA yet) is not staff for this purpose.
      const half = await payload.findByID({
        collection: 'authors',
        id: created.id,
        user: { ...reviewer, _strategy: 'local-jwt' } as User,
        overrideAccess: false,
      })
      expect(half).not.toHaveProperty('email')

      // Nor can it probe for an address by filtering on it.
      await expect(
        payload.find({
          collection: 'authors',
          where: { email: { equals: created.email } },
          ...anonymous,
        }),
      ).rejects.toThrow('email')
    })

    it('editors and the Super Admin manage authors; reviewers and the public only read', async () => {
      const created = await author({}, superAdmin)
      await expect(author({}, reviewer)).rejects.toThrow()
      await expect(
        payload.create({ collection: 'authors', data: { nameAr: name('زائر') }, ...anonymous }),
      ).rejects.toThrow()
      await expect(
        payload.update({
          collection: 'authors',
          id: created.id,
          data: { bio: 'x' },
          ...as(reviewer),
        }),
      ).rejects.toThrow()
      await expect(
        payload.create({
          collection: 'authors',
          data: { nameAr: name('بلا تحقق') },
          user: { ...editor, _strategy: 'local-jwt' } as User,
          overrideAccess: false,
        }),
      ).rejects.toThrow()
    })

    it('only the Super Admin deletes an author', async () => {
      const created = await author({})
      await expect(
        payload.delete({ collection: 'authors', id: created.id, ...as(editor) }),
      ).rejects.toThrow()
      await payload.delete({ collection: 'authors', id: created.id, ...as(superAdmin) })
    })
  })
})

import { getPayload, type Payload } from 'payload'
import sharp from 'sharp'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'

import { relationId } from '@/access/roles'
import config from '@/payload.config'
import type { Media, User } from '@/payload-types'

/*
 * Media (P1-10): mandatory alt/credit/license, generated sizes, and reviewer uploads that
 * wait for an editor, against the real database. Files go to local disk here (no R2_BUCKET).
 */

const PASSWORD = 'int-Local-Only-Pass-1!'
const tag = `media-${Date.now()}`
const email = (name: string) => `${tag}-${name}@example.test`

let payload: Payload
let editor: User
let reviewer: User
let otherReviewer: User

const verified = (user: User) => ({ ...user, _strategy: 'totp' }) as User
const as = (user: User) => ({ user: verified(user), overrideAccess: false as const })
const anonymous = { overrideAccess: false as const }

const rejectsOn = (promise: Promise<unknown>, path: string) =>
  expect(promise).rejects.toMatchObject({ data: { errors: [expect.objectContaining({ path })] } })

const png = async (width: number, height: number) =>
  sharp({ create: { width, height, channels: 3, background: '#7a1f2b' } })
    .png()
    .toBuffer()

const file = async (name: string, width = 900, height = 600) => {
  const data = await png(width, height)
  return { data, mimetype: 'image/png', name: `${tag}-${name}.png`, size: data.length }
}

const upload = async (user: User, data: Partial<Media> = {}, name = 'image') =>
  payload.create({
    collection: 'media',
    data: { alt: `صورة ${tag}`, credit: 'موسوعة مُواكب', license: 'own', ...data } as Media,
    file: await file(name),
    ...as(user),
  })

describe('Media', () => {
  beforeAll(async () => {
    payload = await getPayload({ config: await config })
    const seed = (n: string, data: Partial<User>) =>
      payload.create({
        collection: 'users',
        data: { email: email(n), password: PASSWORD, role: 'reviewer', ...data },
        overrideAccess: true,
      })
    editor = await seed('editor', { role: 'editor' })
    reviewer = await seed('reviewer', { supervisor: editor.id })
    otherReviewer = await seed('reviewer2', { supervisor: editor.id })
  })

  afterAll(async () => {
    await payload.delete({
      collection: 'media',
      where: { filename: { like: tag } },
      overrideAccess: true,
    })
    await payload.delete({
      collection: 'users',
      where: { email: { like: `${tag}-` } },
      overrideAccess: true,
    })
  })

  it('requires alt text, a credit and a license', async () => {
    for (const path of ['alt', 'credit', 'license'] as const) {
      await rejectsOn(
        payload.create({
          collection: 'media',
          data: {
            alt: 'نص',
            credit: 'نسبة',
            license: 'own',
            [path]: undefined,
          } as unknown as Media,
          file: await file(`missing-${path}`),
          ...as(editor),
        }),
        path,
      )
    }
  })

  it('rejects a source link that is not http(s)', async () => {
    await rejectsOn(upload(editor, { sourceUrl: 'javascript:alert(1)' }, 'bad-source'), 'sourceUrl')
    const ok = await upload(editor, { sourceUrl: 'https://commons.wikimedia.org/' }, 'source')
    expect(ok.sourceUrl).toBe('https://commons.wikimedia.org/')
  })

  it('makes the article sizes and caps the original', async () => {
    const doc = await payload.create({
      collection: 'media',
      data: { alt: 'لوحة كبيرة', credit: 'موسوعة مُواكب', license: 'own' } as Media,
      file: await file('large', 3200, 2000),
      ...as(editor),
    })
    expect(doc.width).toBe(2560)
    expect(doc.height).toBe(1600)
    expect(doc.sizes?.thumbnail).toMatchObject({ width: 400, height: 300, mimeType: 'image/webp' })
    expect(doc.sizes?.card).toMatchObject({ width: 768, mimeType: 'image/webp' })
    expect(doc.sizes?.feature).toMatchObject({ width: 1600, mimeType: 'image/webp' })
    expect(doc.sizes?.og).toMatchObject({ width: 1200, height: 630, mimeType: 'image/jpeg' })
  })

  it('refuses SVG and other non-raster files', async () => {
    const svg = Buffer.from(
      '<svg xmlns="http://www.w3.org/2000/svg"><script>alert(1)</script></svg>',
    )
    await expect(
      payload.create({
        collection: 'media',
        data: { alt: 'رسم', credit: 'نسبة', license: 'own' } as Media,
        file: { data: svg, mimetype: 'image/svg+xml', name: `${tag}-x.svg`, size: svg.length },
        ...as(editor),
      }),
    ).rejects.toThrow()
  })

  it('refuses a file whose contents are not what its name and type say', async () => {
    const page = Buffer.from('<!doctype html><script>alert(1)</script>')
    const image = await png(20, 20)
    for (const [data, name] of [
      [page, 'page.png'],
      [image, 'image.html'],
    ] as const) {
      await rejectsOn(
        payload.create({
          collection: 'media',
          data: { alt: 'صورة', credit: 'نسبة', license: 'own' } as Media,
          file: { data, mimetype: 'image/png', name: `${tag}-${name}`, size: data.length },
          ...as(editor),
        }),
        'file',
      )
    }
  })

  it("approves editors' uploads at once and records the uploader", async () => {
    const doc = await upload(editor, {}, 'editor')
    expect(doc.status).toBe('approved')
    expect(relationId(doc.uploadedBy)).toBe(editor.id)
    expect((await payload.findByID({ collection: 'media', id: doc.id, ...anonymous })).id).toBe(
      doc.id,
    )
  })

  describe('reviewer uploads', () => {
    let pending: Media

    beforeAll(async () => {
      // Asking for `approved` changes nothing: a reviewer's upload always waits.
      pending = await upload(reviewer, { status: 'approved' }, 'reviewer')
    })

    it('wait for approval, hidden from readers', async () => {
      expect(pending.status).toBe('pending')
      await expect(
        payload.findByID({ collection: 'media', id: pending.id, ...anonymous }),
      ).rejects.toThrow()
      const listed = await payload.find({
        collection: 'media',
        where: { id: { equals: pending.id } },
        ...anonymous,
      })
      expect(listed.totalDocs).toBe(0)
      // Staff still see it.
      const seen = await payload.findByID({ collection: 'media', id: pending.id, ...as(editor) })
      expect(seen.status).toBe('pending')
    })

    it("hide the uploader's account from readers", async () => {
      const approved = await upload(editor, {}, 'uploader-hidden')
      const doc = await payload.findByID({ collection: 'media', id: approved.id, ...anonymous })
      expect(doc.uploadedBy).toBeUndefined()
    })

    it('can be corrected by their uploader, but not approved', async () => {
      const edited = await payload.update({
        collection: 'media',
        id: pending.id,
        data: { alt: 'نص أدق', status: 'approved' },
        ...as(reviewer),
      })
      expect(edited.alt).toBe('نص أدق')
      expect(edited.status).toBe('pending')
    })

    it("can't be changed or removed by another reviewer", async () => {
      await expect(
        payload.update({
          collection: 'media',
          id: pending.id,
          data: { alt: 'تخريب' },
          ...as(otherReviewer),
        }),
      ).rejects.toThrow()
      await expect(
        payload.delete({ collection: 'media', id: pending.id, ...as(otherReviewer) }),
      ).rejects.toThrow()
    })

    it('go public once an editor approves them, and the reviewer can no longer change them', async () => {
      const approved = await payload.update({
        collection: 'media',
        id: pending.id,
        data: { status: 'approved' },
        ...as(editor),
      })
      expect(approved.status).toBe('approved')
      expect(
        (await payload.findByID({ collection: 'media', id: pending.id, ...anonymous })).id,
      ).toBe(pending.id)
      await expect(
        payload.update({
          collection: 'media',
          id: pending.id,
          data: { alt: 'بعد الاعتماد' },
          ...as(reviewer),
        }),
      ).rejects.toThrow()
      await expect(
        payload.delete({ collection: 'media', id: pending.id, ...as(reviewer) }),
      ).rejects.toThrow()
    })

    it('can be withdrawn by their uploader while pending', async () => {
      const draft = await upload(reviewer, {}, 'withdrawn')
      await payload.delete({ collection: 'media', id: draft.id, ...as(reviewer) })
      const left = await payload.count({
        collection: 'media',
        where: { id: { equals: draft.id } },
        overrideAccess: true,
      })
      expect(left.totalDocs).toBe(0)
    })
  })

  it('keeps every upload behind a signed-in, active account', async () => {
    await expect(
      payload.create({
        collection: 'media',
        data: { alt: 'نص', credit: 'نسبة', license: 'own' } as Media,
        file: await file('anon'),
        ...anonymous,
      }),
    ).rejects.toThrow()
    await payload.update({
      collection: 'users',
      id: otherReviewer.id,
      data: { active: false },
      overrideAccess: true,
    })
    await expect(upload({ ...otherReviewer, active: false }, {}, 'inactive')).rejects.toThrow()
  })
})

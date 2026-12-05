import { getPayload, type Payload } from 'payload'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'

import config from '@/payload.config'
import type { Document, EditorialPolicy, TeamMember, User } from '@/payload-types'

/*
 * Site pages and settings (P1-17): globals and the team are read by the public and changed
 * by the Super Admin only; the editorial policy is versioned with an optional PDF; team
 * emails never reach visitors. Against the real database.
 */

const PASSWORD = 'int-Local-Only-Pass-1!'
const tag = `site-${Date.now()}`
const email = (name: string) => `${tag}-${name}@example.test`

let payload: Payload
let superAdmin: User
let editor: User

const verified = (user: User) => ({ ...user, _strategy: 'totp' }) as User
const as = (user: User) => ({ user: verified(user), overrideAccess: false as const })
const anonymous = { overrideAccess: false as const }

const pdf = (name: string) => {
  const data = Buffer.from(
    '%PDF-1.4\n1 0 obj<</Type/Catalog/Pages 2 0 R>>endobj\n2 0 obj<</Type/Pages/Kids[]/Count 0>>endobj\nxref\n0 3\n0000000000 65535 f \ntrailer<</Size 3/Root 1 0 R>>\nstartxref\n0\n%%EOF\n',
  )
  return { data, mimetype: 'application/pdf', name: `${tag}-${name}.pdf`, size: data.length }
}

const richText = (text: string) => ({
  root: {
    type: 'root',
    direction: 'rtl' as const,
    format: '' as const,
    indent: 0,
    version: 1,
    children: [
      {
        type: 'paragraph',
        direction: 'rtl' as const,
        format: '' as const,
        indent: 0,
        version: 1,
        children: [{ type: 'text', text, version: 1 }],
      },
    ],
  },
})

const globals = ['site-settings', 'home', 'about'] as const
const saved: Record<string, Record<string, unknown>> = {}
const started = new Date().toISOString()
let policy: Record<string, unknown>

describe('Site pages and settings', () => {
  beforeAll(async () => {
    payload = await getPayload({ config: await config })
    const seed = (n: string, data: Partial<User>) =>
      payload.create({
        collection: 'users',
        data: { email: email(n), password: PASSWORD, role: 'reviewer', ...data },
        overrideAccess: true,
      })
    superAdmin = await seed('admin', { role: 'superAdmin' })
    editor = await seed('editor', { role: 'editor' })
    for (const slug of globals) {
      const {
        id: _id,
        createdAt: _c,
        updatedAt: _u,
        globalType: _g,
        ...data
      } = (await payload.findGlobal({ slug, depth: 0, overrideAccess: true })) as unknown as Record<
        string,
        unknown
      >
      saved[slug] = data
    }
    policy = (await payload.findGlobal({
      slug: 'editorial-policy',
      depth: 0,
      overrideAccess: true,
    })) as unknown as Record<string, unknown>
  })

  afterAll(async () => {
    // Put the policy back as it was, behind the versioning rules, and drop this run's versions.
    const { id: _id, createdAt: _c, updatedAt: _u, globalType: _g, ...previous } = policy
    await payload.db.updateGlobal({ slug: 'editorial-policy', data: previous })
    await payload.db.deleteVersions({
      globalSlug: 'editorial-policy',
      where: { createdAt: { greater_than_equal: started } },
    })
    // Fields this suite sets are cleared first: a global never saved before has no values to restore.
    const touched: Record<string, Record<string, unknown>> = {
      'site-settings': { contactEmail: null, phone: null, socials: [] },
      home: { heroText: null },
      about: {},
    }
    for (const slug of globals) {
      await payload.updateGlobal({
        slug,
        data: { ...touched[slug], ...saved[slug] } as never,
        overrideAccess: true,
      })
    }
    await payload.delete({
      collection: 'team-members',
      where: { name: { like: tag } },
      overrideAccess: true,
    })
    await payload.delete({
      collection: 'users',
      where: { email: { like: `${tag}-` } },
      overrideAccess: true,
    })
  })

  it('the public reads the site settings, home and about; only Super Admin with 2FA edits', async () => {
    await payload.updateGlobal({
      slug: 'site-settings',
      data: {
        contactEmail: '  Info@Example.TEST ',
        phone: '+966 500000000',
        socials: [{ platform: 'x', url: 'https://x.com/example' }],
      },
      ...as(superAdmin),
    })
    const settings = await payload.findGlobal({ slug: 'site-settings', ...anonymous })
    expect(settings.contactEmail).toBe('info@example.test')
    expect(settings.socials?.[0]).toMatchObject({ platform: 'x', url: 'https://x.com/example' })

    const home = await payload.findGlobal({ slug: 'home', ...anonymous })
    expect(home.heroTitle).toBeTruthy()
    expect((await payload.findGlobal({ slug: 'about', ...anonymous })).title).toBeTruthy()

    for (const slug of globals) {
      await expect(
        payload.updateGlobal({ slug, data: {}, ...as(editor) }),
        `${slug} by an editor`,
      ).rejects.toThrow()
      await expect(
        payload.updateGlobal({ slug, data: {}, ...anonymous }),
        `${slug} by a visitor`,
      ).rejects.toThrow()
      await expect(
        payload.updateGlobal({
          slug,
          data: {},
          user: { ...superAdmin, _strategy: 'local-jwt' } as User,
          overrideAccess: false,
        }),
        `${slug} without 2FA`,
      ).rejects.toThrow()
    }
  })

  it('refuses malformed contacts and any link that is not https', async () => {
    for (const data of [
      { contactEmail: 'not-an-email' },
      { phone: 'call us' },
      { socials: [{ platform: 'x' as const, url: 'javascript:alert(1)' }] },
      { socials: [{ platform: 'x' as const, url: 'http://x.com/example' }] },
    ]) {
      await expect(
        payload.updateGlobal({ slug: 'site-settings', data, ...as(superAdmin) }),
        JSON.stringify(data),
      ).rejects.toThrow()
    }
  })

  it('publishes the editorial policy by version, and visitors never see drafts', async () => {
    const published = (data: Partial<EditorialPolicy>) =>
      payload.updateGlobal({
        slug: 'editorial-policy',
        data: { _status: 'published', ...data },
        ...as(superAdmin),
      })
    const version = `9.${Date.now() % 1000}`
    await published({
      versionLabel: version,
      effectiveDate: '2026-12-01T00:00:00.000Z',
      body: richText(`نص ${tag}`),
    })

    // A draft of the next text stays out of sight.
    await payload.updateGlobal({
      slug: 'editorial-policy',
      data: { body: richText(`مسودة ${tag}`) },
      draft: true,
      ...as(superAdmin),
    })
    for (const draft of [false, true]) {
      const seen = await payload.findGlobal({ slug: 'editorial-policy', draft, ...anonymous })
      expect(JSON.stringify(seen.body)).toContain(`نص ${tag}`)
      expect(JSON.stringify(seen.body)).not.toContain(`مسودة ${tag}`)
    }

    // New text under the same number is refused; a new number publishes it.
    await expect(published({ body: richText(`مسودة ${tag}`) })).rejects.toThrow()
    await published({ versionLabel: `${version}.1`, body: richText(`مسودة ${tag}`) })
    const live = await payload.findGlobal({ slug: 'editorial-policy', ...anonymous })
    expect(live.versionLabel).toBe(`${version}.1`)

    // Nor by publishing a changed draft with the status alone.
    await payload.updateGlobal({
      slug: 'editorial-policy',
      data: { body: richText(`مسودة ثانية ${tag}`) },
      draft: true,
      ...as(superAdmin),
    })
    await expect(published({})).rejects.toThrow()
    expect(
      JSON.stringify((await payload.findGlobal({ slug: 'editorial-policy', ...anonymous })).body),
    ).not.toContain(`مسودة ثانية ${tag}`)

    await expect(published({ versionLabel: 'v2' })).rejects.toThrow()
    await expect(published({ versionLabel: '10.0' }).then(() => true)).resolves.toBe(true)
    await expect(
      payload.updateGlobal({ slug: 'editorial-policy', data: {}, ...as(editor) }),
    ).rejects.toThrow()
    await expect(
      payload.findGlobalVersions({ slug: 'editorial-policy', ...anonymous }),
    ).rejects.toThrow()
  })

  it('attaches a PDF, which only Super Admin uploads and which stays while attached', async () => {
    const upload = (user: User, file = pdf('policy')) =>
      payload.create({
        collection: 'documents',
        data: { title: `السياسة ${tag}` },
        file,
        ...as(user),
      })
    await expect(upload(editor)).rejects.toThrow()
    const html = Buffer.from('<html><script>alert(1)</script></html>')
    await expect(
      upload(superAdmin, {
        data: html,
        mimetype: 'text/html',
        name: `${tag}.html`,
        size: html.length,
      }),
    ).rejects.toThrow()

    const doc: Document = await upload(superAdmin)
    expect(doc.mimeType).toBe('application/pdf')
    const current = await payload.findGlobal({ slug: 'editorial-policy', overrideAccess: true })
    await payload.updateGlobal({
      slug: 'editorial-policy',
      data: { pdf: doc.id },
      draft: true,
      ...as(superAdmin),
    })
    await expect(
      payload.delete({ collection: 'documents', id: doc.id, ...as(superAdmin) }),
    ).rejects.toThrow()

    // Detached again, it can go.
    await payload.updateGlobal({
      slug: 'editorial-policy',
      data: { pdf: (current.pdf as number | null) ?? null },
      draft: true,
      ...as(superAdmin),
    })
    await payload.delete({ collection: 'documents', id: doc.id, ...as(superAdmin) })
  })

  it('shows visitors only members who agreed, and never their email', async () => {
    const member = (name: string, data: Partial<TeamMember>) =>
      payload.create({
        collection: 'team-members',
        data: { name: `${name} ${tag}`, group: 'editorial', ...data },
        ...as(superAdmin),
      })
    await member('ظاهر', { listed: true, email: ' Shown@Example.TEST', contactable: true })
    await member('مخفي', { listed: false })
    await member('ثالث', { listed: true })
    await expect(
      payload.create({
        collection: 'team-members',
        data: { name: `ممنوع ${tag}`, group: 'editorial' },
        ...as(editor),
      }),
    ).rejects.toThrow()

    const visible = await payload.find({
      collection: 'team-members',
      where: { name: { like: tag } },
      ...anonymous,
    })
    expect(visible.docs.map((d) => d.name).sort()).toEqual([`ظاهر ${tag}`, `ثالث ${tag}`].sort())
    for (const doc of visible.docs) expect(doc.email).toBeUndefined()

    const staff = await payload.find({
      collection: 'team-members',
      where: { name: { equals: `ظاهر ${tag}` } },
      ...as(editor),
    })
    expect(staff.docs[0]?.email).toBe('shown@example.test')

    // Nor can a visitor find a member by their email.
    await expect(
      payload.find({
        collection: 'team-members',
        where: { email: { like: 'shown' } },
        ...anonymous,
      }),
    ).rejects.toThrow()
  })

  it('records changes to the site pages in the audit log', async () => {
    await payload.updateGlobal({
      slug: 'home',
      data: { heroText: `تعريف ${tag}` },
      ...as(superAdmin),
    })
    const { docs } = await payload.find({
      collection: 'audit-log',
      where: { entity: { equals: 'home' } },
      sort: '-createdAt',
      limit: 1,
      depth: 0,
      overrideAccess: true,
    })
    expect(docs[0]).toMatchObject({ action: 'update', actor: superAdmin.id })
    expect(docs[0]?.changedFields).toContain('heroText')
  })
})

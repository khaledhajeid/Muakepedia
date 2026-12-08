import { createLocalReq, getPayload, type Payload } from 'payload'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'

import { relationId } from '@/access/roles'
import { referenceImportEndpoint } from '@/endpoints/referenceImport'
import config from '@/payload.config'
import type { Reference, User } from '@/payload-types'

/*
 * References (P1-11): structured fields turned into CSL-JSON, normalized identifiers with
 * duplicate DOIs refused, type-dependent requirements, and who may change what, against
 * the real database. P2-09: source tier, access date and archived copy of web pages, the
 * house-style entry, and the import endpoint.
 */

const PASSWORD = 'int-Local-Only-Pass-1!'
const tag = `references-${Date.now()}`
const email = (name: string) => `${tag}-${name}@example.test`
const DOI = `10.5555/${tag}`

let payload: Payload
let editor: User
let reviewer: User
let otherReviewer: User

const verified = (user: User) => ({ ...user, _strategy: 'totp' }) as User
const as = (user: User) => ({ user: verified(user), overrideAccess: false as const })
const anonymous = { overrideAccess: false as const }

const rejectsOn = (promise: Promise<unknown>, path: string) =>
  expect(promise).rejects.toMatchObject({ data: { errors: [expect.objectContaining({ path })] } })

const reference = (data: Partial<Reference>, user = editor) =>
  payload.create({
    collection: 'references',
    data: { type: 'book', tier: '1', title: `كتاب ${tag}`, ...data } as Reference,
    ...as(user),
  })

describe('References', () => {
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
      collection: 'references',
      where: { title: { like: tag } },
      overrideAccess: true,
    })
    await payload.delete({
      collection: 'users',
      where: { email: { like: `${tag}-` } },
      overrideAccess: true,
    })
  })

  it('derives the CSL-JSON item, a readable label and the sort key', async () => {
    const doc = await reference({
      type: 'article-journal',
      title: `Glucose signalling ${tag}`,
      language: 'en',
      contributors: [
        { role: 'author', kind: 'person', family: 'Smith', given: 'Jane' },
        { role: 'editor', kind: 'organization', name: 'WHO' },
      ],
      year: 2020,
      month: 2,
      day: 29,
      containerTitle: 'Nature',
      volume: '580',
      page: '45–67',
      publisher: 'not used by journal articles',
      doi: `https://doi.org/${DOI.toUpperCase()}`,
      issn: '00280836',
    })
    expect(doc.doi).toBe(DOI)
    expect(doc.issn).toBe('0028-0836')
    expect(doc.label).toBe(`Smith، 2020 — Glucose signalling ${tag}`)
    expect(doc.sortKey).toBe(`smith 2020 glucose signalling ${tag}`)
    expect(doc.csl).toEqual({
      id: String(doc.id),
      type: 'article-journal',
      title: `Glucose signalling ${tag}`,
      language: 'en',
      author: [{ family: 'Smith', given: 'Jane' }],
      editor: [{ literal: 'WHO' }],
      issued: { 'date-parts': [[2020, 2, 29]] },
      'container-title': 'Nature',
      volume: '580',
      page: '45–67',
      DOI,
      ISSN: '0028-0836',
    })
    expect(relationId(doc.createdBy as number)).toBe(editor.id)

    // Public, without the account that added it.
    const seen = await payload.findByID({ collection: 'references', id: doc.id, ...anonymous })
    expect(seen.csl).toEqual(doc.csl)
    expect(seen.createdBy).toBeUndefined()
  })

  it('keeps the CSL item in step with edits', async () => {
    const doc = await reference({ title: `مقدمة ابن خلدون ${tag}`, year: 2004 })
    expect(doc.label).toBe(`مقدمة ابن خلدون ${tag}، 2004`)
    const updated = await payload.update({
      collection: 'references',
      id: doc.id,
      data: {
        contributors: [{ role: 'author', kind: 'person', family: 'ابن خلدون' }],
        publisher: 'دار يعرب',
        year: null,
      },
      ...as(editor),
    })
    expect(updated.label).toBe(`ابن خلدون، د.ت — مقدمة ابن خلدون ${tag}`)
    expect(updated.csl).toMatchObject({ author: [{ family: 'ابن خلدون' }], publisher: 'دار يعرب' })
    expect(updated.csl).not.toHaveProperty('issued')
  })

  it('refuses a DOI already in the library, in any spelling', async () => {
    await rejectsOn(reference({ title: `نسخة ${tag}`, doi: `doi:${DOI}` }), 'doi')
  })

  it('checks identifiers, links and dates', async () => {
    await rejectsOn(reference({ doi: '10.12/x' }), 'doi')
    await rejectsOn(reference({ isbn: '978-0-306-40615-8' }), 'isbn')
    await rejectsOn(reference({ issn: '0028-0837' }), 'issn')
    await rejectsOn(reference({ url: 'javascript:alert(1)' }), 'url')
    // Malformed addresses get the field's message, not a server error.
    await rejectsOn(reference({ url: 'example.org/page' }), 'url')
    await rejectsOn(reference({ archiveUrl: 'http://' }), 'archiveUrl')
    await rejectsOn(reference({ doi: '10.1234/x"onmouseover="alert(1)' }), 'doi')
    const quoted = await reference({ url: 'https://a.example/"x" y' })
    expect(quoted.url).toBe('https://a.example/%22x%22%20y')
    await rejectsOn(reference({ year: 2023, month: 2, day: 29 }), 'day')
    await rejectsOn(reference({ year: 2023, day: 5 }), 'day')
    await rejectsOn(reference({ year: new Date().getUTCFullYear() + 5 }), 'year')
    const ok = await reference({ isbn: 'ISBN 978-0-306-40615-7' })
    expect(ok.isbn).toBe('9780306406157')
  })

  it('requires what each type is cited by', async () => {
    await rejectsOn(reference({ type: 'article-journal' }), 'containerTitle')
    await rejectsOn(reference({ type: 'chapter' }), 'containerTitle')
    await rejectsOn(reference({ type: 'webpage' }), 'url')
    await rejectsOn(
      reference({ contributors: [{ role: 'author', kind: 'person', given: 'جين' }] }),
      'contributors.0.family',
    )
    await rejectsOn(
      reference({ contributors: [{ role: 'author', kind: 'organization' }] }),
      'contributors.0.name',
    )
    const page = await reference({
      type: 'webpage',
      url: 'https://www.who.int/',
      accessed: '2026-11-30T00:00:00.000Z',
    })
    expect(page.csl).toMatchObject({ URL: 'https://www.who.int/', accessed: expect.any(Object) })
  })

  it('requires a source tier', async () => {
    await rejectsOn(reference({ tier: null }), 'tier')
    expect((await reference({ title: `مرجع ثانوي ${tag}`, tier: '2' })).tier).toBe('2')
  })

  it('wants a web page’s access date, and keeps its archived copy', async () => {
    const page = { type: 'webpage' as const, url: 'https://www.who.int/ar/' }
    await rejectsOn(reference(page), 'accessed')
    await rejectsOn(
      reference({ ...page, accessed: '2026-11-30T00:00:00.000Z', archiveUrl: 'ftp://x/y' }),
      'archiveUrl',
    )
    const doc = await reference({
      ...page,
      accessed: '2026-11-30T00:00:00.000Z',
      archiveUrl: ' https://web.archive.org/web/2026/https://www.who.int/ar/ ',
    })
    expect(doc.archiveUrl).toBe('https://web.archive.org/web/2026/https://www.who.int/ar/')
    expect(doc.csl).toMatchObject({ custom: { 'archived-url': doc.archiveUrl } })
  })

  it('renders the entry in the house style, APA 7 adapted for Arabic', async () => {
    const doc = await reference({
      title: `القانون في الطب ${tag}`,
      language: 'ar',
      contributors: [{ role: 'author', kind: 'person', family: 'ابن سينا', given: 'الحسين' }],
      year: 1999,
      publisher: 'دار الكتب العلمية',
      edition: '2',
    })
    expect(doc.apa).toBe(
      `ابن سينا، الحسين. (1999). القانون في الطب ${tag} (ط. 2). دار الكتب العلمية.`,
    )
    const updated = await payload.update({
      collection: 'references',
      id: doc.id,
      data: { year: null },
      ...as(editor),
    })
    expect(updated.apa).toContain('(د.ت)')
  })

  describe('import', () => {
    const call = async (user: User | null, input: unknown) => {
      const req = await createLocalReq({ user: user ?? undefined }, payload)
      req.json = async () => ({ input })
      const res = await referenceImportEndpoint.handler(req)
      return { status: res.status, body: (await res.json()) as Record<string, unknown> }
    }

    it('fills the form from BibTeX without saving anything', async () => {
      const title = `Imported ${tag}`
      const { status, body } = await call(
        verified(reviewer),
        `@book{k, author={Darwin, Charles}, title={${title}}, publisher={Murray}, year={1859}}`,
      )
      expect(status).toBe(200)
      expect(body).toMatchObject({
        data: { type: 'book', title, year: 1859, publisher: 'Murray' },
        existing: null,
      })
      const { totalDocs } = await payload.count({
        collection: 'references',
        where: { title: { equals: title } },
      })
      expect(totalDocs).toBe(0)
    })

    it('names the reference already holding the DOI', async () => {
      const { body } = await call(
        verified(editor),
        `@article{k, title={x}, journal={y}, doi={${DOI.toUpperCase()}}}`,
      )
      expect(body.existing).toMatchObject({ id: expect.any(Number) })
    })

    it('explains what it could not read', async () => {
      const { status, body } = await call(verified(editor), 'not a reference')
      expect(status).toBe(400)
      expect(body.message).toMatch(/DOI/)
    })

    it('is for active staff in a verified session only', async () => {
      const bib = '@book{k, title={x}}'
      expect((await call(null, bib)).status).toBe(403)
      const unverified = { ...editor, hasTotp: true, _strategy: 'local-jwt' } as User
      expect((await call(unverified, bib)).status).toBe(403)
      const inactive = { ...verified(editor), active: false } as User
      expect((await call(inactive, bib)).status).toBe(403)
    })
  })

  describe('access', () => {
    let own: Reference

    beforeAll(async () => {
      own = await reference({ title: `مرجع المراجِع ${tag}` }, reviewer)
    })

    it('lets reviewers add references and correct their own', async () => {
      expect(relationId(own.createdBy as number)).toBe(reviewer.id)
      const edited = await payload.update({
        collection: 'references',
        id: own.id,
        data: { edition: '2' },
        ...as(reviewer),
      })
      expect(edited.edition).toBe('2')
    })

    it("keeps reviewers off other people's references, and from deleting", async () => {
      const editors = await reference({ title: `مرجع المحرر ${tag}` })
      await expect(
        payload.update({
          collection: 'references',
          id: editors.id,
          data: { edition: '3' },
          ...as(reviewer),
        }),
      ).rejects.toThrow()
      await expect(
        payload.update({
          collection: 'references',
          id: own.id,
          data: { edition: '3' },
          ...as(otherReviewer),
        }),
      ).rejects.toThrow()
      await expect(
        payload.delete({ collection: 'references', id: own.id, ...as(reviewer) }),
      ).rejects.toThrow()
    })

    it('lets editors change and delete any reference', async () => {
      const edited = await payload.update({
        collection: 'references',
        id: own.id,
        data: { edition: '4' },
        ...as(editor),
      })
      expect(edited.edition).toBe('4')
      await payload.delete({ collection: 'references', id: own.id, ...as(editor) })
    })

    it('ignores attempts to set the derived fields or the creator', async () => {
      const doc = await reference(
        {
          title: `مزوّر ${tag}`,
          label: 'غير صحيح',
          csl: { type: 'book', title: 'x' },
          createdBy: editor.id,
        } as Partial<Reference>,
        reviewer,
      )
      expect(doc.label).toBe(`مزوّر ${tag}، د.ت`)
      expect(doc.csl).toMatchObject({ title: `مزوّر ${tag}` })
      expect(relationId(doc.createdBy as number)).toBe(reviewer.id)
    })

    it('refuses anonymous and inactive accounts', async () => {
      await expect(
        payload.create({
          collection: 'references',
          data: { type: 'book', title: `مجهول ${tag}` } as Reference,
          ...anonymous,
        }),
      ).rejects.toThrow()
      await payload.update({
        collection: 'users',
        id: otherReviewer.id,
        data: { active: false },
        overrideAccess: true,
      })
      await expect(
        reference({ title: `معطّل ${tag}` }, { ...otherReviewer, active: false }),
      ).rejects.toThrow()
    })
  })
})

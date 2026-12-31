import {
  createLocalReq,
  getPayload,
  type Payload,
  type PayloadRequest,
  type RequiredDataFromCollectionSlug,
} from 'payload'
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest'

import { auditState } from '@/dashboard/data'
import { checkLinks, LINK_CHECKS_SLUG } from '@/links/check'
import type { Outcome } from '@/links/rules'
import config from '@/payload.config'
import type { ClassificationNode, Reference, User } from '@/payload-types'

import { publishable } from '../helpers/checklist'
import { cleanupTree, codeMaker } from '../helpers/tree'

/*
 * The nightly check of external links (P5-07a), from the reference library and the text of
 * published articles to what an editor approves and readers are told. Nothing leaves this
 * machine: the request to each site and to the archive are stand-ins. Other suites share the
 * database, so the checks look at this suite's own addresses.
 */

const PASSWORD = 'int-Local-Only-Pass-1!'
const tag = `links-${Date.now()}`
const site = `https://${tag}.example.test`
const { next: nextCode, issued } = codeMaker()

let payload: Payload
let req: PayloadRequest
let users: Record<'superAdmin' | 'editor' | 'reviewer', User>
let page: Reference
let withDoi: Reference
let articleId: number

const verified = (user: User) => ({ ...user, _strategy: 'totp' }) as User
const as = (user: User) => ({ user: verified(user), overrideAccess: false as const })

const COPY = 'https://web.archive.org/web/20260102000000/https://example.test/gone'
const gone: Outcome = { ok: false, reason: 'notFound', http: 404 }
const fine: Outcome = { ok: true, http: 200 }

/** One night: this suite's addresses answer as given, everything else is fine. */
const night = (date: string, answers: Record<string, Outcome>, copy: string | null = COPY) => {
  const findCopy = vi.fn(async () => copy)
  return checkLinks(req, {
    now: new Date(date),
    tools: { probe: async (url) => answers[url] ?? fine, findCopy, pauseMs: 0 },
  }).then((run) => ({ run, findCopy }))
}

const row = async (url: string) =>
  (
    await payload.find({
      collection: LINK_CHECKS_SLUG,
      where: { url: { equals: url } },
      depth: 0,
      overrideAccess: true,
    })
  ).docs[0]

const reference = (id: number) =>
  payload.findByID({ collection: 'references', id, depth: 0, overrideAccess: true })

const text = (value: string) => ({
  type: 'text',
  text: value,
  version: 1,
  format: 0,
  mode: 'normal',
  style: '',
  detail: 0,
})
const link = (fields: object) => ({
  type: 'link',
  version: 3,
  id: 'l1',
  format: '',
  indent: 0,
  direction: 'rtl',
  fields: { newTab: false, ...fields },
  children: [text('رابط')],
})
const body = (...links: object[]) => ({
  root: {
    type: 'root',
    version: 1,
    direction: 'rtl' as const,
    format: '' as const,
    indent: 0,
    children: [
      {
        type: 'paragraph',
        version: 1,
        direction: 'rtl',
        format: '',
        indent: 0,
        textFormat: 0,
        textStyle: '',
        children: links,
      },
    ],
  },
})

describe('External link checks', () => {
  beforeAll(async () => {
    payload = await getPayload({ config: await config })
    req = await createLocalReq({}, payload)
    const ready = await publishable(payload)
    const node = (await payload.create({
      collection: 'classification-nodes',
      data: {
        code: nextCode(),
        nameAr: `مجال ${tag}`,
        nameEn: `Domain ${tag}`,
        level: 'L1',
        status: 'approved',
      } as RequiredDataFromCollectionSlug<'classification-nodes'>,
      overrideAccess: true,
    })) as ClassificationNode
    const user = (name: string, data: Partial<User>) =>
      payload.create({
        collection: 'users',
        data: {
          email: `${tag}-${name}@example.test`,
          password: PASSWORD,
          role: 'reviewer',
          ...data,
        },
        overrideAccess: true,
      })
    // First: in an empty database the first account is made Super Admin.
    const superAdmin = await user('admin', { role: 'superAdmin' })
    const editor = await user('editor', { role: 'editor', scopeNodes: [node.id] })
    users = {
      superAdmin,
      editor,
      reviewer: await user('reviewer', { supervisor: editor.id }),
    }
    const ref = (data: Partial<Reference>) =>
      payload.create({
        collection: 'references',
        data: {
          type: 'webpage',
          tier: '3',
          title: `صفحة ${tag}`,
          contributors: [{ role: 'author', kind: 'person', family: 'كاتب', given: 'أول' }],
          accessed: '2026-01-02T00:00:00.000Z',
          ...data,
        } as RequiredDataFromCollectionSlug<'references'>,
        overrideAccess: true,
      })
    page = await ref({ url: `${site}/gone#part` })
    withDoi = await ref({ type: 'article-journal', containerTitle: 'مجلة', doi: `10.5555/${tag}` })
    const target = await payload.create({
      collection: 'articles',
      data: {
        titleAr: `مقصد ${tag}`,
        primaryNode: node.id,
        ...ready,
        _status: 'published',
      } as RequiredDataFromCollectionSlug<'articles'>,
      overrideAccess: true,
    })
    const article = await payload.create({
      collection: 'articles',
      data: {
        titleAr: `مقالة ${tag}`,
        primaryNode: node.id,
        ...ready,
        body: body(
          link({ linkType: 'custom', url: `${site}/in-text` }),
          link({
            linkType: 'internal',
            doc: { relationTo: 'articles', value: target.id },
          }),
          link({ linkType: 'custom', url: 'mailto:someone@example.test' }),
        ),
        _status: 'draft',
      } as unknown as RequiredDataFromCollectionSlug<'articles'>,
      draft: true,
      overrideAccess: true,
    })
    articleId = article.id
  })

  afterAll(async () => {
    await payload.delete({
      collection: 'articles',
      where: { titleAr: { like: tag } },
      overrideAccess: true,
    })
    await payload.delete({
      collection: 'references',
      where: { id: { in: [page.id, withDoi.id] } },
      overrideAccess: true,
    })
    await payload.db.deleteMany({ collection: LINK_CHECKS_SLUG, where: { id: { exists: true } } })
    await cleanupTree(payload, { tag, codes: issued })
  })

  it('lists the library’s addresses and DOIs, and a text’s links once it is published', async () => {
    await night('2027-01-10T03:00:00Z', { [`${site}/gone`]: gone })
    expect(await row(`https://doi.org/10.5555/${tag}`)).toMatchObject({
      status: 'ok',
      references: [withDoi.id],
    })
    expect(await row(`${site}/in-text`)).toBeUndefined()
    // One bad night proves nothing.
    expect(await row(`${site}/gone`)).toMatchObject({ status: 'unverified', failures: 1 })
    expect((await reference(page.id)).urlDead).toBe(false)

    await payload.update({
      collection: 'articles',
      id: articleId,
      data: { _status: 'published' },
      overrideAccess: true,
    })
    await night('2027-01-10T04:00:00Z', {})
    expect(await row(`${site}/in-text`)).toMatchObject({ status: 'ok', articles: [articleId] })
    expect(
      await payload.count({ collection: LINK_CHECKS_SLUG, where: { url: { like: 'mailto' } } }),
    ).toEqual({ totalDocs: 0 })
  })

  it('marks the reference on the second night, and looks for a copy', async () => {
    const { findCopy } = await night('2027-01-11T03:00:00Z', { [`${site}/gone`]: gone })
    expect(findCopy).toHaveBeenCalledWith(`${site}/gone`, '2026-01-02T00:00:00.000Z')
    expect(await row(`${site}/gone`)).toMatchObject({
      status: 'broken',
      reason: 'notFound',
      httpStatus: 404,
      archiveUrl: COPY,
    })
    const marked = await reference(page.id)
    expect(marked).toMatchObject({ urlDead: true, archiveUrl: null, url: page.url })
    // The rest of the record is as it was, and nothing unapproved is shown.
    expect(marked.contributors).toEqual(page.contributors)
    expect(marked.csl).toEqual(page.csl)
  })

  it('shows editors and the Super Admin what is broken, and nobody else', async () => {
    const seen = async (user: User) =>
      auditState(await createLocalReq({ user: verified(user) as never }, payload))
    for (const user of [users.superAdmin, users.editor]) {
      const state = await seen(user)
      expect(state!.links.broken).toBeGreaterThan(0)
      expect(state!.items).toContainEqual(
        expect.objectContaining({ url: `${site}/gone`, copyFound: true }),
      )
    }
    expect(await seen(users.reviewer)).toBeNull()
  })

  it('names the reference that must be completed before it takes a copy', async () => {
    const { id } = await row(`${site}/gone`)
    const tier = (value: string | null) =>
      payload.db.updateOne({ collection: 'references', id: page.id, data: { tier: value } })
    // As one saved before source tiers existed.
    await tier(null)
    await expect(
      payload.update({
        collection: LINK_CHECKS_SLUG,
        id,
        data: { useArchive: true },
        ...as(users.editor),
      }),
    ).rejects.toMatchObject({
      data: {
        errors: [{ path: 'useArchive', message: expect.stringContaining(page.label!) }],
      },
    })
    expect(await row(`${site}/gone`)).toMatchObject({ useArchive: false })
    await tier('3')
  })

  it('writes the copy on the reference once an editor approves it', async () => {
    const { id } = await row(`${site}/gone`)
    const approve = (user: User) =>
      payload.update({
        collection: LINK_CHECKS_SLUG,
        id,
        data: { useArchive: true, archiveUrl: 'https://evil.test/', status: 'ok' },
        ...as(user),
      })
    await expect(approve(users.reviewer)).rejects.toThrow()
    await approve(users.editor)
    expect(await row(`${site}/gone`)).toMatchObject({
      useArchive: true,
      status: 'broken',
      archiveUrl: COPY,
    })
    const updated = await reference(page.id)
    expect(updated.archiveUrl).toBe(COPY)
    expect(updated.csl).toMatchObject({ custom: { 'archived-url': COPY, 'url-status': 'dead' } })
  })

  it('asks again when another reference comes to use the dead address', async () => {
    const second = await payload.create({
      collection: 'references',
      data: {
        type: 'webpage',
        tier: '3',
        title: `ثانية ${tag}`,
        contributors: [{ role: 'author', kind: 'person', family: 'كاتب', given: 'ثان' }],
        url: `${site}/gone`,
        accessed: '2026-01-02T00:00:00.000Z',
      } as RequiredDataFromCollectionSlug<'references'>,
      overrideAccess: true,
    })
    await night('2027-01-12T03:00:00Z', { [`${site}/gone`]: gone })
    const { id, useArchive, references } = await row(`${site}/gone`)
    expect(useArchive).toBe(false)
    expect(references).toEqual(expect.arrayContaining([page.id, second.id]))
    await payload.update({
      collection: LINK_CHECKS_SLUG,
      id,
      data: { useArchive: true },
      ...as(users.editor),
    })
    expect((await reference(second.id)).archiveUrl).toBe(COPY)
    await payload.delete({ collection: 'references', id: second.id, overrideAccess: true })
    await night('2027-01-13T03:00:00Z', { [`${site}/gone`]: gone })
    expect(await row(`${site}/gone`)).toMatchObject({ useArchive: true })
  })

  it('never looks for a copy of a DOI, whatever its registry last answered', async () => {
    const doi = `https://doi.org/10.5555/${tag}`
    const { id } = await row(doi)
    await payload.db.updateOne({
      collection: LINK_CHECKS_SLUG,
      id,
      data: { status: 'broken', failures: 2, nextCheckAt: '2027-01-14T00:00:00.000Z' },
    })
    const { findCopy } = await night('2027-01-14T03:00:00Z', {
      [doi]: { ok: false, reason: 'unreachable' },
    })
    expect(await row(doi)).toMatchObject({ status: 'broken', reason: 'unreachable' })
    expect(findCopy).not.toHaveBeenCalled()
  })

  it('takes the mark away when the address is corrected or answers again', async () => {
    await night('2027-01-20T03:00:00Z', {})
    expect(await row(`${site}/gone`)).toMatchObject({
      status: 'ok',
      archiveUrl: null,
      useArchive: false,
    })
    const back = await reference(page.id)
    expect(back.urlDead).toBe(false)
    expect(back.csl).toMatchObject({ custom: { 'archived-url': COPY } })
    expect(back.csl).not.toHaveProperty(['custom', 'url-status'])

    await payload.db.updateOne({
      collection: 'references',
      id: page.id,
      data: { urlDead: true },
    })
    await payload.update({
      collection: 'references',
      id: page.id,
      data: { url: `${site}/moved` },
      overrideAccess: true,
    })
    expect((await reference(page.id)).urlDead).toBe(false)
    await night('2027-01-21T03:00:00Z', {})
    expect(await row(`${site}/gone`)).toBeUndefined()
    expect(await row(`${site}/moved`)).toMatchObject({ status: 'ok' })
  })

  it('leaves for the next night what does not fit in this one', async () => {
    const run = await checkLinks(req, {
      now: new Date('2027-04-01T03:00:00Z'),
      tools: { probe: async () => fine, findCopy: async () => null, budgetMs: 0 },
    })
    expect(run.checked).toBe(0)
    expect(run.waiting).toBeGreaterThan(0)
  })
})

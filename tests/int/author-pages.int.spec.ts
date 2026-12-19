import { getPayload, type Payload, type RequiredDataFromCollectionSlug } from 'payload'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'

import { loadArticlePage } from '@/lib/articlePage'
import { authorsWithPages, loadAuthorIndex, loadAuthorPage } from '@/lib/authorPage'
import { publicPaths } from '@/lib/publicPaths'
import config from '@/payload.config'
import type { Article, Author, ClassificationNode, User } from '@/payload-types'

import { publishable, type Publishable } from '../helpers/checklist'
import { cleanupTree, codeMaker } from '../helpers/tree'

/*
 * Author pages (P3-15): an author has a page once a public article credits them; the page
 * shows the public profile (never the email) and their public articles, newest first, each
 * with its domain; the authors' list counts them; the byline links to the page.
 */

const PASSWORD = 'int-Local-Only-Pass-1!'
const tag = `authors-${Date.now()}`
const { next: nextCode, issued } = codeMaker()

let payload: Payload
let ready: Publishable
let editor: User
let domain: ClassificationNode
let field: ClassificationNode

const as = (user: User) => ({
  user: { ...user, _strategy: 'totp' } as User,
  overrideAccess: false as const,
})

const author = (nameAr: string, data: Partial<Author> = {}) =>
  payload.create({
    collection: 'authors',
    data: { nameAr: `${nameAr} ${tag}`, ...data } as RequiredDataFromCollectionSlug<'authors'>,
    overrideAccess: true,
  })

const article = (titleAr: string, authors: number[], status = 'published') =>
  payload.create({
    collection: 'articles',
    data: {
      titleAr: `${titleAr} ${tag}`,
      primaryNode: field.id,
      ...ready,
      authors,
      _status: status,
    } as Article,
    ...(status === 'draft' ? { draft: true } : {}),
    ...as(editor),
  })

const node = (data: Partial<ClassificationNode>) =>
  payload.create({
    collection: 'classification-nodes',
    data: {
      code: nextCode(),
      nameEn: `Node ${tag}`,
      status: 'approved',
      ...data,
    } as RequiredDataFromCollectionSlug<'classification-nodes'>,
    overrideAccess: true,
  })

describe('author pages', () => {
  let writer: Author
  let drafter: Author
  let idle: Author
  let older: Article
  let newer: Article

  beforeAll(async () => {
    payload = await getPayload({ config: await config })
    ready = await publishable(payload)
    domain = await node({ nameAr: `مجال ${tag}`, level: 'L1' })
    field = await node({
      nameAr: `حقل ${tag}`,
      level: 'L2',
      parent: domain.id,
      parentRelationType: 'genusSpecies',
    } as Partial<ClassificationNode>)
    editor = await payload.create({
      collection: 'users',
      data: {
        email: `${tag}-editor@example.test`,
        password: PASSWORD,
        role: 'editor',
        scopeNodes: [domain.id],
      },
      overrideAccess: true,
    })
    writer = await author('هالة', {
      nameEn: 'Hala',
      title: 'أستاذة الكيمياء',
      affiliation: 'جامعة الملك سعود',
      bio: 'باحثة في الكيمياء الحيوية.\nتكتب في الإنزيمات.',
      orcid: '0000-0009-9990-0303',
      email: `${tag}-writer@example.test`,
    })
    drafter = await author('ثامر')
    idle = await author('ياسر')

    older = await article('إنزيمات', [writer.id, ready.authors[0]])
    newer = await article('بروتينات', [writer.id])
    await article('أحماض', [drafter.id], 'draft')
    const archived = await article('دهون', [writer.id])
    await payload.update({
      collection: 'articles',
      id: archived.id,
      data: { archived: true },
      ...as(editor),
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
      where: { email: { like: tag } },
      overrideAccess: true,
    })
  })

  it("shows the public profile and the author's public articles, newest first", async () => {
    const page = await loadAuthorPage(payload, writer.slug as string)
    expect(page).not.toBeNull()
    expect(page!.author).toEqual({
      id: writer.id,
      slug: writer.slug,
      nameAr: `هالة ${tag}`,
      nameEn: 'Hala',
      title: 'أستاذة الكيمياء',
      affiliation: 'جامعة الملك سعود',
      bio: 'باحثة في الكيمياء الحيوية.\nتكتب في الإنزيمات.',
      orcid: '0000-0009-9990-0303',
      photo: null,
    })
    expect(JSON.stringify(page)).not.toContain('@example.test')
    // The archived article is left out.
    expect(page!.articles.map((a) => a.id)).toEqual([newer.id, older.id])
    expect(page!.articles[0]).toMatchObject({
      domain: `مجال ${tag}`,
      href: publicPaths.article(newer.slug as string),
      code: newer.code,
    })
  })

  it('has no page for an author with only drafts, none at all, or an unknown slug', async () => {
    expect(await loadAuthorPage(payload, drafter.slug as string)).toBeNull()
    expect(await loadAuthorPage(payload, idle.slug as string)).toBeNull()
    expect(await loadAuthorPage(payload, `لا-أحد-${tag}`)).toBeNull()
    expect(await authorsWithPages(payload, [writer.id, drafter.id, idle.id])).toEqual(
      new Set([writer.id]),
    )
  })

  it('lists the authors with pages, with their public article counts', async () => {
    const list = await loadAuthorIndex(payload)
    const mine = list.filter((a) => a.nameAr.includes(tag))
    expect(mine).toEqual([
      {
        id: writer.id,
        nameAr: `هالة ${tag}`,
        nameEn: 'Hala',
        role: 'أستاذة الكيمياء، جامعة الملك سعود',
        count: 2,
        href: publicPaths.author(writer.slug as string),
      },
    ])
  })

  it("links each byline name to the author's page once they have one", async () => {
    const page = await loadArticlePage(payload, older.id)
    expect(page?.authors.find((a) => a.id === writer.id)?.href).toBe(
      publicPaths.author(writer.slug as string),
    )
  })
})

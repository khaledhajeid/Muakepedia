import { getPayload, type Payload, type RequiredDataFromCollectionSlug } from 'payload'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'

import { ABOUT_PATH, INDEX_PATH, TREE_PATH, type SectionContent } from '@/components/site/nav'
import { publicPaths } from '@/lib/publicPaths'
import config from '@/payload.config'
import type { Article, Author, ClassificationNode, User } from '@/payload-types'
import { loadFeed, loadSitemap } from '@/seo/entries'
import { absoluteUrl } from '@/seo/site'

import { publishable, type Publishable } from '../helpers/checklist'
import { cleanupTree, codeMaker } from '../helpers/tree'

/*
 * What search engines and feed readers are told exists (P5-01): the sitemap lists the
 * sections the masthead lists and the public entries, never a draft, an archived article or
 * node, or a concept readers can't see; the feed carries the newest public articles with
 * their authors and permanent links.
 */

const PASSWORD = 'int-Local-Only-Pass-1!'
const tag = `seo-${Date.now()}`
const { next: nextCode, issued } = codeMaker()

let payload: Payload
let ready: Publishable
let editor: User
let domain: ClassificationNode
let archivedNode: ClassificationNode
let author: Author

const as = (user: User) => ({
  user: { ...user, _strategy: 'totp' } as User,
  overrideAccess: false as const,
})

const article = (titleAr: string, data: Partial<Article> = {}, status = 'published') =>
  payload.create({
    collection: 'articles',
    data: {
      titleAr: `${titleAr} ${tag}`,
      primaryNode: domain.id,
      ...ready,
      _status: status,
      ...data,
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
      level: 'L1',
      ...data,
    } as RequiredDataFromCollectionSlug<'classification-nodes'>,
    overrideAccess: true,
  })

const sections: SectionContent = {
  articles: true,
  authors: false,
  about: true,
  policies: false,
  contact: false,
}

describe('Sitemap and feed', () => {
  beforeAll(async () => {
    payload = await getPayload({ config: await config })
    ready = await publishable(payload)
    domain = await node({ nameAr: `مجال ${tag}` })
    archivedNode = await node({ nameAr: `مؤرشف ${tag}` })
    await payload.update({
      collection: 'classification-nodes',
      id: archivedNode.id,
      data: { status: 'archived', changeReason: `أرشفة ${tag}` } as Partial<ClassificationNode>,
      overrideAccess: true,
    })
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
    author = await payload.create({
      collection: 'authors',
      data: { nameAr: `كاتب ${tag}` } as RequiredDataFromCollectionSlug<'authors'>,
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
      collection: 'concepts',
      where: { nameAr: { like: tag } },
      overrideAccess: true,
    })
    await cleanupTree(payload, { tag, codes: issued })
    await payload.delete({
      collection: 'authors',
      where: { nameAr: { like: tag } },
      overrideAccess: true,
    })
    await payload.delete({
      collection: 'users',
      where: { email: { like: tag } },
      overrideAccess: true,
    })
  })

  it('lists the sections shown and the public entries only, as absolute addresses', async () => {
    const shown = await article('منشورة')
    const draft = await article('مسودة', {}, 'draft')
    const archived = await article('مؤرشفة')
    await payload.update({
      collection: 'articles',
      id: archived.id,
      data: { archived: true },
      ...as(editor),
    })
    const hidden = await payload.create({
      collection: 'concepts',
      data: { nameAr: `مفهوم ${tag}` } as RequiredDataFromCollectionSlug<'concepts'>,
      overrideAccess: true,
    })

    const urls = (await loadSitemap(payload, sections)).map((e) => e.url)

    expect(urls).toEqual(
      expect.arrayContaining([
        absoluteUrl('/'),
        absoluteUrl(TREE_PATH),
        absoluteUrl(INDEX_PATH),
        absoluteUrl(ABOUT_PATH),
        absoluteUrl(publicPaths.article(shown.slug!)),
        absoluteUrl(publicPaths.node(domain.code)),
      ]),
    )
    // Percent-encoded, as the protocol wants.
    expect(urls.every((u) => /^https?:\/\/[\x21-\x7e]+$/.test(u))).toBe(true)
    // Sections not shown, and anything readers can't open or search engines shouldn't index.
    expect(urls).not.toContain(absoluteUrl('/المؤلفون'))
    const draftSlug = (
      await payload.findByID({ collection: 'articles', id: draft.id, draft: true, depth: 0 })
    ).slug
    if (draftSlug) expect(urls).not.toContain(absoluteUrl(publicPaths.article(draftSlug)))
    expect(urls).not.toContain(absoluteUrl(publicPaths.article(archived.slug!)))
    expect(urls).not.toContain(absoluteUrl(publicPaths.node(archivedNode.code)))
    if (hidden.code) expect(urls).not.toContain(absoluteUrl(publicPaths.concept(hidden.code)))
    // Each address once.
    expect(new Set(urls).size).toBe(urls.length)
  })

  it('feeds the newest public articles with their authors and permanent links', async () => {
    const older = await article('أقدم', { authors: [author.id] })
    const newer = await article('أحدث', { summary: `ملخص <b>&</b> ${tag}` })
    const draft = await article('مسودة الخلاصة', {}, 'draft')

    const items = (await loadFeed(payload)).filter((i) => i.title.endsWith(tag))
    const titles = items.map((i) => i.title)

    expect(titles.indexOf(newer.titleAr)).toBeLessThan(titles.indexOf(older.titleAr))
    expect(titles).not.toContain(draft.titleAr)
    const first = items.find((i) => i.title === newer.titleAr)!
    expect(first).toMatchObject({
      url: absoluteUrl(publicPaths.article(newer.slug!)),
      guid: absoluteUrl(publicPaths.articleCode(newer.code!)),
      summary: `ملخص <b>&</b> ${tag}`,
    })
    expect(items.find((i) => i.title === older.titleAr)?.authors).toEqual([author.nameAr])
  })
})

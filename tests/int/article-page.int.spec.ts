import { getPayload, type Payload, type RequiredDataFromCollectionSlug } from 'payload'
import sharp from 'sharp'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'

import { loadArticlePage } from '@/lib/articlePage'
import { publicPaths } from '@/lib/publicPaths'
import { resolveArticleCode, resolveArticleSlug } from '@/lib/redirects'
import config from '@/payload.config'
import type { Article, Author, ClassificationNode, Media, User } from '@/payload-types'

import { publishable, type Publishable, SIGNED_CHECKLIST } from '../helpers/checklist'
import { cleanupTree, codeMaker } from '../helpers/tree'

/*
 * An article's page (P3-05): the live published text read as a visitor, its trail through
 * the public tree, the authors' public profiles for their cards, and the reading time; the
 * lead figure and the infobox as a visitor sees them (P3-07).
 */

const PASSWORD = 'int-Local-Only-Pass-1!'
const tag = `apage-${Date.now()}`
const { next: nextCode, issued } = codeMaker()

let payload: Payload
let ready: Publishable
let editor: User
let domain: ClassificationNode
let field: ClassificationNode
let profiled: Author

const as = (user: User) => ({
  user: { ...user, _strategy: 'totp' } as User,
  overrideAccess: false as const,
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

const words = (n: number) => Array.from({ length: n }, () => 'كلمة').join(' ')
const body = (text: string) => ({
  root: {
    type: 'root',
    version: 1,
    direction: 'rtl',
    format: '',
    indent: 0,
    children: [
      {
        type: 'paragraph',
        version: 1,
        direction: 'rtl',
        format: '',
        indent: 0,
        textFormat: 0,
        children: [
          { type: 'text', version: 1, text, format: 0, mode: 'normal', style: '', detail: 0 },
        ],
      },
    ],
  },
})

let seq = 0
const article = (data: Partial<Article>, status: 'published' | 'draft' = 'published') =>
  payload.create({
    collection: 'articles',
    data: {
      titleAr: `مقالة ${tag} ${++seq}`,
      ...ready,
      primaryNode: field.id,
      ...data,
      _status: status,
    } as Article,
    ...(status === 'draft' ? { draft: true } : {}),
    ...as(editor),
  })

describe('Article page', () => {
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
    profiled = await payload.create({
      collection: 'authors',
      data: {
        nameAr: `مؤلفة ${tag}`,
        nameEn: 'Author Name',
        title: 'أستاذة مشاركة',
        affiliation: 'جامعة',
        bio: 'نبذة قصيرة.',
        orcid: '0000-0009-9990-0012',
        email: `${tag}-author@example.test`,
      } as RequiredDataFromCollectionSlug<'authors'>,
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
      collection: 'media',
      where: { filename: { like: tag } },
      overrideAccess: true,
    })
    await payload.delete({
      collection: 'infobox-templates',
      where: { name: { like: tag } },
      overrideAccess: true,
    })
    await payload.delete({ collection: 'authors', id: profiled.id, overrideAccess: true })
    await cleanupTree(payload, { tag, codes: issued })
    await payload.delete({
      collection: 'users',
      where: { email: { like: tag } },
      overrideAccess: true,
    })
  })

  it('shows the live text with its trail, authors’ public profiles and reading time', async () => {
    const a = await article({
      authors: [profiled.id, ...ready.authors],
      body: body(words(900)) as Article['body'],
    })
    expect(await resolveArticleSlug(payload, a.slug!)).toEqual({ kind: 'article', id: a.id })

    const page = (await loadArticlePage(payload, a.id))!
    expect(page.article).toMatchObject({ code: a.code, versionNumber: '1.0' })
    expect(page.trail.map((n) => n.id)).toEqual([domain.id, field.id])
    expect(page.words).toBe(900)
    expect(page.minutes).toBe(5)
    expect(page.authors[0]).toEqual({
      id: profiled.id,
      nameAr: `مؤلفة ${tag}`,
      nameEn: 'Author Name',
      title: 'أستاذة مشاركة',
      affiliation: 'جامعة',
      bio: 'نبذة قصيرة.',
      orcid: '0000-0009-9990-0012',
      // The page is public: a published article credits her (P3-15).
      href: publicPaths.author(profiled.slug as string),
    })
    expect(page.authors).toHaveLength(1 + ready.authors.length)
    expect(JSON.stringify(page.authors)).not.toContain('@example.test')
  })

  it('shows a visitor the lead figure and the infobox (P3-07)', async () => {
    const data = await sharp({
      create: { width: 640, height: 360, channels: 3, background: '#7a1f2b' },
    })
      .png()
      .toBuffer()
    const image = await payload.create({
      collection: 'media',
      data: { alt: `صورة ${tag}`, credit: 'موسوعة مُواكب', license: 'own' } as Media,
      file: { data, mimetype: 'image/png', name: `${tag}-lead.png`, size: data.length },
      ...as(editor),
    })
    // Templates are staff-only records; their card still reaches readers.
    const template = await payload.create({
      collection: 'infobox-templates',
      data: {
        name: `قالب ${tag}`,
        fields: [
          { key: 'scientificName', label: 'الاسم العلمي', kind: 'text' },
          { key: 'uses', label: 'الاستعمالات', kind: 'list' },
        ],
      } as RequiredDataFromCollectionSlug<'infobox-templates'>,
      overrideAccess: true,
    })
    const a = await article({
      summary: 'موجز المقالة.',
      leadMedia: image.id,
      infoboxTemplate: template.id,
      infobox: [
        { key: 'scientificName', value: 'Elodea canadensis' },
        { key: 'uses', value: 'أحواض الزينة\nالتجارب المدرسية' },
      ],
    })

    const page = (await loadArticlePage(payload, a.id))!
    expect(page.lead).toMatchObject({ id: image.id, alt: `صورة ${tag}`, width: 640, height: 360 })
    expect(page.infobox).toMatchObject({
      title: `قالب ${tag}`,
      entries: [
        { key: 'scientificName', kind: 'text', text: 'Elodea canadensis' },
        { key: 'uses', kind: 'list', items: ['أحواض الزينة', 'التجارب المدرسية'] },
      ],
    })

    // An image sent back for approval leaves the page.
    await payload.update({
      collection: 'media',
      id: image.id,
      data: { status: 'pending' },
      overrideAccess: true,
    })
    expect((await loadArticlePage(payload, a.id))!.lead).toBeNull()
  })

  it('shows readers the published text, not a newer draft', async () => {
    const a = await article({ summary: 'المنشور' })
    await payload.update({
      collection: 'articles',
      id: a.id,
      data: { summary: 'مسودة لاحقة' },
      draft: true,
      ...as(editor),
    })
    expect((await loadArticlePage(payload, a.id))!.article.summary).toBe('المنشور')
  })

  it('has no page for an article readers cannot see', async () => {
    const draft = await article({}, 'draft')
    expect(await loadArticlePage(payload, draft.id)).toBeNull()
    expect(await loadArticlePage(payload, 2_000_000_000)).toBeNull()
  })

  it('leads the code link and an old slug to the current address', async () => {
    const a = await article({})
    expect(await resolveArticleCode(payload, a.code!)).toEqual({
      kind: 'redirect',
      to: `/مقالة/${a.slug}`,
    })
    const renamed = await payload.update({
      collection: 'articles',
      id: a.id,
      // A live save is a new version: the editor signs the checklist for it.
      data: { checklist: SIGNED_CHECKLIST, slug: `${a.slug}-جديد`, _status: 'published' },
      ...as(editor),
    })
    expect(await resolveArticleSlug(payload, a.slug!)).toEqual({
      kind: 'redirect',
      to: `/مقالة/${renamed.slug}`,
    })
    expect(await resolveArticleCode(payload, a.code!)).toEqual({
      kind: 'redirect',
      to: `/مقالة/${renamed.slug}`,
    })
  })

  it('shows its links as readers see them (P3-10)', async () => {
    // Linked while approved, archived since: readers no longer reach it from here.
    const hidden = await node({
      nameAr: `مؤرشف ${tag}`,
      level: 'L2',
      parent: domain.id,
      parentRelationType: 'genusSpecies',
    } as Partial<ClassificationNode>)
    const main = await article({
      crossLinks: [
        { node: domain.id, type: 'applied', note: 'تطبيق' },
        { node: hidden.id, type: 'thematic' },
      ],
    })
    await payload.update({
      collection: 'classification-nodes',
      id: hidden.id,
      data: { status: 'archived' },
      overrideAccess: true,
    })
    // Recorded at the other end: shown here reversed.
    const lower = await article({
      relations: [...ready.relations, { article: main.id, type: 'broader' }],
    })
    // A draft's link is not public yet.
    await article({ relations: [{ article: main.id, type: 'broader' }] }, 'draft')
    const draftConcept = await payload.create({
      collection: 'concepts',
      data: {
        nameAr: `مفهوم ${tag}`,
        articles: [main.id],
      } as RequiredDataFromCollectionSlug<'concepts'>,
      overrideAccess: true,
    })

    // Published: written straight to the database (publishing a concept is term-base's test).
    const activeConcept = await payload.db.create({
      collection: 'concepts',
      data: {
        nameAr: `مفهوم منشور ${tag}`,
        code: `MAC-${tag.slice(-7)}`,
        status: 'active',
        articles: [main.id],
      },
    })

    try {
      const page = await loadArticlePage(payload, main.id)
      const links = page!.links
      // The checklist's shared upper article is a draft: not a link readers can follow.
      expect(links.relations.broader).toEqual([])
      expect(links.relations.narrower).toEqual([
        { href: `/مقالة/${lower.slug}`, title: lower.titleAr, code: lower.code },
      ])
      expect(links.crossLinks).toEqual([
        {
          type: 'applied',
          links: [
            {
              href: `/التصنيف/${domain.code}`,
              title: domain.nameAr,
              code: domain.code,
              note: 'تطبيق',
            },
          ],
        },
      ])
      expect(links.dossier?.href).toMatch(/^\/d\/MAD-/)
      expect(links.terms).toEqual([
        {
          href: `/t/MAC-${tag.slice(-7)}`,
          title: `مفهوم منشور ${tag}`,
          code: `MAC-${tag.slice(-7)}`,
        },
      ])
    } finally {
      await payload.delete({ collection: 'concepts', id: draftConcept.id, overrideAccess: true })
      // An active concept is retired, never deleted, through the API.
      await payload.db.deleteMany({
        collection: 'concepts',
        where: { id: { equals: activeConcept.id } },
      })
    }
  })
})

import { getPayload, type Payload, type RequiredDataFromCollectionSlug } from 'payload'
import { renderToStaticMarkup } from 'react-dom/server'
import sharp from 'sharp'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'

import { Bibliography } from '@/components/body/Bibliography'
import { ArticleBody, bodyContext } from '@/components/body/render'
import { loadBodyData, loadNodeNames } from '@/lib/body/load'
import config from '@/payload.config'
import type { Article, ClassificationNode, Media, Reference, User } from '@/payload-types'

import { cleanupTree, codeMaker } from '../helpers/tree'
import { publishable, type Publishable } from '../helpers/checklist'

/*
 * The public renderer's data (P2-10): what an article body points to, loaded as an anonymous
 * visitor sees it, against the real database.
 */

const PASSWORD = 'int-Local-Only-Pass-1!'
const tag = `body-${Date.now()}`
const { next: nextCode, issued } = codeMaker()

let payload: Payload
let ready: Publishable
let editor: User
let field: ClassificationNode
let seq = 0

const t = (text: string) => ({ type: 'text', text, format: 0, version: 1 })
const p = (...children: object[]) => ({ type: 'paragraph', version: 1, children })
const root = (...children: object[]) => ({ root: { type: 'root', version: 1, children } })
const block = (blockType: string, fields: Record<string, unknown>) => ({
  type: 'block',
  version: 2,
  fields: { id: `b${++seq}`, blockType, ...fields },
})
const inline = (blockType: string, fields: Record<string, unknown>) => ({
  type: 'inlineBlock',
  version: 1,
  fields: { id: `i${++seq}`, blockType, ...fields },
})
const link = (id: number, text: string) => ({
  type: 'link',
  version: 3,
  fields: { linkType: 'internal', newTab: false, doc: { relationTo: 'articles', value: id } },
  children: [t(text)],
})

const verified = (user: User) => ({ ...user, _strategy: 'totp' }) as User

const reference = (title: string, family: string) =>
  payload.create({
    collection: 'references',
    data: {
      type: 'book',
      tier: '1',
      title: `${title} ${tag}`,
      year: 2001,
      language: 'ar',
      contributors: [{ role: 'author', kind: 'person', family }],
    },
    overrideAccess: true,
  })

const image = async (status: 'approved' | 'pending') => {
  const png = await sharp({ create: { width: 40, height: 30, channels: 3, background: '#5c1d3a' } })
    .png()
    .toBuffer()
  return payload.create({
    collection: 'media',
    data: { alt: `صورة ${tag}`, credit: 'موسوعة مُواكب', license: 'own', status } as Media,
    file: { data: png, mimetype: 'image/png', name: `${tag}-${++seq}.png`, size: png.length },
    overrideAccess: true,
  })
}

const article = (data: Partial<Article>, draft = false) =>
  payload.create({
    collection: 'articles',
    data: {
      titleAr: `مقالة ${tag} ${++seq}`,
      primaryNode: field.id,
      ...ready,
      _status: draft ? 'draft' : 'published',
      ...data,
    } as Article,
    draft,
    overrideAccess: true,
  })

describe('Article body data', () => {
  let listed: Reference
  let cited: Reference
  let approved: Media
  let pending: Media
  let published: Article
  let draft: Article
  let subject: Article

  beforeAll(async () => {
    payload = await getPayload({ config: await config })
    ready = await publishable(payload)
    editor = await payload.create({
      collection: 'users',
      data: { email: `${tag}-editor@example.test`, password: PASSWORD, role: 'editor' },
      overrideAccess: true,
    })
    const domain = await payload.create({
      collection: 'classification-nodes',
      data: {
        code: nextCode(),
        nameAr: `مجال ${tag}`,
        nameEn: `Domain ${tag}`,
        level: 'L1',
        status: 'approved',
      } as RequiredDataFromCollectionSlug<'classification-nodes'>,
      overrideAccess: true,
    })
    field = await payload.create({
      collection: 'classification-nodes',
      data: {
        code: nextCode(),
        nameAr: `حقل ${tag}`,
        nameEn: `Field ${tag}`,
        level: 'L2',
        parent: domain.id,
        parentRelationType: 'genusSpecies',
        status: 'approved',
      } as RequiredDataFromCollectionSlug<'classification-nodes'>,
      overrideAccess: true,
    })

    listed = await reference('مدرج', 'الجابري')
    cited = await reference('مستشهد به', 'العروي')
    approved = await image('approved')
    pending = await image('pending')
    published = await article({ slug: `منشورة-${tag}` })
    draft = await article({}, true)

    subject = await article(
      {
        references: [listed.id],
        body: root(
          p(
            t('نص '),
            inline('citation', { reference: cited.id }),
            link(published.id, 'منشورة'),
            link(draft.id, 'مسودة'),
          ),
          block('figure', { media: approved.id }),
          p(inline('footnote', { note: root(p(link(published.id, 'في هامش'))) })),
        ) as unknown as Article['body'],
      },
      true,
    )
    // A pending image may sit in a draft; the reader never sees it.
    subject = await payload.update({
      collection: 'articles',
      id: subject.id,
      data: {
        body: {
          root: {
            ...(subject.body as { root: object }).root,
            children: [
              ...(subject.body as { root: { children: object[] } }).root.children,
              block('gallery', { images: [approved.id, pending.id] }),
            ],
          },
        } as Article['body'],
      },
      draft: true,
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
      where: { alt: { like: tag } },
      overrideAccess: true,
    })
    await payload.delete({
      collection: 'references',
      where: { title: { like: tag } },
      overrideAccess: true,
    })
    await cleanupTree(payload, { tag, codes: issued })
    await payload.delete({
      collection: 'users',
      where: { email: { like: tag } },
      overrideAccess: true,
    })
  })

  it('loads listed and cited references, approved images and public articles', async () => {
    const data = await loadBodyData(payload, subject)

    expect([...data.references.keys()]).toEqual([String(listed.id), String(cited.id)])
    expect(data.references.get(String(cited.id))).toMatchObject({ title: `مستشهد به ${tag}` })

    expect([...data.media.keys()]).toEqual([String(approved.id)])
    expect(data.media.get(String(approved.id))).toMatchObject({
      alt: `صورة ${tag}`,
      width: 40,
      height: 30,
      credit: 'موسوعة مُواكب',
      license: 'own',
    })

    expect([...data.articles.entries()]).toEqual([
      [String(published.id), { href: `/مقالة/منشورة-${tag}`, title: published.titleAr }],
    ])
  })

  it('shows staff what the visitor can’t, when asked as them', async () => {
    const data = await loadBodyData(payload, subject, { user: verified(editor) })
    expect([...data.media.keys()].sort()).toEqual([String(approved.id), String(pending.id)].sort())
  })

  it('renders the body and its reference list from that data', async () => {
    const data = await loadBodyData(payload, subject)
    const ctx = bodyContext(subject.body, data)
    const html = renderToStaticMarkup(<ArticleBody state={subject.body} ctx={ctx} />)
    expect(html).toContain(`href="#ref-${cited.id}" id="cite-${cited.id}-1">(العروي، 2001)</a>`)
    expect(html).toContain(`<a href="/مقالة/منشورة-${tag}">منشورة</a>`)
    expect(html).toContain('مسودة')
    expect(html).not.toContain(`/مقالة/${draft.slug}`)
    expect(html).toContain('<figure id="figure-1"')
    expect(html.match(/<li>/g)).toHaveLength(1)

    const list = renderToStaticMarkup(<Bibliography data={data} />)
    expect(list).toContain(`id="ref-${listed.id}"`)
    expect(list).toContain(`id="ref-${cited.id}"`)
  })

  it('names infobox nodes by code, approved ones only', async () => {
    const names = await loadNodeNames(payload, [field.code!, 'MAK-ZZZ'])
    expect([...names.entries()]).toEqual([[field.code, `حقل ${tag}`]])
  })
})

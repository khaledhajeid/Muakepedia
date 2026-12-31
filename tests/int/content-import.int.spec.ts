import { getPayload, type Payload, type RequiredDataFromCollectionSlug } from 'payload'
// @ts-expect-error -- jsdom ships no types; only its DOMParser is used
import { JSDOM } from 'jsdom'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'

import { ar } from '@/i18n/ar'
import { readWord } from '@/import/word'
import config from '@/payload.config'
import type { Article, ClassificationNode, User } from '@/payload-types'

import { publishable, type Publishable } from '../helpers/checklist'
import { cleanupTree, codeMaker } from '../helpers/tree'
import { arrayBuffer, wordFile } from '../helpers/wordFile'

/*
 * Imported articles (P6-01) against the real editor and publishing rules: the body made from a
 * Word file is one the editor accepts, and a draft still holding the place of an image or an
 * equation can't be published.
 */

const PASSWORD = 'int-Local-Only-Pass-1!'
const tag = `import-${Date.now()}`
const { next: nextCode, issued } = codeMaker()

let payload: Payload
let ready: Publishable
let editor: User
let field: ClassificationNode

const as = (user: User) => ({
  user: { ...user, _strategy: 'totp' } as User,
  overrideAccess: false as const,
})

const imported = async (title: string, plain: boolean) => {
  const { window } = new JSDOM('')
  return readWord(
    arrayBuffer(await wordFile({ title: `${title} ${tag}`, plain })),
    'a.docx',
    (html) => new window.DOMParser().parseFromString(html, 'text/html'),
  )
}

/** As the import page saves it: a title and a body, nothing else. */
const draft = async (title: string, plain: boolean) => {
  const article = await imported(title, plain)
  return payload.create({
    collection: 'articles',
    data: {
      titleAr: article.title,
      body: article.body,
      _status: 'draft',
    } as unknown as RequiredDataFromCollectionSlug<'articles'>,
    draft: true,
    ...as(editor),
  })
}

const publish = (doc: Article) =>
  payload.update({
    collection: 'articles',
    id: doc.id,
    data: { ...ready, primaryNode: field.id, _status: 'published' } as Partial<Article>,
    ...as(editor),
  })

describe('content import', () => {
  beforeAll(async () => {
    payload = await getPayload({ config: await config })
    ready = await publishable(payload)
    const node = (data: object) =>
      payload.create({
        collection: 'classification-nodes',
        data: {
          status: 'approved',
          ...data,
        } as RequiredDataFromCollectionSlug<'classification-nodes'>,
        overrideAccess: true,
      })
    const domain = await node({
      code: nextCode(),
      nameAr: `مجال ${tag}`,
      nameEn: `Domain ${tag}`,
      level: 'L1',
    })
    field = await node({
      code: nextCode(),
      nameAr: `حقل ${tag}`,
      nameEn: `Field ${tag}`,
      level: 'L2',
      parent: domain.id,
      parentRelationType: 'genusSpecies',
    })
    editor = await payload.create({
      collection: 'users',
      data: {
        email: `${tag}@example.test`,
        password: PASSWORD,
        role: 'editor',
        scopeNodes: [domain.id],
      },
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
      collection: 'users',
      where: { email: { equals: `${tag}@example.test` } },
      overrideAccess: true,
    })
    await cleanupTree(payload, { tag, codes: issued })
  })

  it('saves a Word file as an unpublished draft that can then be published', async () => {
    const doc = await draft('مقالة مستوردة', true)
    expect(doc).toMatchObject({ _status: 'draft', titleAr: `مقالة مستوردة ${tag}` })
    expect(doc.code).toMatch(/^MAA-/)
    // Every rule of the body editor runs here: blocks, notes, table grid, links.
    const live = await publish(doc)
    expect(live._status).toBe('published')
    expect(JSON.stringify(live.body)).toContain('معدل البناء الضوئي')
  })

  it('refuses to publish while an image or equation still has only its mark', async () => {
    const doc = await draft('مقالة بعلامات', false)
    await expect(publish(doc)).rejects.toMatchObject({
      data: { errors: [{ path: 'body', message: ar.articles.errors.importMarks }] },
    })
  })
})

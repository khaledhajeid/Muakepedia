import { getPayload, type Payload, type RequiredDataFromCollectionSlug } from 'payload'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'

import { loadArticlePreview } from '@/lib/articlePreview'
import config from '@/payload.config'
import type { Article, ClassificationNode, User } from '@/payload-types'

import { cleanupTree, codeMaker } from '../helpers/tree'
import { publishable, type Publishable } from '../helpers/checklist'

/*
 * The draft preview (P2-15): the latest draft as its page will show it, read with the
 * viewer's own access, never for anyone short of 2FA-verified active staff.
 */

const PASSWORD = 'int-Local-Only-Pass-1!'
const tag = `preview-${Date.now()}`
const { next: nextCode, issued } = codeMaker()

let payload: Payload
let ready: Publishable
let editor: User
let field: ClassificationNode
let article: Article
let unpublished: Article

const t = (text: string) => ({ type: 'text', text, format: 0, version: 1 })
const p = (...children: object[]) => ({ type: 'paragraph', version: 1, children })
const root = (...children: object[]) => ({ root: { type: 'root', version: 1, children } })

/** As Payload authenticates a session that entered its code. */
const verified = (user: User) => ({ ...user, _strategy: 'totp' }) as User

describe('loadArticlePreview', () => {
  beforeAll(async () => {
    payload = await getPayload({ config: await config })
    ready = await publishable(payload)
    editor = await payload.create({
      collection: 'users',
      data: { email: `${tag}-editor@example.test`, password: PASSWORD, role: 'editor' },
      overrideAccess: true,
    })
    field = await payload.create({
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
    const author = await payload.create({
      collection: 'authors',
      data: { nameAr: `كاتب ${tag}` } as RequiredDataFromCollectionSlug<'authors'>,
      overrideAccess: true,
    })
    const template = await payload.create({
      collection: 'infobox-templates',
      data: {
        name: `قالب ${tag}`,
        fields: [{ key: 'era', label: 'الحقبة', kind: 'text' }],
      } as RequiredDataFromCollectionSlug<'infobox-templates'>,
      overrideAccess: true,
    })
    article = await payload.create({
      collection: 'articles',
      data: {
        titleAr: `مقالة ${tag}`,
        primaryNode: field.id,
        ...ready,
        summary: 'الموجز المنشور',
        authors: [author.id],
        infoboxTemplate: template.id,
        infobox: [{ key: 'era', value: 'العصر العباسي' }],
        _status: 'published',
      } as RequiredDataFromCollectionSlug<'articles'>,
      overrideAccess: true,
    })
    await payload.update({
      collection: 'articles',
      id: article.id,
      data: { summary: 'موجز المسودة', body: root(p(t('نص المسودة'))) as Article['body'] },
      draft: true,
      overrideAccess: true,
    })
    unpublished = await payload.create({
      collection: 'articles',
      data: {
        titleAr: `مسودة ${tag}`,
        primaryNode: field.id,
        ...ready,
        _status: 'draft',
      } as Article,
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
      collection: 'authors',
      where: { nameAr: { like: tag } },
      overrideAccess: true,
    })
    await payload.delete({
      collection: 'infobox-templates',
      where: { name: { like: tag } },
      overrideAccess: true,
    })
    await cleanupTree(payload, { tag, codes: issued })
    await payload.delete({
      collection: 'users',
      where: { email: { like: tag } },
      overrideAccess: true,
    })
  })

  it('shows staff the latest draft, with its byline and infobox', async () => {
    const result = await loadArticlePreview(payload, String(article.id), verified(editor))
    expect(result.ok).toBe(true)
    if (!result.ok) return
    const { preview } = result
    expect(preview.article.summary).toBe('موجز المسودة')
    expect(preview.state).toBe('draftOverLive')
    expect(preview.authors.map((a) => a.nameAr)).toEqual([`كاتب ${tag}`])
    expect(preview.infobox?.title).toBe(`قالب ${tag}`)
    expect(preview.infobox?.entries).toEqual([
      { key: 'era', label: 'الحقبة', kind: 'text', text: 'العصر العباسي' },
    ])
  })

  it('tells a never-published article from a published one', async () => {
    const result = await loadArticlePreview(payload, String(unpublished.id), verified(editor))
    expect(result.ok && result.preview.state).toBe('draft')
  })

  it('sends anyone short of verified, active staff to sign in', async () => {
    const id = String(article.id)
    expect(await loadArticlePreview(payload, id, null)).toEqual({ ok: false, reason: 'signIn' })
    // Enrolled in 2FA, signed in with a password but no code yet.
    const pending = { ...editor, hasTotp: true, _strategy: 'local-jwt' } as User
    expect(await loadArticlePreview(payload, id, pending)).toEqual({
      ok: false,
      reason: 'signIn',
    })
    const inactive = verified({ ...editor, active: false })
    expect(await loadArticlePreview(payload, id, inactive)).toEqual({
      ok: false,
      reason: 'signIn',
    })
  })

  it('finds nothing for an unknown or malformed id', async () => {
    const user = verified(editor)
    for (const id of ['999999999', 'abc', '1;drop', '-1']) {
      expect(await loadArticlePreview(payload, id, user)).toEqual({
        ok: false,
        reason: 'notFound',
      })
    }
  })
})

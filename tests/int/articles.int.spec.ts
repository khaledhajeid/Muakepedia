import { getPayload, type Payload, type RequiredDataFromCollectionSlug } from 'payload'
import sharp from 'sharp'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'

import { relationId } from '@/access/roles'
import { ARTICLE_CODE } from '@/lib/articleCode'
import config from '@/payload.config'
import type { Article, ClassificationNode, Media, User } from '@/payload-types'

import { cleanupTree, codeMaker } from '../helpers/tree'
import { publishable, type Publishable, SIGNED_CHECKLIST } from '../helpers/checklist'
import { REVIEWED_C } from '../helpers/reviews'

/*
 * Articles (P1-12, P1-13): stable MAA codes, Arabic slugs, placement in the editor's
 * subtree, drafts that readers never see, reviewers' drafts, archiving instead of deleting,
 * scheduled publishing, and protection for the authors, references, media and nodes
 * articles use, against the real database.
 */

const PASSWORD = 'int-Local-Only-Pass-1!'
const tag = `articles-${Date.now()}`
const email = (name: string) => `${tag}-${name}@example.test`
const { next: nextCode, issued } = codeMaker()

let payload: Payload
let ready: Publishable
let superAdmin: User
let editor: User
let otherEditor: User
let colleague: User
let reviewer: User
let orphanReviewer: User
let domainA: ClassificationNode
let domainB: ClassificationNode
let fieldA: ClassificationNode
let proposedA: ClassificationNode

const verified = (user: User) => ({ ...user, _strategy: 'totp' }) as User
const as = (user: User) => ({ user: verified(user), overrideAccess: false as const })
const anonymous = { overrideAccess: false as const }

const rejectsOn = (promise: Promise<unknown>, path: string) =>
  expect(promise).rejects.toMatchObject({ data: { errors: [expect.objectContaining({ path })] } })

let nameSeq = 0
const node = (data: Partial<ClassificationNode>) =>
  payload.create({
    collection: 'classification-nodes',
    data: {
      code: nextCode(),
      nameAr: `مدخل ${tag} ${++nameSeq}`,
      nameEn: `Node ${tag} ${nameSeq}`,
      status: 'approved',
      ...(data.level !== 'L1' && { parentRelationType: 'genusSpecies' as const }),
      ...data,
    } as RequiredDataFromCollectionSlug<'classification-nodes'>,
    overrideAccess: true,
  })

let titleSeq = 0
const article = (data: Partial<Article> = {}, user = editor, draft = false) =>
  payload.create({
    collection: 'articles',
    data: {
      titleAr: `التضاد البيوكيميائي ${tag} ${++titleSeq}`,
      primaryNode: fieldA.id,
      ...ready,
      _status: draft ? 'draft' : 'published',
      ...data,
    } as Article,
    draft,
    ...as(user),
  })

const get = (id: number, draft = false) =>
  payload.findByID({ collection: 'articles', id, depth: 0, draft, overrideAccess: true })

describe('Articles', () => {
  beforeAll(async () => {
    payload = await getPayload({ config: await config })
    ready = await publishable(payload)
    domainA = await node({ level: 'L1' })
    domainB = await node({ level: 'L1' })
    fieldA = await node({ level: 'L2', parent: domainA.id })
    proposedA = await node({ level: 'L2', parent: domainA.id, status: 'proposed' })

    const seed = (n: string, data: Partial<User>) =>
      payload.create({
        collection: 'users',
        data: { email: email(n), password: PASSWORD, role: 'reviewer', ...data },
        overrideAccess: true,
      })
    superAdmin = await seed('admin', { role: 'superAdmin' })
    editor = await seed('editor', { role: 'editor', scopeNodes: [domainA.id] })
    otherEditor = await seed('editor2', { role: 'editor', scopeNodes: [domainB.id] })
    colleague = await seed('colleague', { role: 'editor', scopeNodes: [domainA.id] })
    reviewer = await seed('reviewer', { supervisor: editor.id })
    // Under an editor with no subtree yet: no scope to work in.
    const unscoped = await seed('unscoped', { role: 'editor' })
    orphanReviewer = await seed('orphan', { supervisor: unscoped.id })
  })

  afterAll(async () => {
    await payload.delete({
      collection: 'articles',
      where: { titleAr: { like: tag } },
      overrideAccess: true,
    })
    for (const collection of ['authors', 'references'] as const) {
      await payload.delete({
        collection,
        where: collection === 'authors' ? { nameAr: { like: tag } } : { title: { like: tag } },
        overrideAccess: true,
      })
    }
    await payload.delete({
      collection: 'media',
      where: { alt: { like: tag } },
      overrideAccess: true,
    })
    await cleanupTree(payload, { tag, codes: issued })
  })

  describe('identity', () => {
    it('gives each article the next MAA code, never reused, and ignores one sent in', async () => {
      const first = await article({ code: 'MAA-000001' } as Partial<Article>)
      expect(first.code).toMatch(ARTICLE_CODE)
      expect(relationId(first.createdBy as number)).toBe(editor.id)
      await payload.delete({ collection: 'articles', id: first.id, overrideAccess: true })

      const second = await article()
      expect(Number(second.code!.slice(4))).toBeGreaterThan(Number(first.code!.slice(4)))
      const edited = await payload.update({
        collection: 'articles',
        id: second.id,
        data: { checklist: SIGNED_CHECKLIST, code: 'MAA-999999' } as Partial<Article>,
        ...as(superAdmin),
      })
      expect(edited.code).toBe(second.code)
    })

    it('derives an Arabic slug from the title, numbered for namesakes', async () => {
      const title = `الخلية النباتية ${tag}`
      const a = await article({ titleAr: `  ${title}  ` })
      const b = await article({ titleAr: title })
      expect(a.titleAr).toBe(title)
      expect(a.slug).toBe(`الخلية-النباتية-${tag}`)
      expect(b.slug).toBe(`${a.slug}-2`)
      expect(a.titleKey).toBe(`الخليه النباتيه ${tag}`)
    })

    it('lets the slug follow the title until first publication, then keeps it', async () => {
      const draft = await article({ titleAr: `مسودة أولى ${tag}` }, editor, true)
      expect(draft.slug).toBe(`مسودة-أولى-${tag}`)
      const retitled = await payload.update({
        collection: 'articles',
        id: draft.id,
        data: { titleAr: `عنوان نهائي ${tag}` },
        draft: true,
        ...as(editor),
      })
      expect(retitled.slug).toBe(`عنوان-نهائي-${tag}`)

      const published = await payload.update({
        collection: 'articles',
        id: draft.id,
        data: { _status: 'published' },
        ...as(editor),
      })
      expect(published.publishedAt).toBeTruthy()
      const renamed = await payload.update({
        collection: 'articles',
        id: draft.id,
        data: { checklist: SIGNED_CHECKLIST, titleAr: `عنوان معدّل ${tag}` },
        ...as(editor),
      })
      expect(renamed.slug).toBe(`عنوان-نهائي-${tag}`)
      expect(renamed.publishedAt).toBe(published.publishedAt)
    })

    it('keeps a hand-set slug, and refuses one another article holds, even as a draft', async () => {
      const own = await article({ slug: `رابط خاص ${tag}` })
      expect(own.slug).toBe(`رابط-خاص-${tag}`)
      const kept = await payload.update({
        collection: 'articles',
        id: own.id,
        data: { checklist: SIGNED_CHECKLIST, titleAr: `عنوان آخر ${tag}` },
        ...as(editor),
      })
      expect(kept.slug).toBe(own.slug)

      const draft = await article({ titleAr: `مسودة ${tag}` }, editor, true)
      await payload.update({
        collection: 'articles',
        id: draft.id,
        data: { slug: `محجوز في المسودة ${tag}` },
        draft: true,
        ...as(editor),
      })
      await rejectsOn(article({ slug: `محجوز في المسودة ${tag}` }), 'slug')
      await rejectsOn(article({ slug: own.slug }), 'slug')
      await rejectsOn(article({ slug: '—' }), 'slug')
    })
  })

  describe('body links (P2-01)', () => {
    const body = (url: string) =>
      ({
        root: {
          type: 'root',
          direction: 'rtl',
          format: '',
          indent: 0,
          version: 1,
          children: [
            {
              type: 'paragraph',
              direction: 'rtl',
              format: '',
              indent: 0,
              version: 1,
              textFormat: 0,
              textStyle: '',
              children: [
                {
                  type: 'link',
                  direction: 'rtl',
                  format: '',
                  indent: 0,
                  version: 3,
                  fields: { linkType: 'custom', url, newTab: false },
                  children: [
                    {
                      type: 'text',
                      text: 'رابط',
                      detail: 0,
                      format: 0,
                      mode: 'normal',
                      style: '',
                      version: 1,
                    },
                  ],
                },
              ],
            },
          ],
        },
      }) as unknown as Article['body']

    it('stores web, mail and site links', async () => {
      for (const url of ['https://example.org/a', 'mailto:a@example.org', '/مقالة/أ']) {
        await expect(article({ body: body(url) })).resolves.toMatchObject({ id: expect.anything() })
      }
    })

    it('refuses script, data and protocol-relative links, even through the API', async () => {
      for (const url of [
        'javascript://example.com/%0Aalert(1)',
        'data:text/html,x',
        '//evil.example',
      ]) {
        await expect(article({ body: body(url) })).rejects.toThrow()
      }
    })
  })

  describe('body footnotes (P2-02)', () => {
    const t = (text: string) => ({
      type: 'text',
      text,
      detail: 0,
      format: 0,
      mode: 'normal',
      style: '',
      version: 1,
    })
    const p = (...children: object[]) => ({
      type: 'paragraph',
      direction: 'rtl',
      format: '',
      indent: 0,
      version: 1,
      textFormat: 0,
      textStyle: '',
      children,
    })
    const root = (...children: object[]) => ({
      root: { type: 'root', direction: 'rtl', format: '', indent: 0, version: 1, children },
    })
    const withNote = (note: string) =>
      root(
        p(t('نص'), {
          type: 'inlineBlock',
          version: 1,
          fields: { id: `fn-${Date.now()}`, blockType: 'footnote', note: root(p(t(note))) },
        }),
      ) as unknown as Article['body']

    it('stores a footnote and returns it with the body', async () => {
      const created = await article({ body: withNote('شرح موجز') })
      const { collectFootnotes, plainText } = await import('@/lexical/footnotes')
      const notes = collectFootnotes(created.body)
      expect(notes).toHaveLength(1)
      expect(plainText(notes[0].note)).toBe('شرح موجز')
    })

    it('refuses an empty or overlong note', async () => {
      await expect(article({ body: withNote('  ') })).rejects.toThrow()
      await expect(article({ body: withNote('أ'.repeat(1201)) })).rejects.toThrow()
    })
  })

  describe('body citations (P2-03)', () => {
    const t = (text: string) => ({
      type: 'text',
      text,
      detail: 0,
      format: 0,
      mode: 'normal',
      style: '',
      version: 1,
    })
    const p = (...children: object[]) => ({
      type: 'paragraph',
      direction: 'rtl',
      format: '',
      indent: 0,
      version: 1,
      textFormat: 0,
      textStyle: '',
      children,
    })
    const root = (...children: object[]) => ({
      root: { type: 'root', direction: 'rtl', format: '', indent: 0, version: 1, children },
    })
    let seq = 0
    const cite = (fields: Record<string, unknown>) => ({
      type: 'inlineBlock',
      version: 1,
      fields: { id: `cite-${Date.now()}-${++seq}`, blockType: 'citation', ...fields },
    })
    const body = (...nodes: object[]) => root(p(t('نص'), ...nodes)) as unknown as Article['body']
    const reference = (title: string) =>
      payload.create({
        collection: 'references',
        data: {
          type: 'book',
          tier: '1',
          title: `${title} ${tag}`,
          year: 1984,
          contributors: [{ role: 'author', kind: 'person', family: 'الجابري' }],
        },
        overrideAccess: true,
      })

    it('adds cited references to the article, including those cited in footnotes', async () => {
      const listed = await reference('مدرج')
      const cited = await reference('مستشهد به')
      const inNote = await reference('في هامش')
      const created = await article({
        references: [listed.id],
        body: body(cite({ reference: cited.id, locator: '25' }), {
          type: 'inlineBlock',
          version: 1,
          fields: {
            id: `fn-cite-${Date.now()}`,
            blockType: 'footnote',
            note: root(p(t('انظر'), cite({ reference: inNote.id }))),
          },
        }),
      })
      expect((await get(created.id)).references).toEqual([listed.id, cited.id, inNote.id])

      // A cited reference can't be deleted while the article cites it.
      await expect(
        payload.delete({ collection: 'references', id: cited.id, overrideAccess: true }),
      ).rejects.toThrow()

      const { collectCitations, formatCitation } = await import('@/lexical/citations')
      const [first] = collectCitations(created.body)
      expect(
        formatCitation(
          first,
          (await payload.findByID({ collection: 'references', id: cited.id, overrideAccess: true }))
            .csl as never,
        ),
      ).toBe('(الجابري، 1984، ص 25)')
    })

    it('refuses a citation without a reference, a quote without a page, a bare intermediate source', async () => {
      const ref = await reference('للتحقق')
      await expect(article({ body: body(cite({})) })).rejects.toThrow()
      await expect(article({ body: body(cite({ reference: 999999999 })) })).rejects.toThrow()
      await expect(
        article({ body: body(cite({ reference: ref.id, directQuote: true })) }),
      ).rejects.toThrow()
      await expect(
        article({ body: body(cite({ reference: ref.id, secondary: true })) }),
      ).rejects.toThrow()
      await expect(
        article({ body: body(cite({ reference: ref.id, locator: '1'.repeat(41) })) }),
      ).rejects.toThrow()
      await expect(
        article({
          body: body(
            cite({ reference: ref.id, directQuote: true, locator: '12' }),
            cite({ reference: ref.id, secondary: true, originalAuthor: 'ابن خلدون' }),
          ),
        }),
      ).resolves.toBeTruthy()
    })
  })

  describe('body figures (P2-04)', () => {
    const t = (text: string) => ({
      type: 'text',
      text,
      detail: 0,
      format: 0,
      mode: 'normal',
      style: '',
      version: 1,
    })
    const p = (...children: object[]) => ({
      type: 'paragraph',
      direction: 'rtl',
      format: '',
      indent: 0,
      version: 1,
      textFormat: 0,
      textStyle: '',
      children,
    })
    const root = (...children: object[]) => ({
      root: { type: 'root', direction: 'rtl', format: '', indent: 0, version: 1, children },
    })
    let seq = 0
    const figure = (fields: Record<string, unknown>) => ({
      type: 'block',
      version: 2,
      format: '',
      fields: { id: `fig-${Date.now()}-${++seq}`, blockType: 'figure', ...fields },
    })
    const body = (...nodes: object[]) => root(p(t('مقدمة')), ...nodes) as unknown as Article['body']
    const image = async (status: 'approved' | 'pending') => {
      const png = await sharp({
        create: { width: 32, height: 32, channels: 3, background: '#2b5d7a' },
      })
        .png()
        .toBuffer()
      return payload.create({
        collection: 'media',
        data: { alt: `شكل ${tag}`, credit: 'موسوعة مُواكب', license: 'own', status } as Media,
        file: { data: png, mimetype: 'image/png', name: `${tag}-${++seq}.png`, size: png.length },
        overrideAccess: true,
      })
    }

    it('keeps the images figures show on the article and protects them', async () => {
      const first = await image('approved')
      const second = await image('approved')
      const created = await article({
        body: body(
          figure({ media: first.id, caption: root(p(t('مخطط الخلية'))) }),
          figure({ media: second.id, size: 'wide' }),
          figure({ media: first.id }),
        ),
      })
      expect((await get(created.id)).bodyMedia).toEqual([first.id, second.id])
      const { collectFigures } = await import('@/lexical/figures')
      expect(collectFigures(created.body).map((f) => f.number)).toEqual([1, 2, 3])

      await expect(
        payload.delete({ collection: 'media', id: second.id, overrideAccess: true }),
      ).rejects.toThrow()

      // Removing the figure releases the image.
      await payload.update({
        collection: 'articles',
        id: created.id,
        data: { checklist: SIGNED_CHECKLIST, body: body(figure({ media: first.id })) },
        ...as(editor),
      })
      expect((await get(created.id)).bodyMedia).toEqual([first.id])
      await payload.delete({ collection: 'media', id: second.id, overrideAccess: true })
    })

    it('refuses to publish a figure whose image awaits approval', async () => {
      const pending = await image('pending')
      await expect(article({ body: body(figure({ media: pending.id })) })).rejects.toThrow()
      const draft = await article({ body: body(figure({ media: pending.id })) }, editor, true)
      expect((await get(draft.id, true)).bodyMedia).toEqual([pending.id])

      await payload.update({
        collection: 'media',
        id: pending.id,
        data: { status: 'approved' },
        overrideAccess: true,
      })
      const published = await payload.update({
        collection: 'articles',
        id: draft.id,
        data: { _status: 'published' },
        ...as(editor),
      })
      expect(published._status).toBe('published')
    })

    it('refuses a figure without an image or with an overlong caption', async () => {
      const ok = await image('approved')
      await expect(article({ body: body(figure({})) })).rejects.toThrow()
      await expect(
        article({ body: body(figure({ media: ok.id, caption: root(p(t('أ'.repeat(601)))) })) }),
      ).rejects.toThrow()
    })
  })

  describe('body tables (P2-05)', () => {
    const t = (text: string) => ({
      type: 'text',
      text,
      detail: 0,
      format: 0,
      mode: 'normal',
      style: '',
      version: 1,
    })
    const p = (...children: object[]) => ({
      type: 'paragraph',
      direction: 'rtl',
      format: '',
      indent: 0,
      version: 1,
      textFormat: 0,
      textStyle: '',
      children,
    })
    const root = (...children: object[]) => ({
      root: { type: 'root', direction: 'rtl', format: '', indent: 0, version: 1, children },
    })
    const el = { direction: 'rtl', format: '', indent: 0, version: 1 }
    const cell = (header: boolean, ...content: object[]) => ({
      type: 'tablecell',
      ...el,
      backgroundColor: null,
      colSpan: 1,
      rowSpan: 1,
      headerState: header ? 1 : 0,
      children: [p(...content)],
    })
    const row = (...cells: object[]) => ({ type: 'tablerow', ...el, children: cells })
    const grid = (columns: number, ...extra: object[]) =>
      root(
        {
          type: 'table',
          ...el,
          children: [
            row(...Array.from({ length: columns }, (_, i) => cell(true, t(`عمود ${i + 1}`)))),
            row(...Array.from({ length: columns }, () => cell(false, t('1')))),
          ],
        },
        ...extra,
      )
    let seq = 0
    const table = (fields: Record<string, unknown>) => ({
      type: 'block',
      version: 2,
      format: '',
      fields: { id: `tbl-${Date.now()}-${++seq}`, blockType: 'table', ...fields },
    })
    const body = (...nodes: object[]) => root(p(t('مقدمة')), ...nodes) as unknown as Article['body']
    const cite = (reference: number) => ({
      type: 'inlineBlock',
      version: 1,
      fields: { id: `tcite-${Date.now()}-${++seq}`, blockType: 'citation', reference },
    })

    it('saves numbered tables and adds the references their cells and sources cite', async () => {
      const ref = (title: string) =>
        payload.create({
          collection: 'references',
          data: {
            type: 'book',
            tier: '1',
            title: `${title} ${tag}`,
            year: 2001,
            contributors: [{ role: 'author', kind: 'person', family: 'حسن' }],
          },
          overrideAccess: true,
        })
      const inCell = await ref('في خلية')
      const inSource = await ref('في المصدر')
      const created = await article({
        body: body(
          table({ title: 'أول', grid: grid(3) }),
          table({
            title: 'ثانٍ',
            grid: root({
              type: 'table',
              ...el,
              children: [row(cell(true, t('القيمة')), cell(false, t('46.6 '), cite(inCell.id)))],
            }),
            source: root(p(t('مقتبس من '), cite(inSource.id))),
          }),
        ),
      })
      const { collectTables } = await import('@/lexical/tables')
      expect(collectTables(created.body).map((x) => x.number)).toEqual([1, 2])
      const refs = ((await get(created.id)).references ?? []).map((r) =>
        typeof r === 'object' ? r.id : r,
      )
      expect(refs).toEqual(expect.arrayContaining([inCell.id, inSource.id]))
    })

    it('refuses a table without a title, an empty or oversized grid, or stray text', async () => {
      const refused = (fields: Record<string, unknown>) =>
        expect(article({ body: body(table(fields)) })).rejects.toThrow()
      await refused({ grid: grid(2) })
      await refused({ title: '  ', grid: grid(2) })
      await refused({ title: 'أ'.repeat(201), grid: grid(2) })
      await refused({ title: 'فارغ' })
      await refused({ title: 'عريض', grid: grid(11) })
      await refused({ title: 'نص خارجه', grid: grid(2, p(t('سطر خارج الجدول'))) })
      await refused({
        title: 'جدولان',
        grid: root(...(grid(2).root.children as object[]), ...(grid(2).root.children as object[])),
      })
      await refused({
        title: 'مصدر طويل',
        grid: grid(2),
        source: root(p(t('م'.repeat(401)))),
      })
      await expect(
        article({ body: body(table({ title: 'سليم', grid: grid(10, p()) })) }),
      ).resolves.toBeTruthy()
    })
  })

  describe('body formulas (P2-06)', () => {
    const t = (text: string) => ({
      type: 'text',
      text,
      detail: 0,
      format: 0,
      mode: 'normal',
      style: '',
      version: 1,
    })
    const p = (...children: object[]) => ({
      type: 'paragraph',
      direction: 'rtl',
      format: '',
      indent: 0,
      version: 1,
      textFormat: 0,
      textStyle: '',
      children,
    })
    const root = (...children: object[]) => ({
      root: { type: 'root', direction: 'rtl', format: '', indent: 0, version: 1, children },
    })
    let seq = 0
    const id = () => `fx-${Date.now()}-${++seq}`
    const inline = (blockType: string, fields: Record<string, unknown>) => ({
      type: 'inlineBlock',
      version: 1,
      fields: { id: id(), blockType, ...fields },
    })
    const equation = (fields: Record<string, unknown>) => ({
      type: 'block',
      version: 2,
      format: '',
      fields: { id: id(), blockType: 'equation', ...fields },
    })
    const body = (...nodes: object[]) => root(...nodes) as unknown as Article['body']

    it('saves inline math and chemistry and equations, in the body and in table cells', async () => {
      const created = await article({
        body: body(
          p(
            t('الطاقة '),
            inline('math', { tex: 'E = mc^2' }),
            t(' والماء '),
            inline('chem', { formula: 'H2O' }),
          ),
          equation({ notation: 'math', tex: '\\int_0^1 x^2\\,dx = \\frac{1}{3}' }),
          equation({ notation: 'chem', tex: 'CH4 + 2O2 -> CO2 + 2H2O' }),
          {
            type: 'block',
            version: 2,
            format: '',
            fields: {
              id: id(),
              blockType: 'table',
              title: 'صيغ',
              grid: root({
                type: 'table',
                direction: 'rtl',
                format: '',
                indent: 0,
                version: 1,
                children: [
                  {
                    type: 'tablerow',
                    direction: 'rtl',
                    format: '',
                    indent: 0,
                    version: 1,
                    children: [
                      {
                        type: 'tablecell',
                        direction: 'rtl',
                        format: '',
                        indent: 0,
                        version: 1,
                        backgroundColor: null,
                        colSpan: 1,
                        rowSpan: 1,
                        headerState: 0,
                        children: [p(inline('chem', { formula: 'NaCl' }))],
                      },
                    ],
                  },
                ],
              }),
            },
          },
        ),
      })
      expect(created.id).toBeTruthy()
    })

    it('refuses formulas KaTeX can’t render, untrusted commands and overlong sources', async () => {
      const refused = (...nodes: object[]) =>
        expect(article({ body: body(...nodes) })).rejects.toThrow()
      await refused(p(inline('math', { tex: '\\frac{1}{' })))
      await refused(p(inline('math', { tex: '  ' })))
      await refused(p(inline('math', { tex: '\\href{javascript:alert(1)}{x}' })))
      await refused(p(inline('chem', { formula: '\\htmlStyle{color:red}{H2O}' })))
      await refused(p(inline('math', { tex: 'x'.repeat(501) })))
      await refused(equation({ notation: 'math', tex: 'x'.repeat(2001) }))
      await refused(equation({ notation: 'physics', tex: 'x' }))
      await refused(equation({ notation: 'chem', tex: '\\includegraphics{https://x.test/a.png}' }))
    })
  })

  describe('callouts, videos, galleries and links (P2-07)', () => {
    const t = (text: string) => ({
      type: 'text',
      text,
      detail: 0,
      format: 0,
      mode: 'normal',
      style: '',
      version: 1,
    })
    const p = (...children: object[]) => ({
      type: 'paragraph',
      direction: 'rtl',
      format: '',
      indent: 0,
      version: 1,
      textFormat: 0,
      textStyle: '',
      children,
    })
    const root = (...children: object[]) => ({
      root: { type: 'root', direction: 'rtl', format: '', indent: 0, version: 1, children },
    })
    let seq = 0
    const id = () => `p207-${Date.now()}-${++seq}`
    const block = (blockType: string, fields: Record<string, unknown>) => ({
      type: 'block',
      version: 2,
      format: '',
      fields: { id: id(), blockType, ...fields },
    })
    const inline = (blockType: string, fields: Record<string, unknown>) => ({
      type: 'inlineBlock',
      version: 1,
      fields: { id: id(), blockType, ...fields },
    })
    const link = (fields: Record<string, unknown>, text = 'مقالة') => ({
      type: 'link',
      direction: 'rtl',
      format: '',
      indent: 0,
      version: 3,
      fields: { newTab: false, ...fields },
      children: [t(text)],
    })
    const body = (...nodes: object[]) => root(p(t('مقدمة')), ...nodes) as unknown as Article['body']
    const image = async (status: 'approved' | 'pending') => {
      const png = await sharp({
        create: { width: 24, height: 24, channels: 3, background: '#5c1d3a' },
      })
        .png()
        .toBuffer()
      return payload.create({
        collection: 'media',
        data: { alt: `صورة ${tag}`, credit: 'موسوعة مُواكب', license: 'own', status } as Media,
        file: {
          data: png,
          mimetype: 'image/png',
          name: `p207-${tag}-${++seq}.png`,
          size: png.length,
        },
        overrideAccess: true,
      })
    }
    const callout = (fields: Record<string, unknown> = {}) =>
      block('callout', { kind: 'definition', body: root(p(t('الخلية وحدة الحياة.'))), ...fields })
    const video = (fields: Record<string, unknown> = {}) =>
      block('video', {
        url: 'https://www.youtube.com/watch?v=dQw4w9WgXcQ&t=30',
        title: 'انقسام الخلية',
        credit: 'وكالة ناسا',
        ...fields,
      })

    it('saves callouts, videos, galleries, authority identifiers and links to articles', async () => {
      const [a, b] = [await image('approved'), await image('approved')]
      const target = await article()
      const created = await article({
        body: body(
          callout({
            title: 'الخلية',
            body: root(
              p(t('انظر '), inline('authority', { authority: 'mesh', identifier: 'D002477' })),
            ),
          }),
          callout({ kind: 'warning' }),
          video({ caption: root(p(t('مشهد مجهري'))) }),
          video({ url: 'https://vimeo.com/76979871' }),
          block('gallery', { images: [a.id, b.id], caption: root(p(t('مراحل الانقسام'))) }),
          p(
            t('الماء '),
            inline('authority', { authority: 'chebi', identifier: 'CHEBI:15377' }),
            t(' و'),
            link({ linkType: 'internal', doc: { relationTo: 'articles', value: target.id } }),
          ),
        ),
      })
      expect((await get(created.id)).bodyMedia).toEqual([a.id, b.id])

      // A gallery's images are protected like a figure's.
      await expect(
        payload.delete({ collection: 'media', id: b.id, overrideAccess: true }),
      ).rejects.toThrow()
    })

    it('refuses to publish a gallery with an image awaiting approval', async () => {
      const [ok, pending] = [await image('approved'), await image('pending')]
      const gallery = block('gallery', { images: [ok.id, pending.id] })
      await expect(article({ body: body(gallery) })).rejects.toThrow()
      const draft = await article({ body: body(gallery) }, editor, true)
      expect((await get(draft.id, true)).bodyMedia).toEqual([ok.id, pending.id])
    })

    it('refuses malformed callouts, videos, galleries and identifiers', async () => {
      const ok = await image('approved')
      const refused = (...nodes: object[]) =>
        expect(article({ body: body(...nodes) })).rejects.toThrow()
      await refused(callout({ kind: 'tip' }))
      await refused(callout({ body: root(p(t('  '))) }))
      await refused(callout({ title: 'ع'.repeat(121) }))
      await refused(callout({ body: root(p(t('ع'.repeat(1501)))) }))
      await refused(video({ url: 'https://evil.example/watch?v=dQw4w9WgXcQ' }))
      await refused(video({ url: 'javascript:alert(1)' }))
      await refused(video({ title: '' }))
      await refused(video({ credit: ' ' }))
      await refused(block('gallery', { images: [ok.id] }))
      await refused(block('gallery', { images: Array.from({ length: 13 }, () => ok.id) }))
      await refused(p(inline('authority', { authority: 'mesh', identifier: 'Q42' })))
      await refused(p(inline('authority', { authority: 'orcid', identifier: '0000' })))
    })

    it('refuses a link to an article that does not exist', async () => {
      await expect(
        article({
          body: body(
            p(link({ linkType: 'internal', doc: { relationTo: 'articles', value: 999999999 } })),
          ),
        }),
      ).rejects.toThrow()
    })
  })

  describe('readers', () => {
    it('see published, unarchived articles only, and never unpublished changes', async () => {
      const draft = await article({}, editor, true)
      const live = await article({ summary: 'الموجز المنشور' })
      await payload.update({
        collection: 'articles',
        id: live.id,
        data: { summary: 'تعديل لم يُنشر' },
        draft: true,
        ...as(editor),
      })
      const archived = await article({ archived: true })

      const seen = await payload.find({
        collection: 'articles',
        where: { id: { in: [draft.id, live.id, archived.id] } },
        ...anonymous,
      })
      expect(seen.docs.map((d) => d.id)).toEqual([live.id])
      expect(seen.docs[0]!.summary).toBe('الموجز المنشور')
      expect(seen.docs[0]!.createdBy).toBeUndefined()
      await expect(
        payload.findByID({ collection: 'articles', id: draft.id, draft: true, ...anonymous }),
      ).rejects.toThrow()

      const staff = await payload.find({
        collection: 'articles',
        where: { id: { in: [draft.id, live.id, archived.id] } },
        ...as(reviewer),
      })
      expect(staff.totalDocs).toBe(3)
    })
  })

  describe('placement and scope', () => {
    it('places articles on approved nodes inside the editor’s subtrees', async () => {
      await rejectsOn(article({ primaryNode: domainB.id }), 'primaryNode')
      await rejectsOn(article({ primaryNode: proposedA.id }), 'primaryNode')
      const own = await article()
      await rejectsOn(
        payload.update({
          collection: 'articles',
          id: own.id,
          data: { primaryNode: domainB.id },
          ...as(editor),
        }),
        'primaryNode',
      )
      const moved = await payload.update({
        collection: 'articles',
        id: own.id,
        data: { checklist: SIGNED_CHECKLIST, primaryNode: domainB.id },
        ...as(superAdmin),
      })
      expect(relationId(moved.primaryNode as number)).toBe(domainB.id)
    })

    it('refuses publishing a draft someone else moved out of the editor’s scope', async () => {
      const own = await article()
      await payload.update({
        collection: 'articles',
        id: own.id,
        data: { primaryNode: domainB.id },
        draft: true,
        ...as(superAdmin),
      })
      // As the admin form sends it: the draft's placement along with the publish.
      await rejectsOn(
        payload.update({
          collection: 'articles',
          id: own.id,
          data: { _status: 'published', primaryNode: domainB.id },
          ...as(editor),
        }),
        'primaryNode',
      )
      // Publishing without the placement keeps the published, in-scope one.
      const published = await payload.update({
        collection: 'articles',
        id: own.id,
        data: { checklist: SIGNED_CHECKLIST, _status: 'published' },
        ...as(editor),
      })
      expect(relationId(published.primaryNode as number)).toBe(fieldA.id)
    })

    it('lets an editor reach a draft moved into their scope, not take down its live version', async () => {
      const theirs = await article({ primaryNode: domainB.id }, otherEditor)
      await payload.update({
        collection: 'articles',
        id: theirs.id,
        data: { primaryNode: fieldA.id },
        draft: true,
        ...as(superAdmin),
      })
      // The draft is theirs to work on…
      await payload.update({
        collection: 'articles',
        id: theirs.id,
        data: { summary: `ملخص ${tag}` },
        draft: true,
        ...as(editor),
      })
      // …but unpublishing or archiving acts where the article is live, outside their scope.
      for (const data of [{ _status: 'draft' as const }, { archived: true }]) {
        await rejectsOn(
          payload.update({ collection: 'articles', id: theirs.id, data, ...as(editor) }),
          'primaryNode',
        )
      }
      const live = await get(theirs.id)
      expect(live._status).toBe('published')
      expect(live.archived ?? false).toBe(false)
      // The editor whose scope it is live in still can.
      const archived = await payload.update({
        collection: 'articles',
        id: theirs.id,
        data: { archived: true },
        ...as(otherEditor),
      })
      expect(archived.archived).toBe(true)
    })

    it('keeps editors off articles placed outside their subtrees', async () => {
      const theirs = await article({ primaryNode: domainB.id }, otherEditor)
      await expect(
        payload.update({
          collection: 'articles',
          id: theirs.id,
          data: { summary: 'x' },
          ...as(editor),
        }),
      ).rejects.toThrow()
      // Read-only for them, as for every staff member.
      const read = await payload.findByID({ collection: 'articles', id: theirs.id, ...as(editor) })
      expect(read.id).toBe(theirs.id)
    })

    it('lets an editor keep working on their own draft before it is placed', async () => {
      const unplaced = await payload.create({
        collection: 'articles',
        data: { titleAr: `بلا موضع ${tag}` } as Article,
        draft: true,
        ...as(editor),
      })
      const placed = await payload.update({
        collection: 'articles',
        id: unplaced.id,
        data: { primaryNode: fieldA.id },
        draft: true,
        ...as(editor),
      })
      expect(relationId(placed.primaryNode as number)).toBe(fieldA.id)
      await expect(
        payload.update({
          collection: 'articles',
          id: unplaced.id,
          data: { summary: 'x' },
          draft: true,
          ...as(otherEditor),
        }),
      ).rejects.toThrow()
    })

    it('lets editors sharing a subtree reach each other’s unpublished drafts', async () => {
      const draft = await article({}, editor, true)
      const edited = await payload.update({
        collection: 'articles',
        id: draft.id,
        data: { summary: 'من الزميل' },
        draft: true,
        ...as(colleague),
      })
      expect(edited.summary).toBe('من الزميل')
      await expect(
        payload.update({
          collection: 'articles',
          id: draft.id,
          data: { summary: 'x' },
          draft: true,
          ...as(otherEditor),
        }),
      ).rejects.toThrow()
      // A draft moved into another editor's subtree comes within their reach, and leaves it
      // for editors of the published placement only once published.
      await payload.update({
        collection: 'articles',
        id: draft.id,
        data: { primaryNode: domainB.id },
        draft: true,
        ...as(superAdmin),
      })
      const theirs = await payload.update({
        collection: 'articles',
        id: draft.id,
        data: { summary: 'من الآخر' },
        draft: true,
        ...as(otherEditor),
      })
      expect(theirs.summary).toBe('من الآخر')
    })

    it('refuses unverified sessions and editors deleting', async () => {
      const own = await article()
      const noCode = { ...editor, _strategy: 'local-jwt', hasTotp: true } as User
      await expect(
        payload.update({
          collection: 'articles',
          id: own.id,
          data: { summary: 'x' },
          user: noCode,
          overrideAccess: false,
        }),
      ).rejects.toThrow()
      await expect(
        payload.delete({ collection: 'articles', id: own.id, ...as(editor) }),
      ).rejects.toThrow()
      await payload.delete({ collection: 'articles', id: own.id, ...as(superAdmin) })
    })

    it('checks knowledge links: approved nodes, not the placement, no repeats', async () => {
      const link = (n: ClassificationNode) => ({ node: n.id, type: 'applied' as const })
      await rejectsOn(article({ crossLinks: [link(fieldA)] }), 'crossLinks.0.node')
      await rejectsOn(article({ crossLinks: [link(domainB), link(domainB)] }), 'crossLinks.1.node')
      await rejectsOn(article({ crossLinks: [link(proposedA)] }), 'crossLinks.0.node')
      // Cross-linked nodes may lie outside the editor's scope.
      const linked = await article({ crossLinks: [link(domainB)] })
      expect(linked.crossLinks).toHaveLength(1)
    })
  })

  describe('scheduled publishing', () => {
    it('publishes a draft when its job runs, as the editor who scheduled it', async () => {
      const draft = await article({}, editor, true)
      await payload.jobs.queue({
        task: 'schedulePublish',
        input: {
          type: 'publish',
          doc: { relationTo: 'articles', value: draft.id },
          user: { relationTo: 'users', value: editor.id },
        },
      })
      await payload.jobs.run()
      const after = await get(draft.id)
      expect(after._status).toBe('published')
      expect(after.publishedAt).toBeTruthy()
    })

    it('does not publish a reviewer’s later draft when the editor’s schedule runs', async () => {
      const live = await article({ summary: 'راجعه المحرر' })
      await payload.update({
        collection: 'articles',
        id: live.id,
        data: { summary: 'راجعه المحرر ثانية' },
        draft: true,
        ...as(editor),
      })
      await payload.jobs.queue({
        task: 'schedulePublish',
        input: {
          type: 'publish',
          doc: { relationTo: 'articles', value: live.id },
          user: { relationTo: 'users', value: editor.id },
        },
      })
      await payload.update({
        collection: 'articles',
        id: live.id,
        data: { summary: 'لم يره أحد' },
        draft: true,
        ...as(reviewer),
      })
      await payload.jobs.run()
      expect((await get(live.id)).summary).toBe('راجعه المحرر')
    })
  })

  describe('protection of what articles use', () => {
    it('refuses deleting authors, references, media and nodes articles use', async () => {
      const author = await payload.create({
        collection: 'authors',
        data: { nameAr: `مؤلف ${tag}` },
        overrideAccess: true,
      })
      const reference = await payload.create({
        collection: 'references',
        data: { type: 'book', tier: '1', title: `مرجع ${tag}` },
        overrideAccess: true,
      })
      const png = await sharp({
        create: { width: 64, height: 64, channels: 3, background: '#7a1f2b' },
      })
        .png()
        .toBuffer()
      const image = await payload.create({
        collection: 'media',
        data: { alt: `صورة ${tag}`, credit: 'موسوعة مُواكب', license: 'own' } as Media,
        file: { data: png, mimetype: 'image/png', name: `${tag}.png`, size: png.length },
        overrideAccess: true,
      })
      const leaf = await node({ level: 'L3', parent: fieldA.id })

      const draft = await article({}, editor, true)
      // Only the draft uses them: the published row has none of them.
      await payload.update({
        collection: 'articles',
        id: draft.id,
        data: {
          authors: [author.id],
          references: [reference.id],
          seo: { image: image.id },
          primaryNode: leaf.id,
        },
        draft: true,
        ...as(editor),
      })

      const refused = (
        collection: 'authors' | 'references' | 'media' | 'classification-nodes',
        id: number,
      ) => expect(payload.delete({ collection, id, overrideAccess: true })).rejects.toThrow()
      await refused('authors', author.id)
      await refused('references', reference.id)
      await refused('media', image.id)
      await refused('classification-nodes', leaf.id)

      await payload.delete({ collection: 'articles', id: draft.id, overrideAccess: true })
      await payload.delete({ collection: 'authors', id: author.id, overrideAccess: true })
      await payload.delete({ collection: 'references', id: reference.id, overrideAccess: true })
      await payload.delete({ collection: 'media', id: image.id, overrideAccess: true })
      await payload.delete({
        collection: 'classification-nodes',
        id: leaf.id,
        overrideAccess: true,
      })
    })
  })

  describe('reviewers', () => {
    it('create drafts in their supervisor’s scope only, never published', async () => {
      const draft = await article({}, reviewer, true)
      expect(draft._status).toBe('draft')
      expect(relationId(draft.createdBy as number)).toBe(reviewer.id)
      await expect(article({}, reviewer)).rejects.toThrow()
      await rejectsOn(article({ primaryNode: domainB.id }, reviewer, true), 'primaryNode')
      await expect(article({}, orphanReviewer, true)).rejects.toThrow()
    })

    it('save drafts over a live article without touching it', async () => {
      const live = await article({ summary: 'الأصل' })
      const draft = await payload.update({
        collection: 'articles',
        id: live.id,
        data: { summary: 'اقتراح المراجع' },
        draft: true,
        ...as(reviewer),
      })
      expect(draft.summary).toBe('اقتراح المراجع')
      expect((await get(live.id)).summary).toBe('الأصل')
      expect((await get(live.id, true)).summary).toBe('اقتراح المراجع')

      const write = (data: Partial<Article>, draft: boolean) =>
        payload.update({ collection: 'articles', id: live.id, data, draft, ...as(reviewer) })
      // Publishing, and any write to the live row (it would unpublish or overwrite it).
      await expect(write({ _status: 'published' }, true)).rejects.toThrow()
      await expect(write({ _status: 'published' }, false)).rejects.toThrow()
      await expect(write({ _status: 'draft' }, false)).rejects.toThrow()
      await expect(write({ summary: 'x' }, false)).rejects.toThrow()
      const stored = await get(live.id)
      expect(stored._status).toBe('published')
      expect(stored.summary).toBe('الأصل')

      // Restoring an old version over the live row.
      const { docs } = await payload.findVersions({
        collection: 'articles',
        where: { parent: { equals: live.id } },
        sort: 'createdAt',
        overrideAccess: true,
      })
      await expect(
        payload.restoreVersion({ collection: 'articles', id: docs[0].id, ...as(reviewer) }),
      ).rejects.toThrow()
    })

    it('cannot archive or feature, and work only in their supervisor’s scope', async () => {
      const live = await article()
      const draft = await payload.update({
        collection: 'articles',
        id: live.id,
        data: { archived: true, featured: true, featuredOrder: 1 },
        draft: true,
        ...as(reviewer),
      })
      expect(draft.archived).toBe(false)
      expect(draft.featured).toBe(false)
      expect(draft.featuredOrder ?? null).toBeNull()

      const outside = await article({ primaryNode: domainB.id }, otherEditor)
      await expect(
        payload.update({
          collection: 'articles',
          id: outside.id,
          data: { summary: 'x' },
          draft: true,
          ...as(reviewer),
        }),
      ).rejects.toThrow()
    })

    it('leave new articles their supervising editor can review and publish', async () => {
      const draft = await article({ summary: 'من المراجع' }, reviewer, true)
      await expect(
        payload.update({
          collection: 'articles',
          id: draft.id,
          data: { summary: 'x' },
          draft: true,
          ...as(otherEditor),
        }),
      ).rejects.toThrow()
      // A bare publish would put the reviewer's draft live unseen.
      await rejectsOn(
        payload.update({
          collection: 'articles',
          id: draft.id,
          data: { _status: 'published' },
          ...as(editor),
        }),
        '_status',
      )
      // As the admin form sends it, after the editor opened the draft and recorded the
      // reviews (reviewers can't record them).
      const latest = await get(draft.id, true)
      const published = await payload.update({
        collection: 'articles',
        id: draft.id,
        data: {
          ...latest,
          reviews: REVIEWED_C,
          checklist: SIGNED_CHECKLIST,
          _status: 'published',
        } as Article,
        ...as(editor),
      })
      expect(published._status).toBe('published')
      expect(published.summary).toBe('من المراجع')
      expect(published.publishedAt).toBeTruthy()
    })
  })

  describe('archiving', () => {
    it('lets editors archive in scope; readers lose the article, its code stays', async () => {
      const live = await article()
      const archived = await payload.update({
        collection: 'articles',
        id: live.id,
        data: { archived: true },
        ...as(editor),
      })
      expect(archived.archived).toBe(true)
      expect(archived.code).toBe(live.code)
      const seen = await payload.find({
        collection: 'articles',
        where: { id: { equals: live.id } },
        ...anonymous,
      })
      expect(seen.totalDocs).toBe(0)
      await expect(
        payload.delete({ collection: 'articles', id: live.id, ...as(editor) }),
      ).rejects.toThrow()

      const restored = await payload.update({
        collection: 'articles',
        id: live.id,
        data: { checklist: SIGNED_CHECKLIST, archived: false },
        ...as(editor),
      })
      expect(restored.archived).toBe(false)
    })
  })
})

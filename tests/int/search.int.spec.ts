import { getPayload, type Payload, type RequiredDataFromCollectionSlug } from 'payload'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'

import { WITHDRAWALS_SLUG } from '@/collections/Withdrawals'
import config from '@/payload.config'
import type { Article, ClassificationNode, Concept, Term, User } from '@/payload-types'
import { forgetEnsuredIndex, rebuildIndex, searchClient } from '@/search'
import { SEARCH_LOCALES } from '@/search/config'
import type { SearchDocument } from '@/search/documents'
import { foldQuery } from '@/search/fold'
import { exactCodeHit, parseSearchParams, runSearch, suggest } from '@/search/query'

import { publishable, type Publishable } from '../helpers/checklist'
import { cleanupTree, codeMaker } from '../helpers/tree'

/*
 * The search index (P3-12) against a real Meilisearch (docker compose). Skipped where none
 * answers (CI): the folding, documents and synonyms are pinned by the unit tests there.
 */

const host = process.env.MEILI_HOST
const available =
  Boolean(host && (process.env.MEILI_ADMIN_KEY || process.env.MEILI_MASTER_KEY)) &&
  (await fetch(`${host}/health`)
    .then((r) => r.ok)
    .catch(() => false))

const PASSWORD = 'int-Local-Only-Pass-1!'
const tag = `search-${Date.now()}`
const uid = `zz_test_${tag.replace(/\W/g, '_')}`
const { next: nextCode, issued } = codeMaker()

let payload: Payload
let ready: Publishable
let editor: User
let superAdmin: User
let domain: ClassificationNode
let field: ClassificationNode
const saved = { index: process.env.MEILI_INDEX, sync: process.env.SEARCH_SYNC }

const verified = (user: User) => ({ ...user, _strategy: 'totp' }) as User
const as = (user: User) => ({ user: verified(user), overrideAccess: false as const })

const client = () => searchClient()!
const index = () => client().index<SearchDocument>(uid)

/** Waits for every task the syncs queued on the test index. */
async function settle() {
  const { results } = await client().tasks.getTasks({
    indexUids: [uid],
    statuses: ['enqueued', 'processing'],
  })
  if (results.length) await client().tasks.waitForTasks(results.map((t) => t.uid))
}

async function search(q: string, filter?: string) {
  await settle()
  const res = await index().search(foldQuery(q), {
    locales: [...SEARCH_LOCALES],
    filter,
    limit: 50,
  })
  return res.hits.map((h) => h.id)
}

const docIds = async () => {
  await settle()
  const { results } = await index().getDocuments({ limit: 1000, fields: ['id'] })
  return results.map((d) => d.id)
}

let seq = 0
const publish = (data: Partial<Article> = {}) =>
  payload.create({
    collection: 'articles',
    data: {
      titleAr: `مقالة ${tag} ${++seq}`,
      primaryNode: field.id,
      ...ready,
      summary: 'ملخص المقالة',
      _status: 'published',
      ...data,
    } as Article,
    ...as(editor),
  })

describe.skipIf(!available)('Search index', () => {
  beforeAll(async () => {
    process.env.MEILI_INDEX = uid
    process.env.SEARCH_SYNC = 'on'
    forgetEnsuredIndex()
    payload = await getPayload({ config: await config })
    ready = await publishable(payload)
    const node = (data: Partial<ClassificationNode>) =>
      payload.create({
        collection: 'classification-nodes',
        data: {
          code: nextCode(),
          status: 'approved',
          ...data,
        } as RequiredDataFromCollectionSlug<'classification-nodes'>,
        overrideAccess: true,
      })
    domain = await node({ nameAr: `مجال ${tag}`, nameEn: `Domain ${tag}`, level: 'L1' })
    field = await node({
      nameAr: `علم الأحياء ${tag}`,
      nameEn: `Biology ${tag}`,
      level: 'L2',
      parent: domain.id,
      parentRelationType: 'genusSpecies',
      synonymsAr: [{ name: `البيولوجيا ${tag}` }],
    })
    const user = (name: string, data: Partial<User>) =>
      payload.create({
        collection: 'users',
        data: { email: `${tag}-${name}@example.test`, password: PASSWORD, ...data } as User,
        overrideAccess: true,
      })
    superAdmin = await user('admin', { role: 'superAdmin' })
    editor = await user('editor', { role: 'editor', scopeNodes: [domain.id] })
  })

  afterAll(async () => {
    process.env.SEARCH_SYNC = 'off'
    if (!payload) return
    const { docs } = await payload.find({
      collection: 'articles',
      where: { titleAr: { like: tag } },
      pagination: false,
      depth: 0,
      overrideAccess: true,
      select: { code: true },
    })
    await payload.db.deleteMany({
      collection: WITHDRAWALS_SLUG,
      where: { article: { in: docs.map((d) => d.id) } },
    })
    await payload.delete({
      collection: 'articles',
      where: { titleAr: { like: tag } },
      overrideAccess: true,
    })
    const concepts = await payload.find({
      collection: 'concepts',
      where: { nameAr: { like: tag } },
      pagination: false,
      depth: 0,
      overrideAccess: true,
      select: { code: true },
    })
    const ids = concepts.docs.map((c) => c.id)
    await payload.db.deleteMany({ collection: 'concept-history', where: { concept: { in: ids } } })
    await payload.db.deleteMany({ collection: 'terms', where: { concept: { in: ids } } })
    await payload.db.deleteMany({ collection: 'concepts', where: { id: { in: ids } } })
    await cleanupTree(payload, { tag, codes: issued })
    await payload.delete({
      collection: 'users',
      where: { email: { like: tag } },
      overrideAccess: true,
    })
    await searchClient()?.deleteIndexIfExists(uid)
    await searchClient()?.deleteIndexIfExists(`${uid}_next`)
    process.env.MEILI_INDEX = saved.index
    process.env.SEARCH_SYNC = saved.sync
    forgetEnsuredIndex()
  })

  it('creates the index with its settings on the first save', async () => {
    await publish({ titleAr: `الخليّة الحيّة ${tag}` })
    await settle()
    const settings = await index().getSettings()
    expect(settings.searchableAttributes?.[0]).toBe('s_title')
    expect(settings.filterableAttributes).toEqual(
      expect.arrayContaining(['kind', 'domain', 'field', 'level']),
    )
  })

  it('finds a published article whatever the spelling, and shows it as written', async () => {
    const a = await publish({
      titleAr: `المستشفى الجامعي ${tag}`,
      summary: 'تأسس عام ٢٠٢٤ للتعليم والبحث بالكيمياء.',
    })
    const id = `article-${a.id}`
    expect(await search(`مستشفي ${tag}`)).toContain(id)
    expect(await search(`المستشفى ${tag}`)).toContain(id)
    expect(await search(`2024 ${tag}`)).toContain(id)
    expect(await search(`الكيمياء ${tag}`)).toContain(id)

    const hit = (await index().search(foldQuery(`مستشفى ${tag}`))).hits.find((h) => h.id === id)
    expect(hit).toMatchObject({
      kind: 'article',
      title: `المستشفى الجامعي ${tag}`,
      summary: 'تأسس عام ٢٠٢٤ للتعليم والبحث بالكيمياء.',
      domain: domain.code,
      field: field.code,
      code: a.code,
    })
    expect(hit).not.toHaveProperty('s_body')
    expect(await search(tag, `field = "${field.code}" AND kind = "article"`)).toContain(id)
  })

  it('leaves drafts out and takes an article out when it stops being public', async () => {
    const draft = await payload.create({
      collection: 'articles',
      data: { titleAr: `مسودة ${tag}`, primaryNode: field.id } as Article,
      draft: true,
      ...as(editor),
    })
    const a = await publish({ titleAr: `مؤقتة ${tag}` })
    expect(await docIds()).toContain(`article-${a.id}`)
    expect(await docIds()).not.toContain(`article-${draft.id}`)

    await payload.update({
      collection: 'articles',
      id: a.id,
      data: { archived: true },
      ...as(superAdmin),
    })
    expect(await docIds()).not.toContain(`article-${a.id}`)
    // The sync read a row visitors can't see inside the save's transaction: the save stands.
    const stored = await payload.findByID({
      collection: 'articles',
      id: a.id,
      overrideAccess: true,
    })
    expect(stored.archived).toBe(true)
  })

  it('never fails a save when the search server is down', async () => {
    const host = process.env.MEILI_HOST
    process.env.MEILI_HOST = 'http://127.0.0.1:9'
    forgetEnsuredIndex()
    try {
      const a = await publish({ titleAr: `بلا بحث ${tag}` })
      const stored = await payload.findByID({
        collection: 'articles',
        id: a.id,
        overrideAccess: true,
      })
      expect(stored._status).toBe('published')
    } finally {
      process.env.MEILI_HOST = host
      forgetEnsuredIndex()
    }
  })

  it('takes a withdrawn article out of search', async () => {
    const a = await publish({ titleAr: `مسحوبة ${tag}` })
    expect(await docIds()).toContain(`article-${a.id}`)
    await payload.create({
      collection: WITHDRAWALS_SLUG,
      data: {
        article: a.id,
        reason: 'ثبت اختلاق بيانات في المصدر الرئيس.',
        scientificEditor: editor.id,
      } as RequiredDataFromCollectionSlug<typeof WITHDRAWALS_SLUG>,
      ...as(superAdmin),
    })
    expect(await docIds()).not.toContain(`article-${a.id}`)
  })

  it('indexes the tree and turns the term base into synonyms', async () => {
    expect(await search(`البيولوجيا ${tag}`)).toContain(`node-${field.id}`)
    const early = await publish({ titleAr: `مقدمة في الحاسوبتست ${tag}` })

    const c = await payload.create({
      collection: 'concepts',
      data: {
        nameAr: `حاسوب ${tag}`,
        definition: 'آلة تعالج البيانات',
        definitionSource: ready.references[1],
        field: field.id,
      } as RequiredDataFromCollectionSlug<'concepts'>,
      ...as(editor),
    })
    const term = (data: Partial<Term>) =>
      payload.create({
        collection: 'terms',
        data: {
          concept: c.id,
          form: 'arabic',
          usage: 'preferred',
          category: 'stable',
          status: 'verifying',
          sources: [ready.references[0]],
          ...data,
        } as RequiredDataFromCollectionSlug<'terms'>,
        ...as(editor),
      })
    await term({ text: `حاسوب ${tag}` })
    await term({ text: 'كمبيوترتست', usage: 'alternate' })
    await term({ text: 'حاسوبتست', usage: 'alternate' })
    // A draft concept is not public: not in search yet.
    expect(await docIds()).not.toContain(`concept-${c.id}`)
    await payload.update({
      collection: 'concepts',
      id: c.id,
      data: { status: 'active' } as Partial<Concept>,
      ...as(editor),
    })
    expect(await search('كمبيوترتست')).toContain(`concept-${c.id}`)
    // The article mentioned the term before the concept was public: activating it synced the
    // entries that mention its names, which now carry the synonyms.
    expect(await search('كمبيوترتست')).toContain(`article-${early.id}`)

    // A term added later reaches the same entries.
    await term({ text: 'عقلتست', usage: 'alternate' })
    expect(await search('عقلتست')).toEqual(
      expect.arrayContaining([`article-${early.id}`, `concept-${c.id}`]),
    )
    const a = await publish({ titleAr: `تاريخ بالكمبيوترتست ${tag}` })
    expect(await search('حاسوبتست')).toEqual(
      expect.arrayContaining([`article-${a.id}`, `article-${early.id}`]),
    )
  })

  it('answers the search page: hits, facets counted as if open, codes (P3-13)', async () => {
    const a = await publish({ titleAr: `النواة الذرية ${tag}` })
    const b = await publish({ titleAr: `نواة الخلية ${tag}` })
    await settle()

    // No node matches, but the kind facet still counts the articles, to switch to them.
    const none = await runSearch(parseSearchParams({ q: `نواة ${tag}`, kind: 'node' }))
    if (none.state !== 'results') throw new Error(`expected results, got ${none.state}`)
    expect(none.hits).toEqual([])
    expect(none.facets.kind.article).toBe(2)

    const out = await runSearch(
      parseSearchParams({ q: `نواة ${tag}`, kind: 'article', level: 'C' }),
    )
    if (out.state !== 'results') throw new Error(out.state)
    expect(out.total).toBe(2)
    expect(out.facets.level).toMatchObject({ C: 2 })
    expect(out.facets.domain[domain.code]).toBe(2)
    expect(out.hits[0]).not.toHaveProperty('s_title')

    const both = await runSearch(parseSearchParams({ q: `نواة ${tag}`, domain: domain.code }))
    if (both.state !== 'results') throw new Error(both.state)
    expect(both.hits.map((h) => h.id)).toEqual(
      expect.arrayContaining([`article-${a.id}`, `article-${b.id}`]),
    )

    // A code typed exactly is found, to go straight to the entry.
    const typed = String(a.code).toLowerCase()
    const byCode = await runSearch(parseSearchParams({ q: typed }))
    if (byCode.state !== 'results') throw new Error(byCode.state)
    expect(exactCodeHit(typed, byCode.hits)?.id).toBe(`article-${a.id}`)

    const suggestions = await suggest(`نواة ${tag}`)
    expect(suggestions.map((s) => s.code)).toEqual(expect.arrayContaining([a.code, b.code]))
    expect(Object.keys(suggestions[0]).sort()).toEqual(['code', 'href', 'kind', 'title', 'titleEn'])
    expect(await suggest('ن')).toEqual([])

    expect(await runSearch(parseSearchParams({}))).toEqual({ state: 'idle' })
    const host = process.env.MEILI_HOST
    process.env.MEILI_HOST = 'http://127.0.0.1:1'
    try {
      expect(await runSearch(parseSearchParams({ q: 'نواة' }))).toEqual({ state: 'unavailable' })
      expect(await suggest('نواة')).toEqual([])
    } finally {
      process.env.MEILI_HOST = host
    }
  })

  it('rebuilds the whole index and swaps it in', async () => {
    const a = await publish({ titleAr: `قبل البناء ${tag}` })
    await index().deleteDocument(`article-${a.id}`).waitTask()
    expect(await docIds()).not.toContain(`article-${a.id}`)

    const result = await rebuildIndex(payload)
    expect(result.uid).toBe(uid)
    expect(await docIds()).toEqual(
      expect.arrayContaining([`article-${a.id}`, `node-${field.id}`, `node-${domain.id}`]),
    )
    const indexes = await client().getIndexes({ limit: 1000 })
    expect(indexes.results.map((i) => i.uid)).not.toContain(`${uid}_next`)
    expect((await index().getSettings()).searchableAttributes?.[0]).toBe('s_title')
  })
})

import {
  createLocalReq,
  getPayload,
  type Payload,
  type RequiredDataFromCollectionSlug,
} from 'payload'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'

import { relationId } from '@/access/roles'
import { checkArticle } from '@/editorial/loadChecklist'
import { CONCEPT_CODE, TERM_CODE } from '@/lib/articleCode'
import config from '@/payload.config'
import type { Article, ClassificationNode, Concept, Term, User } from '@/payload-types'
import { loadConceptPage } from '@/terminology/page'

import { publishable, type Publishable } from '../helpers/checklist'
import { cleanupTree, codeMaker } from '../helpers/tree'

/*
 * The term base (P2-26): concepts and terms as records of their own, published once
 * complete, documented by the terminology officer after a second check, with their history;
 * term links in articles checked by the quality checklist, and level D's minimum references
 * counting the Arabic equivalents.
 */

const PASSWORD = 'int-Local-Only-Pass-1!'
const tag = `terms-${Date.now()}`
const { next: nextCode, issued } = codeMaker()

let payload: Payload
let ready: Publishable
let editor: User
let officer: User
let reviewer: User
let field: ClassificationNode
let refs: number[]

const verified = (user: User) => ({ ...user, _strategy: 'totp' }) as User
const as = (user: User) => ({ user: verified(user), overrideAccess: false as const })

const rejectsOn = (promise: Promise<unknown>, path: string) =>
  expect(promise).rejects.toMatchObject({
    data: { errors: expect.arrayContaining([expect.objectContaining({ path })]) },
  })

const concept = (user: User, data: Partial<Concept> = {}) =>
  payload.create({
    collection: 'concepts',
    data: { nameAr: `مفهوم ${tag}`, ...data } as RequiredDataFromCollectionSlug<'concepts'>,
    ...as(user),
  })

const term = (user: User, data: Partial<Term>) =>
  payload.create({
    collection: 'terms',
    data: {
      form: 'arabic',
      usage: 'preferred',
      category: 'stable',
      status: 'verifying',
      sources: [refs[0]],
      ...data,
    } as RequiredDataFromCollectionSlug<'terms'>,
    ...as(user),
  })

const updateConcept = (user: User, id: number, data: Partial<Concept>) =>
  payload.update({ collection: 'concepts', id, data, ...as(user) })
const updateTerm = (user: User, id: number, data: Partial<Term>) =>
  payload.update({ collection: 'terms', id, data, ...as(user) })

/** A published concept with a sourced definition and a preferred Arabic term. */
async function published(name: string) {
  const c = await concept(editor, {
    definition: `تعريف ${name}`,
    definitionSource: refs[1],
    field: field.id,
  })
  const preferred = await term(editor, { concept: c.id, text: `${name} ${tag}` })
  const active = await updateConcept(editor, c.id, { status: 'active' })
  return { concept: active, preferred }
}

const historyOf = async (id: number) =>
  (
    await payload.find({
      collection: 'concept-history',
      where: { concept: { equals: id } },
      sort: 'at',
      pagination: false,
      depth: 0,
      overrideAccess: true,
    })
  ).docs

describe('Term base', () => {
  beforeAll(async () => {
    payload = await getPayload({ config: await config })
    ready = await publishable(payload)
    refs = ready.references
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
    const user = (name: string, data: Partial<User>) =>
      payload.create({
        collection: 'users',
        data: { email: `${tag}-${name}@example.test`, password: PASSWORD, ...data } as User,
        overrideAccess: true,
      })
    editor = await user('editor', { role: 'editor', scopeNodes: [field.id] })
    officer = await user('officer', {
      role: 'reviewer',
      supervisor: editor.id,
      capabilities: ['terminologist'],
    })
    reviewer = await user('reviewer', { role: 'reviewer', supervisor: editor.id })
  })

  afterAll(async () => {
    // History is append-only and concepts outlive their drafts: clear them from the database.
    const { docs } = await payload.find({
      collection: 'concepts',
      where: { nameAr: { like: tag } },
      pagination: false,
      depth: 0,
      overrideAccess: true,
      select: { nameAr: true },
    })
    const ids = docs.map((d) => d.id)
    await payload.db.deleteMany({ collection: 'concept-history', where: { concept: { in: ids } } })
    await payload.db.deleteMany({ collection: 'terms', where: { concept: { in: ids } } })
    await payload.db.deleteMany({ collection: 'concepts', where: { id: { in: ids } } })
    await payload.delete({
      collection: 'articles',
      where: { titleAr: { like: tag } },
      overrideAccess: true,
    })
    await cleanupTree(payload, { tag, codes: issued })
    await payload.delete({
      collection: 'users',
      where: { email: { like: tag } },
      overrideAccess: true,
    })
  })

  it('gives codes, lets editors and the officer write, and hides drafts from readers', async () => {
    const c = await concept(editor)
    expect(c.code).toMatch(CONCEPT_CODE)
    expect(c.status).toBe('draft')
    await expect(concept(reviewer)).rejects.toThrow()
    const t = await term(officer, { concept: c.id, text: `خوارزمية ${tag}` })
    expect(t.code).toMatch(TERM_CODE)
    // The concept is named by its preferred Arabic term.
    const named = await payload.findByID({ collection: 'concepts', id: c.id, overrideAccess: true })
    expect(named.nameAr).toBe(`خوارزمية ${tag}`)

    await expect(
      payload.findByID({ collection: 'concepts', id: c.id, overrideAccess: false }),
    ).rejects.toThrow()
    const { totalDocs } = await payload.find({
      collection: 'terms',
      where: { id: { equals: t.id } },
      overrideAccess: false,
    })
    expect(totalDocs).toBe(0)
  })

  it('publishes a concept only with a sourced definition, a field and a preferred term', async () => {
    const c = await concept(editor)
    await rejectsOn(updateConcept(editor, c.id, { status: 'active' }), 'definition')
    await updateConcept(editor, c.id, { definition: 'تعريف', teamAuthored: true, field: field.id })
    await rejectsOn(updateConcept(editor, c.id, { status: 'active' }), 'status')
    const t = await term(editor, { concept: c.id, text: `مصطلح ${tag}` })
    await updateConcept(editor, c.id, { status: 'active' })

    const read = await payload.findByID({ collection: 'concepts', id: c.id, overrideAccess: false })
    expect(read.status).toBe('active')
    const publicTerm = await payload.findByID({
      collection: 'terms',
      id: t.id,
      overrideAccess: false,
    })
    expect(publicTerm.text).toBe(`مصطلح ${tag}`)
    expect(publicTerm.verification).toBeUndefined()
    // A published concept is retired, not deleted, and never returns to draft.
    await expect(
      payload.delete({ collection: 'concepts', id: c.id, ...as(editor) }),
    ).rejects.toThrow()
    await expect(payload.delete({ collection: 'terms', id: t.id, ...as(editor) })).rejects.toThrow()
    await rejectsOn(updateConcept(editor, c.id, { status: 'draft' }), 'status')
    // A draft is never retired before it was published.
    const other = await concept(editor)
    await rejectsOn(
      updateConcept(editor, other.id, { status: 'deprecated', retirementNote: 'خطأ' }),
      'status',
    )
  })

  it('applies the rules of accuracy to terms', async () => {
    const c = await concept(editor)
    await rejectsOn(term(editor, { concept: c.id, text: 'algorithm' }), 'text')
    await rejectsOn(
      term(editor, { concept: c.id, text: 'algorithm', form: 'original', usage: 'alternate' }),
      'lang',
    )
    await rejectsOn(
      term(editor, { concept: c.id, text: `أ ${tag}`, usage: 'alternate', coiner: 'فلان' }),
      'coinerSource',
    )
    await rejectsOn(
      term(editor, {
        concept: c.id,
        text: `ب ${tag}`,
        usage: 'alternate',
        novelty: { claimed: true, sense: 'arabic' },
      }),
      'novelty.databases',
    )
    await rejectsOn(
      term(editor, { concept: c.id, text: `ج ${tag}`, usage: 'alternate', sources: [] }),
      'sources',
    )
    await rejectsOn(
      term(editor, { concept: c.id, text: `د ${tag}`, usage: 'alternate', status: 'disputed' }),
      'sources',
    )
    const original = await term(editor, {
      concept: c.id,
      text: 'Algorithm',
      form: 'original',
      lang: 'EN',
      usage: 'preferred',
    })
    expect(original.lang).toBe('en')
  })

  it('documents a term by the officer after a second person checked it', async () => {
    const { preferred } = await published('موثق')
    await rejectsOn(
      updateTerm(officer, preferred.id, { status: 'documented' }),
      'verification.secondCheck',
    )
    await rejectsOn(
      updateTerm(editor, preferred.id, {
        verification: { secondCheck: true },
        status: 'documented',
      }),
      'status',
    )
    const checked = await updateTerm(editor, preferred.id, { verification: { secondCheck: true } })
    expect(relationId(checked.verification?.checkedBy ?? null)).toBe(editor.id)

    const documented = await updateTerm(officer, preferred.id, { status: 'documented' })
    expect(documented.status).toBe('documented')
    expect(relationId(documented.verification?.documentedBy ?? null)).toBe(officer.id)

    // Unticking the second check withdraws the documentation.
    const unchecked = await updateTerm(editor, preferred.id, {
      verification: { secondCheck: false },
    })
    expect(unchecked.status).toBe('verifying')
    await updateTerm(editor, preferred.id, { verification: { secondCheck: true } })
    await updateTerm(officer, preferred.id, { status: 'documented' })

    // Changing the wording withdraws the check and the documentation.
    const changed = await updateTerm(officer, preferred.id, { text: `موثق معدّل ${tag}` })
    expect(changed.status).toBe('verifying')
    expect(changed.verification?.secondCheck).toBe(false)
    expect(changed.verification?.checkedBy ?? null).toBeNull()

    // The officer is never their own second checker.
    await updateTerm(officer, preferred.id, { verification: { secondCheck: true } })
    await rejectsOn(
      updateTerm(officer, preferred.id, { status: 'documented' }),
      'verification.secondCheck',
    )
  })

  it('refuses documenting a term whose concept has the team’s own definition', async () => {
    const c = await concept(editor, { definition: 'تعريف', teamAuthored: true, field: field.id })
    const t = await term(editor, { concept: c.id, text: `فريق ${tag}` })
    await updateTerm(editor, t.id, { verification: { secondCheck: true } })
    await rejectsOn(updateTerm(officer, t.id, { status: 'documented' }), 'status')
  })

  it('keeps one preferred term, logs a new Arabic equivalent and a new definition', async () => {
    const { concept: c, preferred } = await published('قديم')
    await rejectsOn(updateTerm(editor, preferred.id, { usage: 'alternate' }), 'usage')
    const next = await term(editor, { concept: c.id, text: `جديد ${tag}` })
    const old = await payload.findByID({
      collection: 'terms',
      id: preferred.id,
      overrideAccess: true,
    })
    expect(old.usage).toBe('alternate')
    expect(
      (await payload.findByID({ collection: 'concepts', id: c.id, overrideAccess: true })).nameAr,
    ).toBe(next.text)

    // A documented term goes back to verification when the definition changes.
    await updateTerm(editor, next.id, { verification: { secondCheck: true } })
    await updateTerm(officer, next.id, { status: 'documented' })
    await payload.update({
      collection: 'concepts',
      id: c.id,
      data: { definition: 'تعريف أدق', changeNote: 'تدقيق' } as Partial<Concept>,
      ...as(editor),
    })
    const after = await payload.findByID({ collection: 'terms', id: next.id, overrideAccess: true })
    expect(after.status).toBe('verifying')

    const history = await historyOf(c.id)
    expect(history.map((h) => h.kind)).toEqual(['equivalent', 'definition'])
    expect(history[0]).toMatchObject({ before: `قديم ${tag}`, after: `جديد ${tag}` })
    expect(history[1]).toMatchObject({ before: 'تعريف قديم', after: 'تعريف أدق', note: 'تدقيق' })
    await expect(
      payload.update({
        collection: 'concept-history',
        id: history[0].id,
        data: { note: 'x' },
        ...as(editor),
      }),
    ).rejects.toThrow()
  })

  it('merges, splits and deprecates with a reason, into active concepts, in the history', async () => {
    const a = (await published('أ')).concept
    const b = (await published('ب')).concept
    const c = (await published('ج')).concept
    await rejectsOn(updateConcept(editor, a.id, { status: 'merged' }), 'mergedInto')
    await rejectsOn(
      updateConcept(editor, a.id, { status: 'merged', mergedInto: b.id }),
      'retirementNote',
    )
    await updateConcept(editor, a.id, {
      status: 'merged',
      mergedInto: b.id,
      retirementNote: 'ترادف',
    })
    await rejectsOn(updateConcept(editor, a.id, { status: 'active' }), 'status')
    await rejectsOn(
      updateConcept(editor, b.id, {
        status: 'split',
        splitInto: [c.id],
        retirementNote: 'دلالتان',
      }),
      'splitInto',
    )
    await updateConcept(editor, c.id, { status: 'deprecated', retirementNote: 'لم يعد مستعملًا' })
    await updateConcept(editor, c.id, { status: 'active' })

    expect((await historyOf(a.id))[0]).toMatchObject({ kind: 'merge', targets: [b.id] })
    expect((await historyOf(c.id)).map((h) => h.kind)).toEqual(['deprecation', 'reinstatement'])

    // The merged concept's page leads to the one that replaced it.
    const page = await loadConceptPage(payload, a.code!)
    expect(page).toEqual({ kind: 'redirect', to: `/t/${b.code}` })
  })

  it('keeps a merged concept’s terms and the concepts linking to it editable', async () => {
    const { concept: a, preferred } = await published('مدمج')
    const b = (await published('بديل')).concept
    const d = (await published('رابط')).concept
    await updateConcept(editor, d.id, { broader: [a.id], related: [a.id] })
    await updateConcept(editor, a.id, {
      status: 'merged',
      mergedInto: b.id,
      retirementNote: 'ترادف',
    })

    // Stored links stay valid; only a new link to a merged concept is refused.
    await updateTerm(editor, preferred.id, { text: preferred.text })
    await updateConcept(editor, d.id, { broader: [a.id], related: [a.id] })
    const e = (await published('جديد')).concept
    await rejectsOn(updateConcept(editor, e.id, { broader: [a.id] }), 'broader')
  })

  it('shows a published concept with its terms and sources, and leads a term code to it', async () => {
    const { concept: c, preferred } = await published('صفحة')
    const page = await loadConceptPage(payload, c.code!)
    expect(page?.kind).toBe('concept')
    if (page?.kind !== 'concept') return
    expect(page.terms.map((t) => t.id)).toEqual([preferred.id])
    expect(page.sources.size).toBe(2)
    expect(await loadConceptPage(payload, preferred.code!)).toEqual({
      kind: 'redirect',
      to: `/t/${c.code}#${preferred.code}`,
    })
    const draft = await concept(editor)
    expect(await loadConceptPage(payload, draft.code!)).toBeNull()
  })

  it('checks the terms an article links to, and counts level D’s Arabic equivalents', async () => {
    const draft = await concept(editor)
    const { concept: live } = await published('مربوط')
    const link = (id: number) => ({
      type: 'inlineBlock',
      version: 1,
      fields: { id: `g${id}`, blockType: 'glossaryTerm', text: 'مصطلح', concept: id },
    })
    const body = (ids: number[]) => ({
      root: {
        type: 'root',
        children: [{ type: 'paragraph', children: ids.map(link) }],
      },
    })
    const req = await createLocalReq({ user: verified(editor) }, payload)
    const item = async (doc: Partial<Article>) =>
      (await checkArticle(req, doc)).find((r) => r.item === 'terms')
    expect(await item({ body: body([live.id, draft.id]) as never })).toMatchObject({
      ok: false,
      linked: 2,
      unregistered: 1,
    })
    expect(await item({ body: body([live.id]) as never })).toMatchObject({ ok: true, linked: 1 })

    // Level D: one reference plus one per Arabic equivalent of the concepts it documents.
    const article = await payload.create({
      collection: 'articles',
      data: { titleAr: `مقالة ${tag}`, primaryNode: field.id, level: 'D' } as Article,
      draft: true,
      overrideAccess: true,
    })
    await term(editor, { concept: live.id, text: `بديل ${tag}`, usage: 'alternate' })
    await updateConcept(editor, live.id, { articles: [article.id] })
    const refsItem = (await checkArticle(req, { ...article, references: [refs[0]] })).find(
      (r) => r.item === 'minReferences',
    )
    expect(refsItem).toMatchObject({ min: 3, equivalents: 2, countOk: false })
  })
})

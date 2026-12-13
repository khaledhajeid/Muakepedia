import {
  createLocalReq,
  getPayload,
  type Payload,
  type RequiredDataFromCollectionSlug,
} from 'payload'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'

import { loadDossierPage } from '@/dossiers/page'
import { CRITERIA } from '@/dossiers/rules'
import { checkArticle } from '@/editorial/loadChecklist'
import { DOSSIER_CODE } from '@/lib/articleCode'
import config from '@/payload.config'
import type {
  Article,
  ClassificationNode,
  Dossier,
  DossierAssessment,
  DossierDecision,
  User,
} from '@/payload-types'

import { publishable, type Publishable } from '../helpers/checklist'
import { cleanupTree, codeMaker } from '../helpers/tree'

/*
 * Research dossiers (P2-27): proposed and built by editors, assessed independently against
 * the selection model, taken through the selection and production gates only by a recorded
 * leadership decision, shown to readers once in production, and required (approved for
 * production) by the quality checklist's first item.
 */

const PASSWORD = 'int-Local-Only-Pass-1!'
const tag = `dossiers-${Date.now()}`
const { next: nextNodeCode, issued } = codeMaker()

let payload: Payload
let ready: Publishable
let superAdmin: User
let editor: User
let reviewer: User
let assessor2: User
let field: ClassificationNode

const verified = (user: User) => ({ ...user, _strategy: 'totp' }) as User
const as = (user: User) => ({ user: verified(user), overrideAccess: false as const })

const rejectsOn = (promise: Promise<unknown>, path: string) =>
  expect(promise).rejects.toMatchObject({
    data: { errors: expect.arrayContaining([expect.objectContaining({ path })]) },
  })

const propose = (user: User, data: Partial<Dossier> = {}) =>
  payload.create({
    collection: 'dossiers',
    data: {
      titleAr: `ملف ${tag}`,
      rationale: 'لأن الحاجة إليه قائمة.',
      scope: 'يشمل كذا.',
      field: field.id,
      ...data,
    } as RequiredDataFromCollectionSlug<'dossiers'>,
    ...as(user),
  })

const updateDossier = (user: User, id: number, data: Partial<Dossier>) =>
  payload.update({ collection: 'dossiers', id, data, ...as(user) })

/** Every criterion scored `n`, each with a reason. */
const scored = (n: number, over: Partial<Record<(typeof CRITERIA)[number], number>> = {}) =>
  Object.fromEntries(
    CRITERIA.map((c) => [c, { score: over[c] ?? n, reason: `تعليل ${c}` }]),
  ) as unknown as DossierAssessment['criteria']

const assess = (user: User, dossier: number, data: Partial<DossierAssessment> = {}) =>
  payload.create({
    collection: 'dossier-assessments',
    data: {
      dossier,
      coi: { hasInterest: 'no' },
      criteria: scored(4),
      ...data,
    } as RequiredDataFromCollectionSlug<'dossier-assessments'>,
    ...as(user),
  })

const decide = (user: User, dossier: number, data: Partial<DossierDecision>) =>
  payload.create({
    collection: 'dossier-decisions',
    data: {
      dossier,
      rationale: 'مسوغ القرار.',
      ...data,
    } as RequiredDataFromCollectionSlug<'dossier-decisions'>,
    ...as(user),
  })

const stored = (id: number) =>
  payload.findByID({ collection: 'dossiers', id, depth: 0, overrideAccess: true })

/** A dossier past selection, being built. */
async function building() {
  const d = await propose(editor)
  await assess(reviewer, d.id)
  await assess(assessor2, d.id, { criteria: scored(3) })
  await decide(superAdmin, d.id, {
    gate: 'selection',
    outcome: 'approve',
    publicSummary: 'اختير لحاجة المكتبة العربية إليه.',
  })
  return updateDossier(editor, d.id, { status: 'building' })
}

const SECTIONS = {
  exclusions: 'يستبعد كذا.',
  scientificMap: 'الفروع والتخصصات.',
  researchQuestions: 'الأسئلة.',
  terminologyMap: 'المصطلحات.',
  encyclopedicPlan: 'المقالات.',
  productionPlan: 'الفريق والمخرجات.',
}

describe('Research dossiers', () => {
  beforeAll(async () => {
    payload = await getPayload({ config: await config })
    ready = await publishable(payload)
    field = await payload.create({
      collection: 'classification-nodes',
      data: {
        code: nextNodeCode(),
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
    superAdmin = await user('super', { role: 'superAdmin' })
    editor = await user('editor', { role: 'editor', scopeNodes: [field.id] })
    reviewer = await user('reviewer', { role: 'reviewer', supervisor: editor.id })
    assessor2 = await user('assessor', { role: 'editor', scopeNodes: [field.id] })
  })

  afterAll(async () => {
    // Assessments and decisions are kept for good: clear them from the database.
    const { docs } = await payload.find({
      collection: 'dossiers',
      where: { titleAr: { like: tag } },
      pagination: false,
      depth: 0,
      overrideAccess: true,
      select: { titleAr: true },
    })
    const ids = docs.map((d) => d.id)
    await payload.delete({
      collection: 'articles',
      where: { titleAr: { like: tag } },
      overrideAccess: true,
    })
    for (const collection of ['dossier-decisions', 'dossier-assessments'] as const) {
      await payload.db.deleteMany({ collection, where: { dossier: { in: ids } } })
    }
    await payload.db.deleteMany({ collection: 'dossiers', where: { id: { in: ids } } })
    await cleanupTree(payload, { tag, codes: issued })
    await payload.delete({
      collection: 'users',
      where: { email: { like: tag } },
      overrideAccess: true,
    })
  })

  it('lets editors propose, numbers dossiers and keeps proposals from readers', async () => {
    const d = await propose(editor)
    expect(d.code).toMatch(DOSSIER_CODE)
    expect(d.status).toBe('proposed')
    await expect(propose(reviewer)).rejects.toThrow()
    await expect(
      payload.findByID({ collection: 'dossiers', id: d.id, overrideAccess: false }),
    ).rejects.toThrow()
    // The gates are crossed by decision only, and one step at a time.
    await rejectsOn(updateDossier(editor, d.id, { status: 'approvedForSelection' }), 'status')
    await rejectsOn(updateDossier(editor, d.id, { status: 'building' }), 'status')
    // A proposal nobody assessed is deleted; the code is never reused.
    await payload.delete({ collection: 'dossiers', id: d.id, ...as(superAdmin) })
    const again = await propose(editor)
    expect(again.code).not.toBe(d.code)
  })

  it('takes independent assessments with reasons and declarations', async () => {
    const d = await propose(editor)
    await rejectsOn(
      assess(reviewer, d.id, {
        criteria: { ...scored(4), outreach: { score: 4, reason: '' } } as never,
      }),
      'criteria.outreach.reason',
    )
    await rejectsOn(assess(reviewer, d.id, { coi: { hasInterest: 'yes' } }), 'coi.details')
    await rejectsOn(
      assess(reviewer, d.id, {
        coi: { hasInterest: 'yes', details: 'أشارك في مشروع عن الموضوع.', material: true },
      }),
      'coi.material',
    )

    const mine = await assess(reviewer, d.id, {
      coi: { hasInterest: 'yes', details: 'عضو في جمعية الحقل.' },
    })
    expect(mine.weighted).toBe(80)
    expect(mine.assessor).toMatchObject({ id: reviewer.id })
    await rejectsOn(assess(reviewer, d.id), 'dossier')
    const theirs = await assess(assessor2, d.id, { criteria: scored(3) })

    // Each assessor reads only their own; the Super Admin reads all.
    const seen = await payload.find({
      collection: 'dossier-assessments',
      where: { dossier: { equals: d.id } },
      ...as(reviewer),
    })
    expect(seen.docs.map((a) => a.id)).toEqual([mine.id])
    const all = await payload.find({
      collection: 'dossier-assessments',
      where: { dossier: { equals: d.id } },
      ...as(superAdmin),
    })
    expect(all.totalDocs).toBe(2)
    await expect(
      payload.update({
        collection: 'dossier-assessments',
        id: theirs.id,
        data: { criteria: scored(1) },
        ...as(reviewer),
      }),
    ).rejects.toThrow()

    // The standing is the Super Admin's to see.
    const asSuper = await payload.findByID({ collection: 'dossiers', id: d.id, ...as(superAdmin) })
    expect(asSuper.standing).toMatchObject({ count: 2, score: 70, lowest: 3.5 })
    const asEditor = await payload.findByID({ collection: 'dossiers', id: d.id, ...as(editor) })
    expect(asEditor.standing).toBeUndefined()
  })

  it('selects by a recorded leadership decision that meets the model', async () => {
    const d = await propose(editor)
    await assess(reviewer, d.id)
    const approve = { gate: 'selection', outcome: 'approve', publicSummary: 'ملخص.' } as const
    // One assessment is not enough, and only the Super Admin decides.
    await rejectsOn(decide(superAdmin, d.id, approve), 'outcome')
    await assess(assessor2, d.id, { criteria: scored(3) })
    await expect(decide(editor, d.id, approve)).rejects.toThrow()
    await rejectsOn(decide(superAdmin, d.id, { ...approve, publicSummary: '' }), 'publicSummary')

    const decision = await decide(superAdmin, d.id, {
      ...approve,
      alternatives: [{ topic: 'موضوع بديل', reason: 'أضيق من أن يكون ملفًا' }],
    })
    expect(decision).toMatchObject({ score: 70, assessorCount: 2 })
    expect(decision.decidedBy).toMatchObject({ id: superAdmin.id })
    expect(decision.snapshot).toHaveLength(2)

    const after = await stored(d.id)
    expect(after.status).toBe('approvedForSelection')
    expect(after.selectionSummary).toBe('ملخص.')
    expect(after.selectedAt).toBeTruthy()

    // The record is kept as it was, and the assessments are closed.
    await expect(
      payload.update({
        collection: 'dossier-decisions',
        id: decision.id,
        data: { rationale: 'غيره' },
        ...as(superAdmin),
      }),
    ).rejects.toThrow()
    await expect(
      payload.delete({ collection: 'dossier-decisions', id: decision.id, ...as(superAdmin) }),
    ).rejects.toThrow()
    const own = await payload.find({
      collection: 'dossier-assessments',
      where: { dossier: { equals: d.id } },
      ...as(reviewer),
    })
    await rejectsOn(
      payload.update({
        collection: 'dossier-assessments',
        id: own.docs[0].id,
        data: { criteria: scored(5) },
        ...as(reviewer),
      }),
      'dossier',
    )
  })

  it('keeps rejections and refuses proposals below the threshold or with a weak criterion', async () => {
    const d = await propose(editor)
    await assess(reviewer, d.id, { criteria: scored(5, { outreach: 1 }) })
    await assess(assessor2, d.id, { criteria: scored(5, { outreach: 2 }) })
    await rejectsOn(
      decide(superAdmin, d.id, { gate: 'selection', outcome: 'approve', publicSummary: 'م' }),
      'outcome',
    )
    await decide(superAdmin, d.id, { gate: 'selection', outcome: 'defer' })
    expect((await stored(d.id)).status).toBe('proposed')
    // Still open to assessment: assessors don't see the scores behind the deferral.
    const deferred = await payload.find({
      collection: 'dossier-decisions',
      where: { dossier: { equals: d.id } },
      ...as(assessor2),
    })
    expect(deferred.docs[0]).toMatchObject({ outcome: 'defer' })
    expect(deferred.docs[0].snapshot).toBeUndefined()
    expect(deferred.docs[0].score).toBeUndefined()
    await decide(superAdmin, d.id, { gate: 'selection', outcome: 'reject' })
    expect((await stored(d.id)).status).toBe('rejected')
    await rejectsOn(updateDossier(editor, d.id, { status: 'proposed' }), 'status')
    await rejectsOn(
      payload.delete({ collection: 'dossiers', id: d.id, ...as(superAdmin) }),
      'status',
    )
  })

  it('approves for production once the seven sections are written, then shows it to readers', async () => {
    const d = await building()
    await rejectsOn(decide(superAdmin, d.id, { gate: 'selection', outcome: 'approve' }), 'gate')
    await rejectsOn(decide(superAdmin, d.id, { gate: 'production', outcome: 'approve' }), 'outcome')
    await expect(
      payload.findByID({ collection: 'dossiers', id: d.id, overrideAccess: false }),
    ).rejects.toThrow()

    await updateDossier(editor, d.id, SECTIONS)
    await decide(superAdmin, d.id, { gate: 'production', outcome: 'approve' })
    const approved = await stored(d.id)
    expect(approved.status).toBe('approvedForProduction')
    expect(approved.productionApprovedAt).toBeTruthy()

    // Readers see the rationale, scope and exclusions, not the team's working sections.
    const seen = await payload.findByID({ collection: 'dossiers', id: d.id, overrideAccess: false })
    expect(seen.exclusions).toBe(SECTIONS.exclusions)
    expect(seen.selectionSummary).toBeTruthy()
    expect(seen.productionPlan).toBeUndefined()
    expect(seen.scientificMap).toBeUndefined()
    expect(seen.standing).toBeUndefined()
    const page = await loadDossierPage(payload, d.code!)
    expect(page?.dossier.id).toBe(d.id)
    expect(page?.field).toBe(field.nameAr)
    expect(await loadDossierPage(payload, 'MAD-99999')).toBeNull()

    // Completed as version 1.0; each update after that steps the version.
    await updateDossier(editor, d.id, { status: 'inProduction' })
    const done = await updateDossier(editor, d.id, { status: 'complete' })
    expect(done.version).toBe('1.0')
    await updateDossier(editor, d.id, { status: 'updating' })
    expect((await updateDossier(editor, d.id, { status: 'complete' })).version).toBe('1.1')
    // The server's fields aren't written by hand.
    await updateDossier(editor, d.id, { version: '9.0', selectionSummary: 'مزوّر' } as never)
    expect(await stored(d.id)).toMatchObject({
      version: '1.1',
      selectionSummary: approved.selectionSummary,
    })
  })

  it('publishes an article only from a dossier approved for production (checklist item 1)', async () => {
    const d = await building()
    const req = await createLocalReq({ user: verified(editor) }, payload)
    const doc = {
      titleAr: `مقالة ${tag}`,
      primaryNode: field.id,
      ...ready,
    } as Partial<Article>
    const item = async (primaryDossier: number | null) =>
      (await checkArticle(req, { ...doc, primaryDossier })).find((r) => r.item === 'level')

    expect(await item(null)).toMatchObject({ ok: false, level: true, dossier: false })
    expect(await item(d.id)).toMatchObject({ ok: false, dossier: false })
    expect(await item(ready.primaryDossier)).toMatchObject({ ok: true, dossier: true })

    // A published article appears on its dossier's page.
    const article = await payload.create({
      collection: 'articles',
      data: { ...doc, _status: 'published' } as RequiredDataFromCollectionSlug<'articles'>,
      ...as(editor),
    })
    const shared = await stored(ready.primaryDossier)
    const page = await loadDossierPage(payload, shared.code!)
    expect(page?.articles.map((a) => a.code)).toContain(article.code)
  })
})

import { getPayload, type Payload, type RequiredDataFromCollectionSlug } from 'payload'
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'

import { relationId } from '@/access/roles'
import config from '@/payload.config'
import type { ClassificationNode, NodeProposal, User } from '@/payload-types'

import { cleanupTree, codeMaker } from '../helpers/tree'

/*
 * Node proposals (P2-14; methodology §12–13, Tables 18–19): the 12-field form, minor and
 * major routing, the six steps with who may take each, implementation in the tree with the
 * change log citing the proposal, and the emails. Against the real database.
 */

const PASSWORD = 'int-Local-Only-Pass-1!'
const tag = `proposals-${Date.now()}`
const email = (name: string) => `${tag}-${name}@example.test`
const { next: nextCode, issued } = codeMaker()

let payload: Payload
let lead: User
let engineer: User
let otherEngineer: User
let editor: User
let reviewer: User
let discipline: ClassificationNode
let otherDiscipline: ClassificationNode
let branch: ClassificationNode
let field: ClassificationNode

const verified = (user: User) => ({ ...user, _strategy: 'totp' }) as User
const as = (user: User) => ({ user: verified(user), overrideAccess: false as const })

const rejectsOn = (promise: Promise<unknown>, path: string) =>
  expect(promise).rejects.toMatchObject({ data: { errors: [expect.objectContaining({ path })] } })

type Sent = { to: string; subject: string; html: string }
const sent: Sent[] = []
/** Who among this suite's accounts was emailed (the database is shared with other suites). */
const mailed = () => sent.map((m) => m.to).filter((to) => to.startsWith(tag))

let seq = 0
const nameOf = (what: string) => `${what} ${tag} ${++seq}`

const newNodeForm = (level: 'L3' | 'L4', parent: number) => {
  const name = nameOf('مدخل مقترح')
  return {
    kind: 'create' as const,
    nameAr: name,
    nameEn: `Proposed ${tag} ${seq}`,
    level,
    definition: 'تعريف علمي محرَّر.',
    scope: 'ما يغطيه المدخل.',
    includes: [{ item: 'موضوع داخل' }],
    excludes: [{ item: 'موضوع خارج' }],
    proposedCode: nextCode(),
    parent,
    parentRelationType: 'genusSpecies' as const,
    sources: [{ citation: 'مصدر تصنيفي مرجعي' }],
    justification: 'لا يتسع له مدخل قائم.',
    expectedMaterial: 'ثلاث مقالات في الملف الأول.',
  }
}

const submit = (user: User, data: Partial<NodeProposal>) =>
  payload.create({
    collection: 'node-proposals',
    data: data as RequiredDataFromCollectionSlug<'node-proposals'>,
    depth: 0,
    ...as(user),
  })

const update = (user: User, id: number, data: Partial<NodeProposal>) =>
  payload.update({ collection: 'node-proposals', id, data, depth: 0, ...as(user) })

const getProposal = (id: number) =>
  payload.findByID({ collection: 'node-proposals', id, depth: 0, overrideAccess: true })

const comment = (body: string) => [{ body }] as NodeProposal['comments']

/** Submitted, screened and decided: ready to be carried out. */
const approved = async (by: User, decider: User, data: Partial<NodeProposal>) => {
  const p = await submit(by, data)
  await update(engineer, p.id, { status: 'screened' })
  return update(decider, p.id, { status: 'approved', rationale: 'يسد فجوة في الشجرة.' })
}

describe('Node proposals', () => {
  beforeAll(async () => {
    payload = await getPayload({ config: await config })
    const node = (data: Partial<ClassificationNode>) =>
      payload.create({
        collection: 'classification-nodes',
        data: {
          code: nextCode(),
          status: 'approved',
          parentRelationType: data.parent ? 'genusSpecies' : undefined,
          ...data,
        } as RequiredDataFromCollectionSlug<'classification-nodes'>,
        overrideAccess: true,
      })
    const domain = await node({ nameAr: `مجال ${tag}`, nameEn: `Domain ${tag}`, level: 'L1' })
    field = await node({
      nameAr: `حقل ${tag}`,
      nameEn: `Field ${tag}`,
      level: 'L2',
      parent: domain.id,
    })
    discipline = await node({
      nameAr: `علم ${tag}`,
      nameEn: `Discipline ${tag}`,
      level: 'L3',
      parent: field.id,
    })
    otherDiscipline = await node({
      nameAr: `علم آخر ${tag}`,
      nameEn: `Other discipline ${tag}`,
      level: 'L3',
      parent: field.id,
    })
    branch = await node({
      nameAr: `فرع ${tag}`,
      nameEn: `Branch ${tag}`,
      level: 'L4',
      parent: discipline.id,
    })

    const seed = (n: string, data: Partial<User>) =>
      payload.create({
        collection: 'users',
        data: { email: email(n), password: PASSWORD, role: 'reviewer', ...data },
        overrideAccess: true,
      })
    lead = await seed('lead', { role: 'superAdmin' })
    engineer = await seed('engineer', {
      role: 'editor',
      scopeNodes: [domain.id],
      capabilities: ['knowledgeEngineer'],
    })
    otherEngineer = await seed('engineer2', {
      role: 'editor',
      scopeNodes: [domain.id],
      capabilities: ['knowledgeEngineer'],
    })
    editor = await seed('editor', { role: 'editor', scopeNodes: [domain.id] })
    reviewer = await seed('reviewer', { supervisor: editor.id })
    vi.spyOn(payload, 'sendEmail').mockImplementation(async (message) => {
      sent.push(message as Sent)
      return undefined
    })
  })

  beforeEach(() => {
    sent.length = 0
  })

  afterAll(async () => {
    await cleanupTree(payload, { tag, codes: issued })
    vi.restoreAllMocks()
  })

  describe('step 1: submitting', () => {
    it('any active account submits; the server registers it and routes it', async () => {
      const form = newNodeForm('L4', discipline.id)
      const p = await submit(reviewer, {
        ...form,
        // Ignored: the workflow is the server's.
        status: 'approved',
        category: 'major',
        submitter: lead.id,
        rationale: 'لا',
      })
      expect(p).toMatchObject({ status: 'submitted', category: 'minor', rationale: null })
      expect(relationId(p.submitter ?? null)).toBe(reviewer.id)
      expect(p.submittedAt).toBeTruthy()
      expect(p.title).toBe(`الطلب ${p.id}: إنشاء مدخل — ${form.nameAr}`)
      // Step 2's owners are told: the knowledge engineers.
      expect(mailed().sort()).toEqual([email('engineer'), email('engineer2')].sort())

      // A domain, field or discipline is major (Table 19).
      const major = await submit(editor, newNodeForm('L3', field.id))
      expect(major.category).toBe('major')
    })

    it('submitters read their own; knowledge engineers and leadership read all', async () => {
      const p = await submit(reviewer, newNodeForm('L4', discipline.id))
      const ids = async (user: User) =>
        (
          await payload.find({ collection: 'node-proposals', depth: 0, limit: 200, ...as(user) })
        ).docs.map((d) => d.id)
      expect(await ids(reviewer)).toContain(p.id)
      expect(await ids(editor)).not.toContain(p.id)
      expect(await ids(engineer)).toContain(p.id)
      expect(await ids(lead)).toContain(p.id)
      await expect(
        payload.find({ collection: 'node-proposals', overrideAccess: false }),
      ).rejects.toThrow()
    })

    it('only the submitter edits the form, and only until it is screened', async () => {
      const p = await submit(reviewer, newNodeForm('L4', discipline.id))
      const edited = await update(reviewer, p.id, { scope: 'نطاق أدق', kind: 'other' })
      expect(edited).toMatchObject({ scope: 'نطاق أدق', kind: 'create' })

      // Someone else's edit is dropped, like any field they may not write.
      expect((await update(engineer, p.id, { scope: 'تعديل الفاحص' })).scope).toBe('نطاق أدق')
      await expect(update(editor, p.id, { scope: 'غريب' })).rejects.toThrow()

      await update(engineer, p.id, { status: 'screened' })
      expect((await update(reviewer, p.id, { scope: 'بعد الفحص' })).scope).toBe('نطاق أدق')
    })
  })

  describe('step 2: screening', () => {
    it('refuses an incomplete form, naming what is missing', async () => {
      const p = await submit(reviewer, { ...newNodeForm('L4', discipline.id), sources: [] })
      await expect(update(engineer, p.id, { status: 'screened' })).rejects.toMatchObject({
        data: {
          errors: [
            expect.objectContaining({
              path: 'sources',
              message: expect.stringContaining('10. مصادر علمية'),
            }),
          ],
        },
      })
    })

    it('checks the proposed code and the name against the tree', async () => {
      const taken = await submit(reviewer, {
        ...newNodeForm('L4', discipline.id),
        proposedCode: branch.code,
      })
      await rejectsOn(update(engineer, taken.id, { status: 'screened' }), 'proposedCode')

      const duplicate = await submit(reviewer, {
        ...newNodeForm('L4', discipline.id),
        nameAr: branch.nameAr,
      })
      await rejectsOn(update(engineer, duplicate.id, { status: 'screened' }), 'nameAr')
    })

    it('returning it needs a comment; the submitter completes and resubmits', async () => {
      const p = await submit(reviewer, { ...newNodeForm('L4', discipline.id), sources: [] })
      await rejectsOn(update(engineer, p.id, { status: 'returned' }), 'comments')
      sent.length = 0
      const back = await update(engineer, p.id, {
        status: 'returned',
        comments: comment('أضف مصدرًا تصنيفيًا.'),
      })
      expect(back.status).toBe('returned')
      expect(mailed()).toEqual([email('reviewer')])
      expect(sent[0].html).toContain('أضف مصدرًا تصنيفيًا.')

      // The submitter alone resubmits; nobody else moves it on their behalf.
      await rejectsOn(update(engineer, p.id, { status: 'submitted' }), 'status')
      sent.length = 0
      const again = await update(reviewer, p.id, {
        status: 'submitted',
        sources: [{ citation: 'مصدر' }],
      })
      expect(again.status).toBe('submitted')
      expect(mailed().sort()).toEqual([email('engineer'), email('engineer2')].sort())
      expect((await update(engineer, p.id, { status: 'screened' })).screenedBy).toBe(engineer.id)
    })

    it('the submitter and other staff cannot screen; a knowledge engineer not their own', async () => {
      const p = await submit(editor, newNodeForm('L4', discipline.id))
      await rejectsOn(update(editor, p.id, { status: 'screened' }), 'status')
      const own = await submit(engineer, newNodeForm('L4', discipline.id))
      await rejectsOn(update(engineer, own.id, { status: 'screened' }), 'status')
      expect((await update(otherEngineer, own.id, { status: 'screened' })).status).toBe('screened')
    })
  })

  describe('steps 3–4: consultation and decision', () => {
    it('records a consultation while the decision is pending', async () => {
      const p = await submit(reviewer, newNodeForm('L4', discipline.id))
      await rejectsOn(
        update(engineer, p.id, { consultation: { consultant: 'د. مختص' } }),
        'consultation',
      )
      await update(engineer, p.id, { status: 'screened' })
      await rejectsOn(
        update(reviewer, p.id, { consultation: { consultant: 'أنا' } }),
        'consultation',
      )
      const done = await update(engineer, p.id, {
        consultation: { consultant: 'د. مختص', external: true, opinion: 'يُنشأ.' },
      })
      expect(done.consultation).toMatchObject({ consultant: 'د. مختص', external: true })
      expect(done.consultation?.consultedAt).toBeTruthy()
    })

    it('a minor one: the knowledge engineer decides with reasons; leadership is told', async () => {
      const p = await submit(reviewer, newNodeForm('L4', discipline.id))
      await update(engineer, p.id, { status: 'screened' })
      await rejectsOn(update(engineer, p.id, { status: 'approved' }), 'rationale')
      await rejectsOn(update(reviewer, p.id, { status: 'approved', rationale: 'نعم' }), 'status')
      sent.length = 0
      const decided = await update(engineer, p.id, {
        status: 'rejected',
        rationale: 'يدخل ضمن الفرع القائم.',
        deciderCoi: 'لا يوجد',
      })
      expect(decided).toMatchObject({
        status: 'rejected',
        decidedBy: engineer.id,
        rationale: 'يدخل ضمن الفرع القائم.',
        deciderCoi: 'لا يوجد',
      })
      expect(decided.leadershipNotifiedAt).toBeTruthy()
      // Step 6 to the submitter, with the reasons; Table 19's notice to leadership.
      expect(mailed().sort()).toEqual([email('lead'), email('reviewer')])
      expect(sent.find((m) => m.to === email('reviewer'))?.html).toContain('يدخل ضمن الفرع')

      // Closed: kept as the record.
      await rejectsOn(update(reviewer, p.id, { comments: comment('لماذا؟') }), 'status')
    })

    it('a major one waits for leadership, who is emailed when it passes screening', async () => {
      const p = await submit(editor, newNodeForm('L3', field.id))
      sent.length = 0
      await update(engineer, p.id, { status: 'screened' })
      expect(mailed()).toEqual([email('lead')])
      await rejectsOn(update(engineer, p.id, { status: 'approved', rationale: 'نعم' }), 'status')
      const decided = await update(lead, p.id, { status: 'approved', rationale: 'نعم' })
      expect(decided.status).toBe('approved')
      expect(decided.leadershipNotifiedAt).toBeNull()
    })

    it('the knowledge engineer may raise a minor one to leadership, never lower it', async () => {
      const p = await submit(reviewer, newNodeForm('L4', discipline.id))
      await rejectsOn(update(reviewer, p.id, { escalated: true }), 'escalated')
      await update(engineer, p.id, { status: 'screened' })
      sent.length = 0
      const raised = await update(engineer, p.id, { escalated: true })
      expect(raised).toMatchObject({ escalated: true, category: 'major' })
      expect(mailed()).toEqual([email('lead')])
      await rejectsOn(update(engineer, p.id, { escalated: false }), 'escalated')
      await rejectsOn(update(engineer, p.id, { status: 'approved', rationale: 'نعم' }), 'status')
    })
  })

  describe('step 5: carrying it out', () => {
    it('a new node is created from the form, logged as the proposal’s, the submitter told', async () => {
      const form = newNodeForm('L4', discipline.id)
      const p = await approved(reviewer, engineer, {
        ...form,
        relations: [{ node: otherDiscipline.id, type: 'methodological', note: 'منهج مشترك' }],
      })
      sent.length = 0
      const done = await update(engineer, p.id, { status: 'implemented' })
      expect(done).toMatchObject({ status: 'implemented', implementedBy: engineer.id })

      const node = await payload.findByID({
        collection: 'classification-nodes',
        id: relationId(done.resultNode ?? null)!,
        depth: 0,
        overrideAccess: true,
      })
      expect(node).toMatchObject({
        code: form.proposedCode,
        nameAr: form.nameAr,
        level: 'L4',
        parent: discipline.id,
        status: 'approved',
        scope: form.scope,
        justification: form.justification,
      })
      expect(node.sources?.map((s) => s.citation)).toEqual(['مصدر تصنيفي مرجعي'])

      const { docs: log } = await payload.find({
        collection: 'node-changes',
        where: { proposal: { equals: p.id } },
        sort: 'createdAt',
        depth: 0,
        overrideAccess: true,
      })
      expect(log.map((e) => e.type)).toEqual(['created', 'linkAdded'])
      expect(log[0]).toMatchObject({ approver: engineer.id, nodeCode: form.proposedCode })
      expect(log[0].reason).toContain(`تنفيذ الطلب ${p.id}`)
      expect(mailed()).toEqual([email('reviewer')])

      await rejectsOn(update(engineer, p.id, { status: 'approved' }), 'status')
    })

    it('a tree rule that refuses the change keeps the proposal approved', async () => {
      // Under a discipline still under review, the tree refuses an approved node.
      const pending = await payload.create({
        collection: 'classification-nodes',
        data: {
          code: nextCode(),
          nameAr: nameOf('علم قيد المراجعة'),
          nameEn: `Pending discipline ${tag}`,
          level: 'L3',
          parent: field.id,
          parentRelationType: 'genusSpecies',
          status: 'underReview',
        } as RequiredDataFromCollectionSlug<'classification-nodes'>,
        overrideAccess: true,
      })
      const p = await approved(reviewer, engineer, newNodeForm('L4', pending.id))
      await rejectsOn(update(engineer, p.id, { status: 'implemented' }), 'status')
      expect((await getProposal(p.id)).status).toBe('approved')
    })

    it('other changes are made in the tree citing the proposal, then closed', async () => {
      const p = await approved(editor, lead, {
        kind: 'move',
        target: branch.id,
        parent: otherDiscipline.id,
        parentRelationType: 'wholePart',
        justification: 'ينتمي إلى العلم الآخر منهجيًا.',
      })
      expect(p.category).toBe('major')
      await rejectsOn(update(lead, p.id, { status: 'implemented' }), 'status')

      // Citing it is checked: a knowledge engineer may not carry out a major proposal.
      await rejectsOn(
        payload.update({
          collection: 'classification-nodes',
          id: branch.id,
          data: { definition: 'تعريف', changeProposal: p.id } as Partial<ClassificationNode>,
          ...as(engineer),
        }),
        'changeProposal',
      )
      await payload.update({
        collection: 'classification-nodes',
        id: branch.id,
        data: {
          parent: otherDiscipline.id,
          parentRelationType: 'wholePart',
          changeReason: 'نقل',
          changeProposal: p.id,
        } as Partial<ClassificationNode>,
        ...as(lead),
      })
      const done = await update(lead, p.id, { status: 'implemented' })
      expect(done.status).toBe('implemented')
      expect(relationId(done.resultNode ?? null)).toBe(branch.id)

      // Once closed, no change can cite it any more.
      await rejectsOn(
        payload.update({
          collection: 'classification-nodes',
          id: branch.id,
          data: { definition: 'تعريف لاحق', changeProposal: p.id } as Partial<ClassificationNode>,
          ...as(lead),
        }),
        'changeProposal',
      )
    })

    it('a proposal not yet approved cannot be cited by a change', async () => {
      const p = await submit(reviewer, { kind: 'update', target: branch.id, definition: 'أدق' })
      await rejectsOn(
        payload.update({
          collection: 'classification-nodes',
          id: branch.id,
          data: { definition: 'أدق', changeProposal: p.id } as Partial<ClassificationNode>,
          ...as(engineer),
        }),
        'changeProposal',
      )
    })
  })

  describe('withdrawing and the thread', () => {
    it('only the submitter withdraws, until it is decided', async () => {
      const p = await submit(reviewer, newNodeForm('L4', discipline.id))
      await rejectsOn(update(engineer, p.id, { status: 'withdrawn' }), 'status')
      expect((await update(reviewer, p.id, { status: 'withdrawn' })).status).toBe('withdrawn')

      const decided = await approved(reviewer, engineer, newNodeForm('L4', discipline.id))
      await rejectsOn(update(reviewer, decided.id, { status: 'withdrawn' }), 'status')
    })

    it('comments are append-only and signed by the server', async () => {
      const p = await submit(reviewer, {
        ...newNodeForm('L4', discipline.id),
        comments: comment('ملاحظة أولى'),
      })
      const first = p.comments![0]
      expect(first).toMatchObject({ body: 'ملاحظة أولى', author: reviewer.id })
      const next = await update(engineer, p.id, {
        comments: [
          { ...first, body: 'محرَّفة' },
          { body: 'سؤال', author: lead.id },
        ],
      })
      expect(next.comments?.map((c) => [c.body, relationId(c.author ?? null)])).toEqual([
        ['ملاحظة أولى', reviewer.id],
        ['سؤال', engineer.id],
      ])
    })
  })
})

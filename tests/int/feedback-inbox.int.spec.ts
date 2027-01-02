import {
  createLocalReq,
  getPayload,
  type Payload,
  type RequiredDataFromCollectionSlug,
} from 'payload'
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest'

import { relationId } from '@/access/roles'
import { openFeedback } from '@/dashboard/data'
import { ipKey } from '@/feedback/rateLimit'
import { submitFeedback } from '@/feedback/submit'
import { ar } from '@/i18n/ar'
import config from '@/payload.config'
import type { Article, ClassificationNode, Feedback, User } from '@/payload-types'

import { publishable, type Publishable } from '../helpers/checklist'
import { cleanupTree, codeMaker } from '../helpers/tree'

/*
 * The feedback inbox (P4-02; Doc 2 §9.1, §14.2): staff take a message up, assign it, write
 * internal notes and close it with an outcome and the reply the sender is told. Complaints are
 * the Super Admin's to hand out, never to an author of the article, and closing one records its
 * outcome in the decision log.
 */

const PASSWORD = 'int-Local-Only-Pass-1!'
const tag = `inbox-${Date.now()}`
const { next: nextCode, issued } = codeMaker()

let payload: Payload
let ready: Publishable
let domain: ClassificationNode
let elsewhere: ClassificationNode
let superAdmin: User
let editor: User
let colleague: User
let author: User
let outsider: User
let reviewer: User
let article: Article
let authored: Article

const verified = (user: User) => ({ ...user, _strategy: 'totp' }) as User
const as = (user: User) => ({ user: verified(user), overrideAccess: false as const })

const rejectsOn = (promise: Promise<unknown>, path: string) =>
  expect(promise).rejects.toMatchObject({ data: { errors: [expect.objectContaining({ path })] } })

let address = 0
/** A message as the endpoint records it; returns the stored document. */
async function received(on: Article, kind: 'suggestion' | 'correction' | 'complaint') {
  const result = await submitFeedback(
    {
      kind,
      article: on.code,
      version: '1.0',
      name: 'قارئ',
      email: 'reader@example.com',
      suggestion: `رسالة ${kind}`,
      quote: '',
      token: 'token',
    },
    { payload, ip: `203.0.113.${++address}`, verify: async () => true },
  )
  expect(result).toEqual({ ok: true })
  const { docs } = await payload.find({
    collection: 'feedback',
    where: { articleCode: { equals: on.code } },
    sort: '-id',
    limit: 1,
    depth: 0,
    overrideAccess: true,
  })
  return docs[0]
}

const save = (user: User, id: number, data: Partial<Feedback>) =>
  payload.update({ collection: 'feedback', id, data, depth: 0, ...as(user) })

const raw = (id: number) =>
  payload.findByID({ collection: 'feedback', id, depth: 0, overrideAccess: true })

const canRead = async (user: User, id: number) =>
  (
    await payload.find({
      collection: 'feedback',
      where: { id: { equals: id } },
      depth: 0,
      disableErrors: true,
      ...as(user),
    })
  ).docs.length === 1

describe('Feedback inbox', () => {
  const env = { ...process.env }

  beforeAll(async () => {
    process.env.TURNSTILE_SITE_KEY = '1x00000000000000000000AA'
    process.env.TURNSTILE_SECRET_KEY = '1x0000000000000000000000000000000AA'
    payload = await getPayload({ config: await config })
    ready = await publishable(payload)
    const node = (name: string) =>
      payload.create({
        collection: 'classification-nodes',
        data: {
          code: nextCode(),
          nameAr: `${name} ${tag}`,
          nameEn: `Node ${tag}`,
          level: 'L1',
          status: 'approved',
        } as RequiredDataFromCollectionSlug<'classification-nodes'>,
        overrideAccess: true,
      })
    domain = await node('مجال')
    elsewhere = await node('مجال آخر')
    const user = (name: string, data: Partial<User>) =>
      payload.create({
        collection: 'users',
        data: {
          email: `${tag}-${name}@example.test`,
          password: PASSWORD,
          name: `${name} ${tag}`,
          ...data,
        } as User,
        overrideAccess: true,
      })
    superAdmin = await user('admin', { role: 'superAdmin' })
    editor = await user('editor', { role: 'editor', scopeNodes: [domain.id] })
    colleague = await user('colleague', { role: 'editor', scopeNodes: [domain.id] })
    author = await user('author', { role: 'editor', scopeNodes: [domain.id] })
    outsider = await user('outsider', { role: 'editor', scopeNodes: [elsewhere.id] })
    reviewer = await user('reviewer', { role: 'reviewer', supervisor: editor.id })
    const linked = (who: User) =>
      payload.create({
        collection: 'authors',
        data: { nameAr: `مؤلف ${who.name}`, user: who.id },
        overrideAccess: true,
      })
    const authorProfile = await linked(author)
    const adminProfile = await linked(superAdmin)
    const create = (title: string, data: Partial<Article> = {}) =>
      payload.create({
        collection: 'articles',
        data: {
          titleAr: `${title} ${tag}`,
          primaryNode: domain.id,
          ...ready,
          ...data,
          _status: 'published',
        } as Article,
        ...as(editor),
      })
    article = await create('مقالة')
    authored = await create('مقالة مؤلَّفة', {
      authors: [...ready.authors, authorProfile.id, adminProfile.id],
    })
  })

  afterAll(async () => {
    process.env = env
    const codes = [article?.code, authored?.code].filter((c): c is string => !!c)
    await payload.delete({
      collection: 'feedback',
      where: { articleCode: { in: codes } },
      overrideAccess: true,
    })
    await payload.delete({
      collection: 'editorial-decisions',
      where: { article: { in: [article?.id, authored?.id].filter(Boolean) } },
      overrideAccess: true,
    })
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
    await cleanupTree(payload, { tag, codes: issued })
    await payload.delete({
      collection: 'users',
      where: { email: { like: tag } },
      overrideAccess: true,
    })
  })

  it('arrives new, with no notes', async () => {
    const m = await received(article, 'suggestion')
    expect(m.status).toBe('new')
    expect(m.notes ?? []).toEqual([])
  })

  it('assigns within the scope; taking it up puts it in progress', async () => {
    const m = await received(article, 'correction')
    await rejectsOn(save(editor, m.id, { assignee: outsider.id }), 'assignee')
    await rejectsOn(save(editor, m.id, { assignee: reviewer.id }), 'assignee')
    const taken = await save(editor, m.id, { assignee: colleague.id })
    expect(relationId(taken.assignee ?? null)).toBe(colleague.id)
    expect(taken.status).toBe('inProgress')
    // It waits on whoever has it, no longer on the rest of the scope's editors.
    const waitsOn = async (user: User) => {
      const req = await createLocalReq({ user: verified(user) }, payload)
      return (await openFeedback(req, { waiting: true }))!.items.map((i) => i.id)
    }
    expect(await waitsOn(colleague)).toContain(m.id)
    expect(await waitsOn(editor)).not.toContain(m.id)
    // The Super Admin may take anything.
    expect(
      relationId((await save(superAdmin, m.id, { assignee: superAdmin.id })).assignee ?? null),
    ).toBe(superAdmin.id)
  })

  it('keeps notes append-only, each signed and dated by the server', async () => {
    const m = await received(article, 'suggestion')
    const first = await save(editor, m.id, {
      notes: [{ text: '  راجعت المصدر.  ', by: superAdmin.id, at: '2000-01-01T00:00:00.000Z' }],
    })
    expect(first.status).toBe('inProgress')
    const [note] = first.notes!
    expect(note.text).toBe('راجعت المصدر.')
    expect(relationId(note.by ?? null)).toBe(editor.id)
    expect(Date.now() - Date.parse(note.at!)).toBeLessThan(60_000)

    // An earlier note can't be changed or dropped; a new one joins after it.
    const second = await save(colleague, m.id, {
      notes: [{ id: note.id, text: 'غيّرتها' }, { text: 'أوافق.' }],
    })
    expect(second.notes!.map((n) => n.text)).toEqual(['راجعت المصدر.', 'أوافق.'])
    expect(relationId(second.notes![1].by ?? null)).toBe(colleague.id)
    const third = await save(colleague, m.id, { notes: [] })
    expect(third.notes!.map((n) => n.text)).toEqual(['راجعت المصدر.', 'أوافق.'])
  })

  it('never changes what the sender sent, nor the address hash', async () => {
    const m = await received(article, 'suggestion')
    const key = (await raw(m.id)).ipKey
    await save(superAdmin, m.id, {
      message: 'مزوّرة',
      email: 'x@example.com',
      kind: 'complaint',
      receivedAt: '2000-01-01T00:00:00.000Z',
    } as Partial<Feedback>)
    const after = await raw(m.id)
    expect(after).toMatchObject({
      message: m.message,
      email: m.email,
      kind: 'suggestion',
      receivedAt: m.receivedAt,
    })
    expect(after.ipKey).toBe(key)
    expect(key).toMatch(/^[0-9a-f]{32}$/)
    expect(key).not.toBe(ipKey('203.0.113.1', 'x'))
  })

  it('closes with an outcome and a reply; closed is final, notes and the date told aside', async () => {
    const m = await received(article, 'correction')
    await rejectsOn(save(editor, m.id, { status: 'closed' }), 'outcome')
    await rejectsOn(save(editor, m.id, { status: 'closed', outcome: 'accepted' }), 'reply')
    const closed = await save(editor, m.id, {
      status: 'closed',
      outcome: 'accepted',
      reply: '  صُحّح التاريخ في الإصدار ١٫١. شكرًا لك.  ',
    })
    expect(closed).toMatchObject({
      status: 'closed',
      reply: 'صُحّح التاريخ في الإصدار ١٫١. شكرًا لك.',
    })
    expect(relationId(closed.closedBy ?? null)).toBe(editor.id)
    expect(closed.closedAt).toBeTruthy()
    expect(closed.decision ?? null).toBeNull()

    const after = await save(superAdmin, m.id, {
      status: 'inProgress',
      outcome: 'declined',
      reply: 'غير ذلك',
      assignee: colleague.id,
      notes: [{ text: 'أُبلغ بالبريد.' }],
    })
    expect(after).toMatchObject({ status: 'closed', outcome: 'accepted', reply: closed.reply })
    expect(after.assignee ?? null).toBeNull()
    expect(after.notes!.map((n) => n.text)).toEqual(['أُبلغ بالبريد.'])

    await rejectsOn(
      save(editor, m.id, { toldAt: new Date(Date.now() + 3 * 86_400_000).toISOString() }),
      'toldAt',
    )
    await rejectsOn(save(editor, m.id, { toldAt: '2000-01-01T00:00:00.000Z' }), 'toldAt')
    const told = await save(editor, m.id, { toldAt: new Date().toISOString() })
    expect(told.toldAt).toBeTruthy()
  })

  describe('complaints', () => {
    it('are the Super Admin’s to hand out, never to an author of the article', async () => {
      const m = await received(authored, 'complaint')
      expect(await canRead(editor, m.id)).toBe(false)
      await expect(save(editor, m.id, { assignee: editor.id })).rejects.toThrow()
      await rejectsOn(save(superAdmin, m.id, { assignee: author.id }), 'assignee')

      // An editor from elsewhere, uninvolved, may judge it: it is theirs to read and work.
      await save(superAdmin, m.id, { assignee: outsider.id })
      expect(await canRead(outsider, m.id)).toBe(true)
      expect(await canRead(editor, m.id)).toBe(false)
      await rejectsOn(save(outsider, m.id, { assignee: colleague.id }), 'assignee')
    })

    it('close into the decision log, judged by someone who is not an author', async () => {
      const m = await received(authored, 'complaint')
      const settle = {
        status: 'closed',
        outcome: 'partly',
        reply: 'أُضيف المصدر الناقص، وبقي الاستنتاج لأنه موثّق.',
      } as const
      await rejectsOn(save(superAdmin, m.id, settle), 'complainant')
      await rejectsOn(save(superAdmin, m.id, { ...settle, complainant: 'reader' }), 'rationale')
      await rejectsOn(
        save(superAdmin, m.id, {
          ...settle,
          complainant: 'reader',
          rationale: 'السبب.',
          independent: false,
        }),
        'independenceNote',
      )
      // The Super Admin is an author of this article: not theirs to judge.
      await rejectsOn(
        save(superAdmin, m.id, { ...settle, complainant: 'reader', rationale: 'السبب.' }),
        'status',
      )

      await save(superAdmin, m.id, { assignee: outsider.id })
      const told = new Date().toISOString()
      const closed = await save(outsider, m.id, {
        ...settle,
        complainant: 'author',
        rationale: 'المصدر الناقص ثابت، والاستنتاج موثّق في المرجعين ٣ و٥.',
        toldAt: told,
      })
      expect(closed.status).toBe('closed')
      const entry = await payload.findByID({
        collection: 'editorial-decisions',
        id: relationId(closed.decision as number)!,
        depth: 0,
        overrideAccess: true,
      })
      expect(entry).toMatchObject({
        kind: 'complaint',
        decision: settle.reply,
        rationale: 'المصدر الناقص ثابت، والاستنتاج موثّق في المرجعين ٣ و٥.',
        complaint: {
          complainant: 'author',
          outcome: 'partlyUpheld',
          independent: true,
          receivedAt: m.receivedAt,
          notifiedAt: told,
        },
      })
      expect(relationId(entry.article ?? null)).toBe(authored.id)
      expect(relationId(entry.decidedBy ?? null)).toBe(outsider.id)
    })
  })

  describe('telling the sender by email', () => {
    type Sent = { to: string; subject: string; text: string; html: string }
    const sent: Sent[] = []
    let spy: ReturnType<typeof vi.spyOn>
    const toReader = () => sent.filter((m) => m.to === 'reader@example.com')

    beforeAll(() => {
      process.env.RESEND_API_KEY = 're_test_not_a_key'
      spy = vi.spyOn(payload, 'sendEmail').mockImplementation(async (m) => {
        sent.push(m as Sent)
      })
    })
    afterAll(() => {
      spy.mockRestore()
      delete process.env.RESEND_API_KEY
    })

    it('closing emails the outcome and the reply, and dates it; nothing the sender wrote', async () => {
      const m = await received(article, 'correction')
      sent.length = 0
      const reply = 'صُحّح التاريخ في الفقرة الثانية. شكرًا لك.'
      const closed = await save(editor, m.id, { status: 'closed', outcome: 'accepted', reply })
      expect(closed.toldAt).toBeTruthy()
      expect(Date.parse(closed.toldAt!)).toBeGreaterThanOrEqual(Date.parse(closed.closedAt!) - 1000)
      const [mail, ...rest] = toReader()
      expect(rest).toEqual([])
      expect(mail.subject).toBe(ar.feedback.mail.outcomeSubject(article.titleAr!))
      expect(mail.text).toContain(reply)
      expect(mail.text).toContain(ar.feedback.outcomes.accepted)
      expect(mail.text).toContain(`/a/${article.code}`)
      expect(mail.text).not.toContain(m.message)
      expect(mail.text).not.toContain('قارئ')
      // Saving it again sends nothing more.
      await save(editor, m.id, { notes: [{ text: 'تمت المتابعة.' }] })
      expect(toReader()).toHaveLength(1)
    })

    it('sends nothing when staff recorded telling the sender already', async () => {
      const m = await received(article, 'suggestion')
      sent.length = 0
      const told = new Date().toISOString()
      const closed = await save(editor, m.id, {
        status: 'closed',
        outcome: 'declined',
        reply: 'أبلغناه بالهاتف.',
        toldAt: told,
      })
      expect(closed.toldAt).toBe(told)
      expect(toReader()).toEqual([])
    })

    it('still closes when the email fails, the date left for staff', async () => {
      const m = await received(article, 'suggestion')
      spy.mockRejectedValueOnce(new Error('resend down'))
      const closed = await save(editor, m.id, {
        status: 'closed',
        outcome: 'partly',
        reply: 'أُخذ ببعض الاقتراح.',
      })
      expect(closed.status).toBe('closed')
      expect(closed.toldAt ?? null).toBeNull()
    })

    it('a complaint closed by email records when the complainant was told', async () => {
      const m = await received(authored, 'complaint')
      await save(superAdmin, m.id, { assignee: outsider.id })
      sent.length = 0
      const closed = await save(outsider, m.id, {
        status: 'closed',
        outcome: 'declined',
        reply: 'المقالة موثّقة كما هي.',
        complainant: 'reader',
        rationale: 'المصادر المذكورة تؤيد ما في المقالة.',
      })
      expect(closed.toldAt).toBeTruthy()
      expect(toReader()).toHaveLength(1)
      const entry = await payload.findByID({
        collection: 'editorial-decisions',
        id: relationId(closed.decision as number)!,
        depth: 0,
        overrideAccess: true,
      })
      expect(entry.complaint?.notifiedAt).toBe(closed.toldAt)
    })
  })

  it('lists what is open, oldest first, as each viewer may read it', async () => {
    const req = async (user: User) => createLocalReq({ user: verified(user) }, payload)
    const forEditor = (await openFeedback(await req(editor)))!
    const dates = forEditor.items.map((i) => i.receivedAt)
    expect([...dates].sort()).toEqual(dates)
    expect(forEditor.items.every((i) => i.kind !== 'complaint' && i.status !== 'closed')).toBe(true)
    const forAdmin = (await openFeedback(await req(superAdmin)))!
    expect(forAdmin.total).toBeGreaterThanOrEqual(forEditor.total)
    expect(await openFeedback(await req(reviewer))).toBeNull()
  })
})

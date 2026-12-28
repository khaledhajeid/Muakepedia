import { getPayload, type Payload, type RequiredDataFromCollectionSlug } from 'payload'
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest'

import { relationId } from '@/access/roles'
import type { Mail } from '@/email/send'
import { ipKey, overLimit } from '@/feedback/rateLimit'
import { submitFeedback } from '@/feedback/submit'
import { ar } from '@/i18n/ar'
import config from '@/payload.config'
import type { Article, ClassificationNode, Feedback, User } from '@/payload-types'

import { publishable, type Publishable } from '../helpers/checklist'
import { cleanupTree, codeMaker } from '../helpers/tree'

/*
 * The feedback endpoint (P4-01; Doc 2 §9.1, §14.2): a message is checked, rate-limited and
 * verified, then recorded against the public article, dated by the server and routed to the
 * active editors whose scope holds the article; complaints to the Super Admin alone. Nobody
 * writes, changes or removes one through the API; editors read their scope's suggestions and
 * error reports, the Super Admin everything.
 */

const PASSWORD = 'int-Local-Only-Pass-1!'
const tag = `feedback-${Date.now()}`
const { next: nextCode, issued } = codeMaker()

let payload: Payload
let ready: Publishable
let domain: ClassificationNode
let field: ClassificationNode
let elsewhere: ClassificationNode
let superAdmin: User
let top: User
let fieldEditor: User
let outsider: User
let retired: User
let reviewer: User
let live: Article
let draft: Article
let archived: Article

const verified = (user: User) => ({ ...user, _strategy: 'totp' }) as User
const as = (user: User) => ({ user: verified(user), overrideAccess: false as const })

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
    ...as(top),
  })

// Each test sends from its own address, so the rate limit counts only that test's messages.
let address = 0
const nextIp = () => `198.51.100.${++address}`

const message = (code: string, data: Record<string, unknown> = {}) => ({
  kind: 'suggestion',
  article: code,
  version: '1.0',
  name: '  سارة  ',
  email: 'reader@example.com',
  suggestion: '  في الفقرة الثانية خطأ في التاريخ.  ',
  quote: 'سنة ١٩٠٠',
  token: 'token',
  ...data,
})

const pass = vi.fn(async () => true)
const sent: Mail[] = []
const mail = vi.fn(async (m: Mail) => {
  sent.push(m)
})
const send = (input: unknown, ip = nextIp(), verify = pass) =>
  submitFeedback(input, { payload, ip, verify, mail })

const stored = async (code: string): Promise<Feedback[]> =>
  (
    await payload.find({
      collection: 'feedback',
      where: { articleCode: { equals: code } },
      sort: '-receivedAt',
      pagination: false,
      depth: 0,
      overrideAccess: true,
    })
  ).docs

const visibleTo = async (user: User | null) =>
  (
    await payload.find({
      collection: 'feedback',
      where: { article: { equals: live.id } },
      pagination: false,
      depth: 0,
      // An empty list rather than Forbidden for those refused outright.
      disableErrors: true,
      ...(user ? as(user) : { overrideAccess: false }),
    })
  ).docs.map((f) => f.kind)

describe('Feedback endpoint', () => {
  const env = { ...process.env }

  beforeAll(async () => {
    process.env.TURNSTILE_SITE_KEY = '1x00000000000000000000AA'
    process.env.TURNSTILE_SECRET_KEY = '1x0000000000000000000000000000000AA'
    payload = await getPayload({ config: await config })
    ready = await publishable(payload)
    domain = await node({ nameAr: `مجال ${tag}`, level: 'L1' })
    field = await node({
      nameAr: `حقل ${tag}`,
      level: 'L2',
      parent: domain.id,
      parentRelationType: 'genusSpecies',
    } as Partial<ClassificationNode>)
    elsewhere = await node({ nameAr: `مجال آخر ${tag}`, level: 'L1' })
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
    top = await user('top', { role: 'editor', scopeNodes: [domain.id] })
    fieldEditor = await user('field', { role: 'editor', scopeNodes: [field.id] })
    outsider = await user('outsider', { role: 'editor', scopeNodes: [elsewhere.id] })
    retired = await user('retired', { role: 'editor', scopeNodes: [domain.id], active: false })
    reviewer = await user('reviewer', { role: 'reviewer', supervisor: top.id })
    live = await article({})
    draft = await article({}, 'draft')
    archived = await article({})
    await payload.update({
      collection: 'articles',
      id: archived.id,
      data: { archived: true },
      overrideAccess: true,
    })
  })

  afterAll(async () => {
    process.env = env
    await payload.delete({
      collection: 'feedback',
      where: { articleCode: { in: [live.code, draft.code, archived.code].filter(Boolean) } },
      overrideAccess: true,
    })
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

  it('records the message, trimmed and dated by the server, routed to the scope’s editors', async () => {
    const before = Date.now()
    expect(await send(message(live.code!, { receivedAt: '2000-01-01', ipKey: 'x' }))).toEqual({
      ok: true,
    })
    const [f] = await stored(live.code!)
    expect(f).toMatchObject({
      kind: 'suggestion',
      articleCode: live.code,
      version: '1.0',
      name: 'سارة',
      email: 'reader@example.com',
      message: 'في الفقرة الثانية خطأ في التاريخ.',
      quote: 'سنة ١٩٠٠',
    })
    expect(relationId(f.article ?? null)).toBe(live.id)
    expect(Date.parse(f.receivedAt)).toBeGreaterThanOrEqual(before - 1000)
    // The editors over the article's node, above it included; not the deactivated one, nor
    // one elsewhere, nor the Super Admin (who sees everything anyway).
    const routed = (f.routedEditors ?? []).map((u) => relationId(u))
    expect(routed.sort()).toEqual([top.id, fieldEditor.id].sort())
    expect(routed).not.toContain(retired.id)
    expect(routed).not.toContain(outsider.id)
  })

  it('tells the routed editors by email: kind, article and a link, nothing the reader wrote', async () => {
    sent.length = 0
    expect(await send(message(live.code!))).toEqual({ ok: true })
    const [f] = await stored(live.code!)
    expect(sent.map((m) => m.to).sort()).toEqual([top.email, fieldEditor.email].sort())
    for (const m of sent) {
      expect(m.subject).toBe(
        ar.feedback.mail.arrivalSubject(ar.feedback.kinds.suggestion, live.titleAr!),
      )
      expect(m.text).toContain(`/admin/collections/feedback/${f.id}`)
      expect(m.text).not.toContain('في الفقرة الثانية')
      expect(m.text).not.toContain('reader@example.com')
      expect(m.text).not.toContain('سارة')
    }
  })

  it('routes a complaint to nobody but the Super Admin, who is told of it', async () => {
    sent.length = 0
    expect(await send(message(live.code!, { kind: 'complaint' }))).toEqual({ ok: true })
    const [f] = await stored(live.code!)
    expect(f.kind).toBe('complaint')
    expect(f.routedEditors ?? []).toEqual([])
    expect(sent.map((m) => m.to)).toContain(superAdmin.email)
    expect(sent.map((m) => m.to)).not.toContain(top.email)
    expect(sent.find((m) => m.to === superAdmin.email)!.text).toContain(
      ar.feedback.mail.complaintNote,
    )
  })

  it('keeps the message when the notice fails, and sends none without email configured', async () => {
    const failing = vi.fn(async () => {
      throw new Error('resend down')
    })
    expect(
      await submitFeedback(message(live.code!), {
        payload,
        ip: nextIp(),
        verify: pass,
        mail: failing,
      }),
    ).toEqual({ ok: true })
    expect(failing).toHaveBeenCalled()
    sent.length = 0
    expect(
      await submitFeedback(message(live.code!), {
        payload,
        ip: nextIp(),
        verify: pass,
        mail: null,
      }),
    ).toEqual({ ok: true })
    expect(sent).toEqual([])
  })

  it('refuses a message that fails the check', async () => {
    for (const bad of [
      message(live.code!, { kind: 'praise' }),
      message(live.code!, { email: 'not-an-email' }),
      message(live.code!, { suggestion: '   ' }),
      message(live.code!, { suggestion: 'x'.repeat(5001) }),
      message(live.code!, { quote: 'x'.repeat(1001) }),
      message(live.code!, { version: '1.0; drop' }),
      message('MAA-1', {}),
      message(live.code!, { token: '' }),
      null,
      'text',
    ]) {
      expect(await send(bad)).toEqual({ ok: false, reason: 'invalid' })
    }
  })

  it('refuses when Turnstile does not say yes, and spends no token on a bad message', async () => {
    const fail = vi.fn(async () => false)
    expect(await send(message(live.code!), nextIp(), fail)).toEqual({
      ok: false,
      reason: 'verify',
    })
    fail.mockClear()
    await send(message(live.code!, { email: 'x' }), nextIp(), fail)
    expect(fail).not.toHaveBeenCalled()
  })

  it('takes messages only on articles readers can see', async () => {
    for (const code of [draft.code!, archived.code!, 'MAA-999999999']) {
      expect(await send(message(code))).toEqual({ ok: false, reason: 'unavailable' })
    }
  })

  it('is closed without Turnstile keys', async () => {
    const key = process.env.TURNSTILE_SECRET_KEY
    delete process.env.TURNSTILE_SECRET_KEY
    try {
      expect(await send(message(live.code!))).toEqual({ ok: false, reason: 'unavailable' })
    } finally {
      process.env.TURNSTILE_SECRET_KEY = key
    }
  })

  it('takes three messages in ten minutes from one address, then refuses', async () => {
    const ip = nextIp()
    for (let i = 0; i < 3; i++) expect(await send(message(live.code!), ip)).toEqual({ ok: true })
    const verify = vi.fn(async () => true)
    expect(await send(message(live.code!), ip, verify)).toEqual({ ok: false, reason: 'limited' })
    // Refused before the token is checked.
    expect(verify).not.toHaveBeenCalled()
    // Another address is not held back.
    expect(await send(message(live.code!))).toEqual({ ok: true })
    // Ten minutes on, the short window is clear.
    const later = new Date(Date.now() + 11 * 60_000)
    expect(await overLimit(payload, ipKey(ip, process.env.PAYLOAD_SECRET!), later)).toBe(false)
  })

  it('stores a keyed hash of the address, never the address', async () => {
    const ip = nextIp()
    await send(message(live.code!), ip)
    const [f] = await stored(live.code!)
    expect(f.ipKey).toBe(ipKey(ip, process.env.PAYLOAD_SECRET!))
    expect(JSON.stringify(f)).not.toContain(ip)
  })

  describe('access', () => {
    it('Super Admin reads all; editors their scope’s, without complaints; others nothing', async () => {
      expect(new Set(await visibleTo(superAdmin))).toEqual(new Set(['suggestion', 'complaint']))
      for (const editor of [top, fieldEditor]) {
        const kinds = await visibleTo(editor)
        expect(kinds.length).toBeGreaterThan(0)
        expect(kinds).not.toContain('complaint')
      }
      expect(await visibleTo(outsider)).toEqual([])
      expect(await visibleTo(reviewer)).toEqual([])
      expect(await visibleTo(retired)).toEqual([])
      expect(await visibleTo(null)).toEqual([])
    })

    it('nobody reads the address hash, the Super Admin included', async () => {
      const { docs } = await payload.find({
        collection: 'feedback',
        where: { article: { equals: live.id } },
        limit: 1,
        ...as(superAdmin),
      })
      expect(docs[0]).toBeTruthy()
      expect(docs[0].ipKey).toBeUndefined()
    })

    it('nobody creates or deletes a message through the API, or changes what was sent', async () => {
      const [f] = await stored(live.code!)
      const data = {
        kind: 'suggestion',
        article: live.id,
        articleCode: live.code!,
        message: 'رسالة',
        name: 'س',
        email: 'r@example.com',
        receivedAt: new Date().toISOString(),
        status: 'new',
      } as const
      for (const user of [superAdmin, top]) {
        await expect(
          payload.create({ collection: 'feedback', data, ...as(user) }),
        ).rejects.toThrow()
        // Staff work a message (P4-02) but never change what the sender sent.
        const updated = await payload.update({
          collection: 'feedback',
          id: f.id,
          data: { message: 'غير' },
          ...as(user),
        })
        expect(updated.message).toBe(f.message)
        await expect(
          payload.delete({ collection: 'feedback', id: f.id, ...as(user) }),
        ).rejects.toThrow()
      }
      await expect(
        payload.create({ collection: 'feedback', data, overrideAccess: false }),
      ).rejects.toThrow()
    })
  })
})

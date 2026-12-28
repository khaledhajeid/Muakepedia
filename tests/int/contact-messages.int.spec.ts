import { getPayload, type Payload, type RequiredDataFromCollectionSlug } from 'payload'
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest'

import { relationId } from '@/access/roles'
import { autoReply, type Mail } from '@/contact/mail'
import { submitContact } from '@/contact/submit'
import { ar } from '@/i18n/ar'
import config from '@/payload.config'
import type { ContactMessage, TeamMember, User } from '@/payload-types'

/*
 * The contact endpoint and its inbox (P4-03): a message is checked, rate-limited and verified,
 * kept in the inbox dated by the server, sent on to a member who agreed to messages (the reply
 * going to the reader) and answered with a fixed auto-reply. Only the Super Admin reads and works
 * the inbox; nobody creates, deletes or changes what was sent through the API.
 */

const PASSWORD = 'int-Local-Only-Pass-1!'
const tag = `contact-msg-${Date.now()}`
const mailText = ar.contactMessages.mail

let payload: Payload
let superAdmin: User
let editor: User
let member: TeamMember
let declined: TeamMember

const verified = (user: User) => ({ ...user, _strategy: 'totp' }) as User
const as = (user: User) => ({ user: verified(user), overrideAccess: false as const })

let address = 0
const nextIp = () => `203.0.113.${++address}`
let seq = 0

// Each message from its own address, so the auto-reply's daily limit holds back none of them.
const message = (data: Record<string, unknown> = {}) => {
  const n = ++seq
  return {
    to: 'office',
    name: '  ليلى  ',
    email: `reader-${n}-${tag}@example.com`,
    subject: `سؤال ${tag} ${n}`,
    message: '  متى تُنشر مقالة الفيزياء؟  ',
    token: 'token',
    ...data,
  }
}

const pass = vi.fn(async () => true)
const sent: Mail[] = []
const mail = vi.fn(async (m: Mail) => {
  sent.push(m)
})

const send = (
  input: unknown,
  opts: { ip?: string; verify?: typeof pass; mail?: typeof mail | null; now?: Date } = {},
) =>
  submitContact(input, {
    payload,
    ip: opts.ip ?? nextIp(),
    verify: opts.verify ?? pass,
    mail: opts.mail === undefined ? mail : opts.mail,
    now: opts.now,
  })

const bySubject = async (subject: string): Promise<ContactMessage | undefined> =>
  (
    await payload.find({
      collection: 'contact-messages',
      where: { subject: { equals: subject } },
      limit: 1,
      depth: 0,
      overrideAccess: true,
    })
  ).docs[0]

describe('Contact endpoint and inbox', () => {
  const env = { ...process.env }

  beforeAll(async () => {
    process.env.TURNSTILE_SITE_KEY = '1x00000000000000000000AA'
    process.env.TURNSTILE_SECRET_KEY = '1x0000000000000000000000000000000AA'
    payload = await getPayload({ config: await config })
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
    editor = await user('editor', { role: 'editor' })
    const teamMember = (name: string, data: Partial<TeamMember>) =>
      payload.create({
        collection: 'team-members',
        data: {
          name: `${name} ${tag}`,
          email: `${name}-${tag}@example.test`,
          group: 'editorial',
          listed: true,
          contactable: true,
          ...data,
        } as RequiredDataFromCollectionSlug<'team-members'>,
        overrideAccess: true,
      })
    member = await teamMember('سارة', {})
    declined = await teamMember('خالد', { contactable: false })
  })

  afterAll(async () => {
    process.env = env
    await payload.delete({
      collection: 'contact-messages',
      where: { subject: { like: tag } },
      overrideAccess: true,
    })
    await payload.delete({
      collection: 'team-members',
      where: { name: { like: tag } },
      overrideAccess: true,
    })
    await payload.delete({
      collection: 'users',
      where: { email: { like: tag } },
      overrideAccess: true,
    })
  })

  it('keeps a message to the office, trimmed and dated, and answers with the auto-reply', async () => {
    sent.length = 0
    const input = message()
    const now = new Date('2026-12-20T10:00:00Z')
    expect(await send(input, { now })).toEqual({ ok: true })
    const doc = (await bySubject(input.subject))!
    expect(doc).toMatchObject({
      recipient: 'office',
      member: null,
      name: 'ليلى',
      email: input.email,
      message: 'متى تُنشر مقالة الفيزياء؟',
      status: 'new',
      receivedAt: now.toISOString(),
      deliveredAt: null,
    })
    expect(doc.repliedAt).toBeTruthy()
    // To the reader only the auto-reply: fixed words and the number, nothing they wrote.
    const toReader = sent.filter((m) => m.to === input.email)
    expect(toReader).toEqual([autoReply(input.email, doc.id)])
    expect(toReader[0].text).not.toContain('ليلى')
    expect(toReader[0].text).not.toContain(input.subject)
    // The Super Admins hear of it: the number and a link, nothing the reader wrote either.
    const notice = sent.find((m) => m.to === superAdmin.email)!
    expect(notice.subject).toBe(mailText.officeSubject(doc.id))
    expect(notice.text).toContain(`/admin/collections/contact-messages/${doc.id}`)
    expect(notice.text).not.toContain('ليلى')
    expect(notice.text).not.toContain(input.email)
    expect(notice.text).not.toContain(input.subject)
  })

  it('sends a member’s message on to them, the reply going to the reader', async () => {
    sent.length = 0
    const input = message({ to: String(member.id) })
    expect(await send(input)).toEqual({ ok: true })
    const doc = (await bySubject(input.subject))!
    expect(doc).toMatchObject({ recipient: 'member', memberName: member.name })
    expect(relationId(doc.member ?? null)).toBe(member.id)
    expect(doc.deliveredAt).toBeTruthy()
    expect(doc.repliedAt).toBeTruthy()
    expect(sent.map((m) => [m.to, m.replyTo])).toEqual([
      [member.email, input.email],
      [input.email, undefined],
    ])
    expect(sent[0].subject).toBe(mailText.memberSubject(input.subject))
    expect(sent[0].text).toContain('متى تُنشر مقالة الفيزياء؟')
    // A member's message is theirs: the office is not told of it.
    expect(sent.some((m) => m.to === superAdmin.email)).toBe(false)
  })

  it('answers one address once a day, however it is typed; the message still goes', async () => {
    sent.length = 0
    const first = message({ to: String(member.id) })
    const again = message({ to: String(member.id), email: first.email.toUpperCase() })
    expect(await send(first)).toEqual({ ok: true })
    expect(await send(again)).toEqual({ ok: true })
    const doc = (await bySubject(again.subject))!
    expect(doc.email).toBe(first.email)
    expect(doc.deliveredAt).toBeTruthy()
    expect(doc.repliedAt).toBeNull()
    expect(sent.filter((m) => m.to === first.email)).toHaveLength(1)
    expect(sent.filter((m) => m.to === member.email)).toHaveLength(2)
  })

  it('refuses a member who does not take messages, or one not on the list', async () => {
    for (const to of [String(declined.id), '999999999']) {
      const input = message({ to })
      expect(await send(input)).toEqual({ ok: false, reason: 'recipient' })
      expect(await bySubject(input.subject)).toBeUndefined()
    }
  })

  it('keeps the message when an email fails, and records only what went', async () => {
    const failing = vi.fn(async (m: Mail) => {
      if (m.to === member.email) throw new Error('resend down')
    })
    const input = message({ to: String(member.id) })
    expect(await send(input, { mail: failing })).toEqual({ ok: true })
    const doc = (await bySubject(input.subject))!
    expect(doc.deliveredAt).toBeNull()
    expect(doc.repliedAt).toBeTruthy()
  })

  it('keeps the message and sends nothing when email is not configured', async () => {
    const input = message()
    expect(await send(input, { mail: null })).toEqual({ ok: true })
    const doc = (await bySubject(input.subject))!
    expect(doc.repliedAt).toBeNull()
  })

  it('refuses a message that fails the check, and spends no token on it', async () => {
    const verify = vi.fn(async () => true)
    for (const bad of [
      { name: ' ' },
      { email: 'a@b.c, d@e.f' },
      { to: 'admin@example.com' },
      { message: 'x'.repeat(5001) },
    ]) {
      expect(await send(message(bad), { verify })).toEqual({ ok: false, reason: 'invalid' })
    }
    expect(verify).not.toHaveBeenCalled()
    expect(await send(null)).toEqual({ ok: false, reason: 'invalid' })
  })

  it('refuses when Turnstile does not say yes', async () => {
    const input = message()
    expect(await send(input, { verify: vi.fn(async () => false) })).toEqual({
      ok: false,
      reason: 'verify',
    })
    expect(await bySubject(input.subject)).toBeUndefined()
  })

  it('is closed without Turnstile keys', async () => {
    const key = process.env.TURNSTILE_SECRET_KEY
    delete process.env.TURNSTILE_SECRET_KEY
    try {
      expect(await send(message())).toEqual({ ok: false, reason: 'unavailable' })
    } finally {
      process.env.TURNSTILE_SECRET_KEY = key
    }
  })

  it('takes three messages in ten minutes from one address, counted apart from feedback', async () => {
    const ip = nextIp()
    for (let i = 0; i < 3; i++)
      expect(await send(message(), { ip, mail: null })).toEqual({ ok: true })
    expect(await send(message(), { ip, mail: null })).toEqual({ ok: false, reason: 'limited' })
    const later = new Date(Date.now() + 11 * 60_000)
    expect(await send(message(), { ip, mail: null, now: later })).toEqual({ ok: true })
  })

  describe('inbox', () => {
    let doc: ContactMessage

    beforeAll(async () => {
      const input = message()
      await send(input, { mail: null })
      doc = (await bySubject(input.subject))!
    })

    it('only the Super Admin reads it; nobody reads the address hash', async () => {
      const read = (user: User | null) =>
        payload.find({
          collection: 'contact-messages',
          where: { id: { equals: doc.id } },
          depth: 0,
          disableErrors: true,
          ...(user ? as(user) : { overrideAccess: false }),
        })
      const admin = await read(superAdmin)
      expect(admin.docs).toHaveLength(1)
      expect(admin.docs[0].ipKey).toBeUndefined()
      expect((await read(editor)).docs).toHaveLength(0)
      expect((await read(null)).docs).toHaveLength(0)
    })

    it('a note is signed and dated, moves it in progress; what was sent and the emails stay', async () => {
      const updated = await payload.update({
        collection: 'contact-messages',
        id: doc.id,
        data: {
          notes: [{ text: '  أُحيلت إلى رئيس التحرير  ' }],
          message: 'غير',
          email: 'other@example.com',
          repliedAt: new Date().toISOString(),
          receivedAt: new Date().toISOString(),
        },
        depth: 0,
        ...as(superAdmin),
      })
      expect(updated.status).toBe('inProgress')
      expect(updated.message).toBe(doc.message)
      expect(updated.email).toBe(doc.email)
      expect(updated.receivedAt).toBe(doc.receivedAt)
      expect(updated.repliedAt).toBeNull()
      expect(updated.notes).toHaveLength(1)
      expect(updated.notes![0]).toMatchObject({ text: 'أُحيلت إلى رئيس التحرير' })
      expect(relationId(updated.notes![0].by ?? null)).toBe(superAdmin.id)
      expect(updated.notes![0].at).toBeTruthy()

      // Earlier notes can't be rewritten or dropped.
      const again = await payload.update({
        collection: 'contact-messages',
        id: doc.id,
        data: { notes: [{ id: updated.notes![0].id, text: 'محوت' }] },
        depth: 0,
        ...as(superAdmin),
      })
      expect(again.notes!.map((n) => n.text)).toEqual(['أُحيلت إلى رئيس التحرير'])
    })

    it('closing records who and when, and is final', async () => {
      const closed = await payload.update({
        collection: 'contact-messages',
        id: doc.id,
        data: { status: 'closed' },
        depth: 0,
        ...as(superAdmin),
      })
      expect(closed.status).toBe('closed')
      expect(closed.closedAt).toBeTruthy()
      expect(relationId(closed.closedBy ?? null)).toBe(superAdmin.id)
      const reopened = await payload.update({
        collection: 'contact-messages',
        id: doc.id,
        data: { status: 'new' },
        depth: 0,
        overrideAccess: true,
      })
      expect(reopened.status).toBe('closed')
      expect(reopened.closedAt).toBe(closed.closedAt)
    })

    it('nobody creates or deletes a message through the API; an editor changes nothing', async () => {
      const data = {
        recipient: 'office',
        name: 'س',
        email: 'r@example.com',
        subject: `مزورة ${tag}`,
        message: 'ن',
        receivedAt: new Date().toISOString(),
        status: 'new',
      } as const
      for (const user of [superAdmin, editor]) {
        await expect(
          payload.create({ collection: 'contact-messages', data, ...as(user) }),
        ).rejects.toThrow()
        await expect(
          payload.delete({ collection: 'contact-messages', id: doc.id, ...as(user) }),
        ).rejects.toThrow()
      }
      await expect(
        payload.update({
          collection: 'contact-messages',
          id: doc.id,
          data: { notes: [{ text: 'x' }] },
          ...as(editor),
        }),
      ).rejects.toThrow()
      await expect(
        payload.create({ collection: 'contact-messages', data, overrideAccess: false }),
      ).rejects.toThrow()
    })
  })
})

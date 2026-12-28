import { getPayload, type Payload } from 'payload'
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest'

import type { Mail } from '@/email/send'
import { ar } from '@/i18n/ar'
import type { ContactsClient } from '@/newsletter/resend'
import { confirm, RESEND_AFTER_MS, subscribe, unsubscribe } from '@/newsletter/submit'
import config from '@/payload.config'
import type { NewsletterSubscriber, User } from '@/payload-types'

/*
 * The newsletter (P4-05): double opt-in. An address is kept waiting and sent a confirmation
 * link; only that link subscribes it, here and at Resend; the welcome carries the link to
 * leave. The answer never says whether an address was on the list, a repeat within a day
 * sends nothing, expired requests are cleared, and nobody writes an address through
 * the API.
 */

const PASSWORD = 'int-Local-Only-Pass-1!'
const tag = `newsletter-${Date.now()}`
const t = ar.newsletter.mail

let payload: Payload
let superAdmin: User
let editor: User

const verified = (user: User) => ({ ...user, _strategy: 'totp' }) as User
const as = (user: User) => ({ user: verified(user), overrideAccess: false as const })

let address = 0
const nextIp = () => `198.51.100.${++address}`
let seq = 0
const nextEmail = () => `Reader-${++seq}-${tag}@Example.test`

const pass = vi.fn(async () => true)
const sent: Mail[] = []
const mail = vi.fn(async (m: Mail) => {
  sent.push(m)
})
const contacts = {
  subscribe: vi.fn(async () => true),
  unsubscribe: vi.fn(async () => true),
  remove: vi.fn(async () => true),
} satisfies ContactsClient

const deps = (
  opts: {
    ip?: string
    now?: Date
    verify?: typeof pass
    mail?: typeof mail | null
  } = {},
) => ({
  payload,
  ip: opts.ip ?? nextIp(),
  now: opts.now,
  verify: opts.verify ?? pass,
  mail: opts.mail === undefined ? mail : opts.mail,
  contacts,
})

const byEmail = async (email: string): Promise<NewsletterSubscriber | undefined> =>
  (
    await payload.find({
      collection: 'newsletter-subscribers',
      where: { email: { equals: email.toLowerCase() } },
      limit: 1,
      depth: 0,
      overrideAccess: true,
    })
  ).docs[0] as NewsletterSubscriber | undefined

/** The token in the last email's link for `key`. */
const linkToken = (m: Mail, key: 'confirm' | 'unsubscribe') => {
  const match = new RegExp(`[?&]${key}=([^\\s&"<]+)`).exec(m.text)
  return match ? decodeURIComponent(match[1]) : null
}

describe('Newsletter', () => {
  const env = { ...process.env }

  beforeAll(async () => {
    process.env.TURNSTILE_SITE_KEY = '1x00000000000000000000AA'
    process.env.TURNSTILE_SECRET_KEY = '1x0000000000000000000000000000000AA'
    delete process.env.RESEND_API_KEY
    payload = await getPayload({ config: await config })
    const user = (name: string, role: User['role']) =>
      payload.create({
        collection: 'users',
        data: {
          email: `${tag}-${name}@example.test`,
          password: PASSWORD,
          name: `${name} ${tag}`,
          role,
        } as User,
        overrideAccess: true,
      })
    superAdmin = await user('admin', 'superAdmin')
    editor = await user('editor', 'editor')
  })

  afterAll(async () => {
    process.env = env
    await payload.delete({
      collection: 'newsletter-subscribers',
      where: { email: { like: tag.toLowerCase() } },
      overrideAccess: true,
      context: { newsletterPrune: true },
    })
    await payload.delete({
      collection: 'users',
      where: { email: { like: tag } },
      overrideAccess: true,
    })
  })

  it('keeps a new address waiting and emails it a confirmation link, nothing else', async () => {
    sent.length = 0
    const email = nextEmail()
    expect(await subscribe({ email: `  ${email} `, token: 't' }, deps())).toEqual({ ok: true })

    const doc = (await byEmail(email))!
    expect(doc).toMatchObject({ email: email.toLowerCase(), status: 'pending', confirmedAt: null })
    expect(sent).toHaveLength(1)
    expect(sent[0]).toMatchObject({ to: email.toLowerCase(), subject: t.confirmSubject })
    expect(sent[0].replyTo).toBeUndefined()
    expect(linkToken(sent[0], 'confirm')).toMatch(new RegExp(`^${doc.id}\\.`))
    expect(sent[0].text).toContain(encodeURI('/النشرة'))
    expect(contacts.subscribe).not.toHaveBeenCalled()
  })

  it('sends no second confirmation within a day, and a fresh link after', async () => {
    sent.length = 0
    const email = nextEmail()
    const start = new Date(Date.now() - 2 * RESEND_AFTER_MS)
    await subscribe({ email, token: 't' }, deps({ now: start }))
    const first = linkToken(sent[0], 'confirm')!

    const soon = new Date(start.getTime() + RESEND_AFTER_MS - 1000)
    expect(await subscribe({ email, token: 't' }, deps({ now: soon }))).toEqual({ ok: true })
    expect(sent).toHaveLength(1)

    const later = new Date(start.getTime() + RESEND_AFTER_MS + 1000)
    expect(await subscribe({ email, token: 't' }, deps({ now: later }))).toEqual({ ok: true })
    expect(sent).toHaveLength(2)
    const second = linkToken(sent[1], 'confirm')!
    expect(second).not.toBe(first)

    // The older link no longer confirms.
    expect(await confirm(first, deps())).toEqual({ ok: false, reason: 'invalid' })
    expect(await confirm(second, deps())).toEqual({ ok: true })
  })

  it('subscribes on confirmation, at Resend too, and welcomes with the link to leave', async () => {
    sent.length = 0
    contacts.subscribe.mockClear()
    const email = nextEmail()
    await subscribe({ email, token: 't' }, deps())
    const token = linkToken(sent[0], 'confirm')!

    expect(await confirm(token, deps())).toEqual({ ok: true })
    const doc = (await byEmail(email))!
    expect(doc.status).toBe('subscribed')
    expect(doc.confirmedAt).toBeTruthy()
    expect(doc.syncedAt).toBeTruthy()
    expect(contacts.subscribe).toHaveBeenCalledWith(email.toLowerCase())
    expect(sent[1]).toMatchObject({ to: email.toLowerCase(), subject: t.welcomeSubject })
    expect(linkToken(sent[1], 'unsubscribe')).toMatch(new RegExp(`^${doc.id}\\.`))

    // Following the link again changes nothing and sends nothing.
    expect(await confirm(token, deps())).toEqual({ ok: true })
    expect(sent).toHaveLength(2)

    // Asking again for a subscribed address answers the same and sends nothing.
    expect(await subscribe({ email, token: 't' }, deps())).toEqual({ ok: true })
    expect(sent).toHaveLength(2)
  })

  it('refuses a forged or expired link', async () => {
    sent.length = 0
    const email = nextEmail()
    const start = new Date(Date.now() - 8 * 24 * 60 * 60_000)
    await subscribe({ email, token: 't' }, deps({ now: start }))
    const token = linkToken(sent[0], 'confirm')!
    const [id] = token.split('.')

    expect(await confirm(`${id}.${'A'.repeat(43)}`, deps())).toEqual({
      ok: false,
      reason: 'invalid',
    })
    expect(await confirm('nonsense', deps())).toEqual({ ok: false, reason: 'invalid' })
    expect(await confirm(token, deps())).toEqual({ ok: false, reason: 'expired' })
    expect((await byEmail(email))!.status).toBe('pending')
  })

  it('takes an address off the list from the welcome link, here and at Resend', async () => {
    sent.length = 0
    contacts.unsubscribe.mockClear()
    const email = nextEmail()
    await subscribe({ email, token: 't' }, deps())
    const confirmToken = linkToken(sent[0], 'confirm')!
    await confirm(confirmToken, deps())
    const leave = linkToken(sent[1], 'unsubscribe')!

    const [id] = leave.split('.')
    expect(await unsubscribe(`${id}.${'B'.repeat(43)}`, deps())).toEqual({
      ok: false,
      reason: 'invalid',
    })
    expect(await unsubscribe(leave, deps())).toEqual({ ok: true })
    const doc = (await byEmail(email))!
    expect(doc.status).toBe('unsubscribed')
    expect(doc.unsubscribedAt).toBeTruthy()
    expect(contacts.unsubscribe).toHaveBeenCalledWith(email.toLowerCase())

    // The old confirmation link does not put it back; a new request goes through opt-in again.
    expect(await confirm(confirmToken, deps())).toEqual({ ok: false, reason: 'invalid' })
    expect(await unsubscribe(leave, deps())).toEqual({ ok: true })
    sent.length = 0
    expect(await subscribe({ email, token: 't' }, deps())).toEqual({ ok: true })
    expect((await byEmail(email))!.status).toBe('pending')
    expect(sent).toHaveLength(1)
  })

  it('names refusals: a bad address, a failed check, the rate limit, no email', async () => {
    sent.length = 0
    expect(await subscribe({ email: 'not-an-address', token: 't' }, deps())).toEqual({
      ok: false,
      reason: 'invalid',
    })
    expect(await subscribe({ email: nextEmail() }, deps())).toEqual({
      ok: false,
      reason: 'invalid',
    })
    expect(
      await subscribe(
        { email: nextEmail(), token: 't' },
        deps({ verify: vi.fn(async () => false) }),
      ),
    ).toEqual({ ok: false, reason: 'verify' })
    expect(await subscribe({ email: nextEmail(), token: 't' }, deps({ mail: null }))).toEqual({
      ok: false,
      reason: 'unavailable',
    })

    const ip = nextIp()
    for (let i = 0; i < 3; i++) {
      expect(await subscribe({ email: nextEmail(), token: 't' }, deps({ ip }))).toEqual({
        ok: true,
      })
    }
    expect(await subscribe({ email: nextEmail(), token: 't' }, deps({ ip }))).toEqual({
      ok: false,
      reason: 'limited',
    })
  })

  it('keeps nothing when the confirmation cannot be sent, so trying again works', async () => {
    sent.length = 0
    const email = nextEmail()
    const failing = vi.fn(async () => {
      throw new Error('smtp down')
    })
    expect(await subscribe({ email, token: 't' }, deps({ mail: failing }))).toEqual({
      ok: false,
      reason: 'unavailable',
    })
    expect(await byEmail(email)).toBeUndefined()
    expect(await subscribe({ email, token: 't' }, deps())).toEqual({ ok: true })
    expect(sent).toHaveLength(1)
  })

  it('deletes waiting addresses whose link has expired', async () => {
    sent.length = 0
    const stale = nextEmail()
    await subscribe(
      { email: stale, token: 't' },
      deps({ now: new Date(Date.now() - 9 * 86_400_000) }),
    )
    expect(await byEmail(stale)).toBeDefined()
    await subscribe({ email: nextEmail(), token: 't' }, deps())
    expect(await byEmail(stale)).toBeUndefined()
  })

  it('keeps an expired request from a former subscriber, back to unsubscribed', async () => {
    sent.length = 0
    contacts.remove.mockClear()
    const email = nextEmail()
    const long = (days: number) => new Date(Date.now() - days * 86_400_000)
    await subscribe({ email, token: 't' }, deps({ now: long(20) }))
    expect(await confirm(linkToken(sent[0], 'confirm')!, deps({ now: long(20) }))).toEqual({
      ok: true,
    })
    expect(await unsubscribe(linkToken(sent[1], 'unsubscribe')!, deps())).toEqual({ ok: true })
    // Asked again, never confirmed; the link expires.
    await subscribe({ email, token: 't' }, deps({ now: long(9) }))
    expect((await byEmail(email))?.status).toBe('pending')

    await subscribe({ email: nextEmail(), token: 't' }, deps())
    const kept = await byEmail(email)
    expect(kept?.status).toBe('unsubscribed')
    expect(kept?.confirmedAt).toBeTruthy()
    expect(contacts.remove).not.toHaveBeenCalled()
  })

  it('is read by the Super Admin only, and written by nobody through the API', async () => {
    const email = nextEmail()
    await subscribe({ email, token: 't' }, deps())
    const doc = (await byEmail(email))!

    const read = await payload.findByID({
      collection: 'newsletter-subscribers',
      id: doc.id,
      ...as(superAdmin),
    })
    expect(read.email).toBe(email.toLowerCase())
    expect((read as unknown as Record<string, unknown>).ipKey).toBeUndefined()
    expect((read as unknown as Record<string, unknown>).receivedAt).toBeUndefined()

    await expect(
      payload.findByID({ collection: 'newsletter-subscribers', id: doc.id, ...as(editor) }),
    ).rejects.toThrow()
    await expect(
      payload.create({
        collection: 'newsletter-subscribers',
        data: {
          email: `forged-${tag}@example.test`,
          status: 'subscribed',
          requestedAt: new Date().toISOString(),
          receivedAt: new Date().toISOString(),
        },
        ...as(superAdmin),
      }),
    ).rejects.toThrow()
    await expect(
      payload.update({
        collection: 'newsletter-subscribers',
        id: doc.id,
        data: { status: 'subscribed' },
        ...as(superAdmin),
      }),
    ).rejects.toThrow()
    await expect(
      payload.delete({ collection: 'newsletter-subscribers', id: doc.id, ...as(editor) }),
    ).rejects.toThrow()

    // Erasure on request: the Super Admin may delete an address.
    await payload.delete({ collection: 'newsletter-subscribers', id: doc.id, ...as(superAdmin) })
    expect(await byEmail(email)).toBeUndefined()
  })
})

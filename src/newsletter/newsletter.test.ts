import { describe, expect, it, vi } from 'vitest'

import { ar } from '@/i18n/ar'
import { checkNewsletterEmail } from '@/lib/newsletter'

import { confirmMail, newsletterURL, welcomeMail } from './mail'
import { resendContacts } from './resend'
import { checkToken, makeToken, tokenId } from './tokens'

const SECRET = 'unit-test-secret'

describe('newsletter tokens', () => {
  it('names the subscriber and checks the signature for its purpose and binding', () => {
    const token = makeToken(SECRET, 'confirm', 42, '1700000000000')
    expect(token).toMatch(/^42\.[A-Za-z0-9_-]{43}$/)
    expect(tokenId(token)).toBe(42)
    expect(checkToken(SECRET, 'confirm', token, 42, '1700000000000')).toBe(true)
    // Another request time, purpose, subscriber or secret: refused.
    expect(checkToken(SECRET, 'confirm', token, 42, '1700000000001')).toBe(false)
    expect(checkToken(SECRET, 'unsubscribe', token, 42, '1700000000000')).toBe(false)
    expect(checkToken(SECRET, 'confirm', token, 43, '1700000000000')).toBe(false)
    expect(checkToken('other', 'confirm', token, 42, '1700000000000')).toBe(false)
  })

  it('refuses malformed tokens before any lookup', () => {
    for (const bad of [null, 7, '', '42', '0.x', `42.${'a'.repeat(42)}`, `-1.${'a'.repeat(43)}`]) {
      expect(tokenId(bad)).toBeNull()
    }
    expect(checkToken(SECRET, 'confirm', `42.${'a'.repeat(43)}`, 42, '1')).toBe(false)
  })
})

describe('checkNewsletterEmail', () => {
  it('names what is wrong with an address', () => {
    expect(checkNewsletterEmail('  ')).toBe('required')
    expect(checkNewsletterEmail('reader@example')).toBe('email')
    expect(checkNewsletterEmail('a@b.c, d@e.f')).toBe('email')
    expect(checkNewsletterEmail(`${'a'.repeat(250)}@b.cd`)).toBe('long')
    expect(checkNewsletterEmail(' reader@example.com ')).toBeNull()
  })
})

describe('newsletter emails', () => {
  it('link to the newsletter page on the site, the token encoded', () => {
    const url = newsletterURL('confirm', '5.abc_-')
    expect(url).toMatch(/^http:\/\/localhost:3000\/%D8%A7%D9%84/)
    expect(url).toContain('?confirm=5.abc_-')
  })

  it('carry fixed words and the site link only, as html and text', () => {
    const c = confirmMail('reader@example.com', '5.tok')
    expect(c).toMatchObject({
      to: 'reader@example.com',
      subject: ar.newsletter.mail.confirmSubject,
    })
    expect(c.replyTo).toBeUndefined()
    expect(c.text).toContain(ar.newsletter.mail.confirmBody)
    expect(c.text).toContain('?confirm=5.tok')
    expect(c.html).toContain('?confirm=5.tok')
    expect(c.text).not.toContain('reader@example.com')

    const w = welcomeMail('reader@example.com', '5.out')
    expect(w.subject).toBe(ar.newsletter.mail.welcomeSubject)
    expect(w.text).toContain('?unsubscribe=5.out')
    expect(w.text).toContain(ar.newsletter.mail.unsubscribeAction)
  })
})

describe('resendContacts', () => {
  const reply = (status: number) => new Response('{}', { status })

  it('is off without a key', () => {
    expect(resendContacts('', 'seg')).toBeNull()
  })

  it('subscribes an existing contact and adds it to the segment', async () => {
    const fetcher = vi.fn(async () => reply(200))
    const contacts = resendContacts('re_key', 'seg-1', fetcher as unknown as typeof fetch)!
    expect(await contacts.subscribe('A+b@example.com')).toBe(true)
    const calls = fetcher.mock.calls as unknown as [string, RequestInit][]
    expect(calls.map(([url, init]) => [init.method, url])).toEqual([
      ['PATCH', 'https://api.resend.com/contacts/A%2Bb%40example.com'],
      ['POST', 'https://api.resend.com/contacts/A%2Bb%40example.com/segments/seg-1'],
    ])
    expect(JSON.parse(String(calls[0][1].body))).toEqual({ unsubscribed: false })
    expect((calls[0][1].headers as Record<string, string>).Authorization).toBe('Bearer re_key')
  })

  it('creates a contact Resend does not know, in the segment', async () => {
    const fetcher = vi.fn(async (_url: string, init?: RequestInit) =>
      reply(init?.method === 'PATCH' ? 404 : 200),
    )
    const contacts = resendContacts('re_key', 'seg-1', fetcher as unknown as typeof fetch)!
    expect(await contacts.subscribe('new@example.com')).toBe(true)
    const [, create] = fetcher.mock.calls[1] as unknown as [string, RequestInit]
    expect(create.method).toBe('POST')
    expect(JSON.parse(String(create.body))).toEqual({
      email: 'new@example.com',
      unsubscribed: false,
      segments: [{ id: 'seg-1' }],
    })
  })

  it('answers false on a refusal, and true for a contact already gone', async () => {
    const refused = resendContacts('k', undefined, (async () =>
      reply(422)) as unknown as typeof fetch)!
    expect(await refused.subscribe('a@example.com')).toBe(false)
    expect(await refused.unsubscribe('a@example.com')).toBe(false)
    const gone = resendContacts('k', undefined, (async () =>
      reply(404)) as unknown as typeof fetch)!
    expect(await gone.unsubscribe('a@example.com')).toBe(true)
    expect(await gone.remove('a@example.com')).toBe(true)
  })
})

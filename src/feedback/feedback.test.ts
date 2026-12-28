import { describe, expect, it, vi } from 'vitest'

import { clientIp, ipKey, LIMITS, reached } from './rateLimit'
import { feedbackInput } from './schema'
import { verifyTurnstile } from './turnstile'

const valid = {
  kind: 'correction',
  article: 'MAA-000123',
  version: '2.1',
  name: ' سارة ',
  email: 'reader@example.com',
  suggestion: ' خطأ ',
  quote: '',
  token: 'tok',
}

describe('feedbackInput', () => {
  it('trims and keeps a valid message, dropping unknown keys', () => {
    const parsed = feedbackInput.parse({ ...valid, receivedAt: 'x', ipKey: 'y' })
    expect(parsed).toEqual({ ...valid, name: 'سارة', suggestion: 'خطأ' })
  })

  it('takes an empty version (an article from before versions)', () => {
    expect(feedbackInput.safeParse({ ...valid, version: '' }).success).toBe(true)
  })

  it('refuses unknown kinds, malformed codes and versions, and oversized fields', () => {
    for (const change of [
      { kind: 'praise' },
      { article: 'MAC-000123' },
      { article: 'MAA-000123 ' },
      { version: '2' },
      { name: '   ' },
      { email: 'a@b' },
      // One address only: the outcome is emailed back to it (P4-06).
      { email: 'a@b.c,d@e.f' },
      { email: 'Name<a@b.c>' },
      { suggestion: 'x'.repeat(5001) },
      { quote: 'x'.repeat(1001) },
      { token: 'x'.repeat(2049) },
    ]) {
      expect(feedbackInput.safeParse({ ...valid, ...change }).success, JSON.stringify(change)).toBe(
        false,
      )
    }
  })
})

describe('rate limit', () => {
  it('reads the address Vercel sets, ignoring anything malformed', () => {
    const h = (entries: Record<string, string>) => new Headers(entries)
    expect(clientIp(h({ 'x-real-ip': '203.0.113.9' }))).toBe('203.0.113.9')
    expect(clientIp(h({ 'x-forwarded-for': '2001:db8::1, 10.0.0.1' }))).toBe('2001:db8::1')
    expect(clientIp(h({ 'x-real-ip': '<script>', 'x-forwarded-for': '203.0.113.9' }))).toBe(
      '203.0.113.9',
    )
    expect(clientIp(h({}))).toBeNull()
  })

  it('keys an address with the secret, never as itself', () => {
    const key = ipKey('203.0.113.9', 'secret')
    expect(key).toMatch(/^[0-9a-f]{32}$/)
    expect(key).toBe(ipKey('203.0.113.9', 'secret'))
    expect(key).not.toBe(ipKey('203.0.113.9', 'other'))
    expect(ipKey(null, 'secret')).toBe(ipKey(null, 'secret'))
  })

  it('stops at 3 in ten minutes or 10 in a day', () => {
    expect(LIMITS.map((l) => l.max)).toEqual([3, 10])
    expect(reached([2, 9])).toBe(false)
    expect(reached([3, 3])).toBe(true)
    expect(reached([0, 10])).toBe(true)
  })
})

describe('verifyTurnstile', () => {
  const answer = (body: unknown, ok = true) =>
    vi.fn(async () => new Response(JSON.stringify(body), { status: ok ? 200 : 500 }))

  it('asks siteverify with the secret, the token and the address', async () => {
    const fetchImpl = answer({ success: true })
    expect(await verifyTurnstile('tok', { secret: 's', ip: '203.0.113.9', fetchImpl })).toBe(true)
    const [url, init] = fetchImpl.mock.calls[0] as unknown as [string, RequestInit]
    expect(url).toBe('https://challenges.cloudflare.com/turnstile/v0/siteverify')
    expect(JSON.parse(String(init.body))).toMatchObject({
      secret: 's',
      response: 'tok',
      remoteip: '203.0.113.9',
    })
  })

  it('says no to anything but a clear yes for this form', async () => {
    const no = async (fetchImpl: typeof fetch, token = 'tok') =>
      expect(await verifyTurnstile(token, { secret: 's', fetchImpl })).toBe(false)
    await no(answer({ success: false, 'error-codes': ['timeout-or-duplicate'] }))
    await no(answer({ success: true, action: 'login' }))
    await no(answer({ success: true }, false))
    await no(vi.fn(async () => new Response('not json')))
    await no(vi.fn(async () => Promise.reject(new Error('offline'))))
    const unused = answer({ success: true })
    await no(unused, '')
    expect(unused).not.toHaveBeenCalled()
    expect(
      await verifyTurnstile('tok', {
        secret: 's',
        fetchImpl: answer({ success: true, action: 'feedback' }),
      }),
    ).toBe(true)
  })
})

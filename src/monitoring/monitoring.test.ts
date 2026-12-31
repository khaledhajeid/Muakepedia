import type { ErrorEvent } from '@sentry/nextjs'
import { APIError, Forbidden } from 'payload'
import { afterEach, describe, expect, it, vi } from 'vitest'

import { withoutQuery } from '@/components/site/Measures'

import { reportLogged } from './logger'
import { oncePer, report, setReporter } from './report'
import { scrubEvent, scrubText } from './scrub'

describe('what an error report may carry (P5-07)', () => {
  it.each([
    [
      'a failed query, without its values',
      'Failed query: insert into "feedback" ("email") values ($1)\nparams: reader@example.org,نص الرسالة',
      'Failed query: insert into "feedback" ("email") values ($1)\nparams: [removed]',
    ],
    [
      'a duplicate, without the value',
      'Key (email)=(reader@example.org) already exists.',
      'Key (email)=([removed]) already exists.',
    ],
    ['an address', 'No mailbox for <reader@example.org>', 'No mailbox for <[email]>'],
    ['a reset link', 'GET /admin/reset/9f8e7d6c5b', 'GET /admin/reset/[token]'],
    ['a query', 'at /newsletter?confirm=abc.def', 'at /newsletter?[query]'],
    ['a long key', `bad key ${'a1'.repeat(20)}`, 'bad key [token]'],
    ['a header', 'refused Bearer s3cret', 'refused Bearer [token]'],
  ])('%s', (_, given, expected) => expect(scrubText(given)).toBe(expected))

  it('leaves ordinary words alone', () => {
    for (const text of [
      "Cannot read properties of undefined (reading 'title')",
      'تعذّر حفظ المقالة MAK-BIO-GEN-00012',
      'Failed to load /article/dna?',
    ])
      expect(scrubText(text)).toBe(text)
  })

  it('drops people, headers, cookies, bodies and variables', () => {
    const event = scrubEvent({
      type: undefined,
      user: { ip_address: '203.0.113.7', email: 'reader@example.org' },
      breadcrumbs: [{ message: 'typed reader@example.org' }],
      server_name: 'host',
      transaction: 'GET /admin/[[...segments]]',
      extra: { logged: 'mail to reader@example.org' },
      contexts: { nextjs: { request_path: '/admin/reset/abc123?x=1' } },
      request: {
        url: 'https://example.org/search?q=private',
        method: 'POST',
        data: 'password=1',
        cookies: { 'payload-token': 'x' },
        query_string: 'q=private',
        headers: { cookie: 'payload-token=x', 'User-Agent': 'Firefox' },
      },
      exception: {
        values: [
          { value: 'x reader@example.org', stacktrace: { frames: [{ vars: { password: 'p' } }] } },
        ],
      },
    } as ErrorEvent)
    expect(JSON.stringify(event)).not.toMatch(/reader@|payload-token|private|password|203\.|abc123/)
    expect(event.request).toEqual({
      url: 'https://example.org/search',
      method: 'POST',
      headers: { 'User-Agent': 'Firefox' },
    })
    expect(event.transaction).toBe('GET /admin/[[...segments]]')
  })

  it('removes the token from a page named as the file of its own inline script', () => {
    const page = 'https://example.org/admin/reset/9f8e7d6c5b'
    const bundle = `https://example.org/_next/static/chunks/${'a1'.repeat(20)}.js`
    const event = scrubEvent({
      type: undefined,
      exception: {
        values: [
          {
            stacktrace: { frames: [{ filename: page, abs_path: page }, { filename: bundle }] },
          },
        ],
      },
    } as ErrorEvent)
    expect(event.exception!.values![0].stacktrace!.frames).toEqual([
      {
        filename: 'https://example.org/admin/reset/[token]',
        abs_path: 'https://example.org/admin/reset/[token]',
      },
      { filename: bundle },
    ])
  })

  it('counts a page without what was searched or the token in a link', () => {
    const event = { type: 'pageview' as const, url: 'https://example.org/بحث?q=سر#x' }
    expect(withoutQuery(event)).toEqual({ type: 'pageview', url: 'https://example.org/بحث' })
  })
})

describe('errors that are caught and logged', () => {
  afterEach(() => setReporter(undefined))
  const listen = () => {
    const reporter = vi.fn()
    setReporter(reporter)
    return reporter
  }

  it('reports each way they are logged, at error level only', () => {
    const reporter = listen()
    const err = new Error('smtp')
    reportLogged([{ err, msg: 'email not sent', to: 'reader@example.org' }], 50)
    reportLogged([{ err }, 'email not sent'], 50)
    reportLogged(['email not sent'], 60)
    reportLogged([err], 50)
    reportLogged([{ err, msg: 'only a warning' }], 40)
    expect(reporter.mock.calls.map(([r]) => r)).toEqual([
      { error: err, message: 'email not sent' },
      { error: err, message: 'email not sent' },
      { error: undefined, message: 'email not sent' },
      { error: err, message: undefined },
    ])
  })

  it('leaves out refusals, keeps faults', () => {
    const reporter = listen()
    report(new Forbidden())
    report(new APIError('no such article', 404))
    expect(reporter).not.toHaveBeenCalled()
    report(new APIError('broken', 500))
    expect(reporter).toHaveBeenCalledOnce()
  })

  it('never throws, with no reporter or a broken one', () => {
    expect(() => report(new Error('x'))).not.toThrow()
    setReporter(() => {
      throw new Error('reporter')
    })
    expect(() => report(new Error('x'))).not.toThrow()
  })

  it('sends one report for an outage, then another when it lasts', () => {
    let now = 0
    const first = oncePer(1000, () => now)
    expect([first('a'), first('a'), first('b')]).toEqual([true, false, true])
    now = 1000
    expect(first('a')).toBe(true)
  })
})

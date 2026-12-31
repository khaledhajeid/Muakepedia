import { afterEach, describe, expect, it, vi } from 'vitest'

import { arrivalNotice, outcomeNotice } from '@/feedback/notify'
import { ar } from '@/i18n/ar'

import { report, setReporter } from '@/monitoring/report'

import { resendEmail } from './resend'
import { emailConfigured, mailer, trySend } from './send'
import { adminURL, articleCodeURL, siteURL } from './site'
import { renderEmail } from './template'

const f = ar.feedback.mail

describe('renderEmail', () => {
  const spec = {
    preview: 'معاينة',
    greeting: 'مرحبًا سارة،',
    body: ['الفقرة الأولى', 'سطر\nوسطر'],
    fields: [
      { label: 'الرمز', value: 'MAA-000001', latin: true },
      { label: 'النوع', value: 'شكوى' },
    ],
    quote: { label: 'الرد', text: 'نص مقتبس' },
    action: { label: 'فتح', url: 'https://site.example/admin/x' },
    footer: 'لماذا وصلك',
  }

  it('sets an Arabic right-to-left page with the site name, the parts in order', () => {
    const { html } = renderEmail(spec)
    expect(html).toMatch(/^<!doctype html>\n<html lang="ar" dir="rtl">/)
    expect(html).toContain(ar.site.name)
    const order = [
      'معاينة',
      'مرحبًا سارة،',
      'الفقرة الأولى',
      'MAA-000001',
      'نص مقتبس',
      'فتح',
      'لماذا وصلك',
    ]
    const at = order.map((part) => html.indexOf(part))
    expect(at.every((i) => i >= 0)).toBe(true)
    expect([...at].sort((a, b) => a - b)).toEqual(at)
    expect(html).toContain('سطر<br>وسطر')
    expect(html).toContain('dir="ltr" lang="en">MAA-000001')
    expect(html).toContain('prefers-color-scheme:dark')
  })

  it('keeps maroon to text and lines: the action is a link, not a filled button', () => {
    const { html } = renderEmail(spec)
    expect(html).not.toMatch(/background:#5c1d3a/i)
    expect(html).toContain('href="https://site.example/admin/x"')
  })

  it('calls nothing outside the site: no web fonts, no images, no scripts', () => {
    const { html } = renderEmail(spec)
    expect(html).not.toMatch(/<link|<img|<script|@import|fonts\.googleapis/i)
  })

  it('escapes every value, the link included', () => {
    const { html } = renderEmail({
      greeting: '<script>alert(1)</script>',
      body: ['<b>x</b>'],
      fields: [{ label: '<i>', value: '"quoted"' }],
      quote: { label: 'q', text: "it's <img src=x>" },
      action: { label: 'a', url: 'https://site.example/x"onmouseover="y' },
      footer: '&',
    })
    expect(html).not.toMatch(/<script>|<b>x|<i>|<img src|"onmouseover/i)
    expect(html).toContain('&lt;script&gt;')
    expect(html).toContain('&amp;')
  })

  it('sends the same words as plain text, the link written out', () => {
    const { text } = renderEmail(spec)
    expect(text.split('\n\n').slice(0, 3)).toEqual(['مرحبًا سارة،', 'الفقرة الأولى', 'سطر\nوسطر'])
    expect(text).toContain('الرمز: MAA-000001')
    expect(text).toContain('الرد\nنص مقتبس')
    expect(text).toContain('فتح:\nhttps://site.example/admin/x')
    expect(text).toContain(`${ar.site.name} · ${siteURL()}`)
    expect(text).not.toContain('<')
  })

  it('leaves out the parts not given', () => {
    const { html, text } = renderEmail({ body: ['فقط'], footer: 'تذييل' })
    expect(html).not.toContain(ar.email.linkFallback)
    expect(text.startsWith('فقط\n\n—\nتذييل')).toBe(true)
  })
})

describe('site links', () => {
  afterEach(() => vi.unstubAllEnvs())

  it('come from the configured address only, the code encoded', () => {
    vi.stubEnv('NEXT_PUBLIC_SERVER_URL', 'https://muakepedia.example/')
    expect(adminURL('/collections/feedback/3')).toBe(
      'https://muakepedia.example/admin/collections/feedback/3',
    )
    expect(articleCodeURL('MAA-000123')).toBe('https://muakepedia.example/a/MAA-000123')
    expect(articleCodeURL('a/../b?')).toBe('https://muakepedia.example/a/a%2F..%2Fb%3F')
  })
})

describe('sending', () => {
  afterEach(() => vi.unstubAllEnvs())

  const payload = { sendEmail: vi.fn(), logger: { error: vi.fn() } }
  const mail = { to: 'a@example.com', subject: 's', html: 'h', text: 't' }

  it('sends only with Resend configured', () => {
    vi.stubEnv('RESEND_API_KEY', '')
    expect(emailConfigured()).toBe(false)
    expect(mailer(payload as never)).toBeNull()
    vi.stubEnv('RESEND_API_KEY', 're_test')
    expect(mailer(payload as never)).toBeTypeOf('function')
  })

  it('answers whether it went, logging a failure without the address', async () => {
    expect(await trySend(payload as never, null, mail, 'x')).toBe(false)
    expect(await trySend(payload as never, async () => undefined, mail, 'x')).toBe(true)
    const failing = async () => {
      throw new Error('down')
    }
    expect(await trySend(payload as never, failing, mail, 'feedback 4: outcome')).toBe(false)
    const logged = JSON.stringify(payload.logger.error.mock.calls.at(-1))
    expect(logged).toContain('feedback 4: outcome')
    expect(logged).not.toContain('a@example.com')
  })
})

describe('feedback emails', () => {
  const article = { code: 'MAA-000042', title: 'التمثيل الضوئي' }

  it('the arrival notice names the kind and the article, links the message, quotes nothing', () => {
    const mail = arrivalNotice(
      { id: 1, email: 'editor@example.com', name: 'هدى' },
      { id: 12, kind: 'correction' },
      article,
      false,
    )
    expect(mail.to).toBe('editor@example.com')
    expect(mail.subject).toBe(f.arrivalSubject(ar.feedback.kinds.correction, article.title))
    expect(mail.text).toContain('/admin/collections/feedback/12')
    expect(mail.text).toContain(f.arrivalFooterEditor)
    expect(mail.replyTo).toBeUndefined()
  })

  it('a complaint tells the Super Admin how it is judged', () => {
    const mail = arrivalNotice(
      { id: 1, email: 'a@example.com' },
      { id: 3, kind: 'complaint' },
      article,
      true,
    )
    expect(mail.text).toContain(f.complaintNote)
    expect(mail.text).toContain(f.arrivalFooterAdmin)
    expect(mail.text.startsWith(`${ar.email.hello}،`)).toBe(true)
  })

  it('the outcome tells the sender the result and the reply, names nobody, links the article', () => {
    const mail = outcomeNotice(
      'reader@example.com',
      { id: 7, kind: 'suggestion', outcome: 'partly', reply: 'عدّلنا الفقرة الثانية.' },
      { code: 'MAA-000042', title: null },
    )
    expect(mail.subject).toBe(f.outcomeSubject('MAA-000042'))
    expect(mail.text).toContain(`${ar.feedback.outcome}: ${ar.feedback.outcomes.partly}`)
    expect(mail.text).toContain('عدّلنا الفقرة الثانية.')
    expect(mail.text).toContain('/a/MAA-000042')
    expect(mail.text.startsWith(`${ar.email.hello}،`)).toBe(true)
  })
})

describe('a refusal by Resend', () => {
  afterEach(() => {
    vi.unstubAllGlobals()
    setReporter(undefined)
  })

  it('is a fault of ours to report, not an answer to a visitor', async () => {
    const answer = { statusCode: 401, name: 'invalid_api_key', message: 'API key is invalid' }
    vi.stubGlobal(
      'fetch',
      vi.fn(async () => Response.json(answer, { status: 401 })),
    )
    const reporter = vi.fn()
    setReporter(reporter)
    const adapter = resendEmail({
      apiKey: 'none',
      defaultFromAddress: 'from@example.test',
      defaultFromName: 'x',
    })({ payload: {} as never })
    const error = await adapter.sendEmail({ to: 'to@example.test' }).catch((e: unknown) => e)
    expect(error).toMatchObject({ message: expect.stringContaining('API key is invalid') })
    expect(error).not.toHaveProperty('status')
    report(error)
    expect(reporter).toHaveBeenCalledOnce()
  })
})

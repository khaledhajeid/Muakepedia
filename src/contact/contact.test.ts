import { describe, expect, it } from 'vitest'

import { ar } from '@/i18n/ar'

import { autoReply, toMember, toOffice } from './mail'
import { contactInput } from './schema'

const m = ar.contactMessages.mail
const ok = {
  to: 'office',
  name: ' ليلى ',
  email: 'reader@example.com',
  subject: 'سؤال',
  message: 'نص',
  token: 'tok',
}

describe('contactInput', () => {
  it('takes a message to the office or a member id, trimmed, unknown keys dropped', () => {
    expect(contactInput.parse({ ...ok, extra: 1 })).toEqual({ ...ok, name: 'ليلى' })
    expect(contactInput.parse({ ...ok, to: '42' }).to).toBe('42')
  })

  it('refuses another recipient shape, blanks, addresses that are several, long text', () => {
    for (const bad of [
      { to: 'admin@example.com' },
      { to: '0' },
      { to: '1234567890' },
      { name: '  ' },
      { email: 'a@b.c, d@e.f' },
      { email: 'Name <a@b.c>' },
      // What Payload's email field would refuse on save.
      { email: 'name@example.c' },
      { email: 'a..b@example.com' },
      { email: 'name@مثال.com' },
      { email: 'name@-example.com' },
      { subject: 'x'.repeat(201) },
      { message: 'x'.repeat(5001) },
      { token: '' },
      { token: 'x'.repeat(2049) },
    ]) {
      expect(contactInput.safeParse({ ...ok, ...bad }).success).toBe(false)
    }
  })

  it('takes the addresses Payload saves', () => {
    for (const email of ["o'brien+tag@sub.example.co", 'a.b-c@ex--ample.org']) {
      expect(contactInput.safeParse({ ...ok, email }).success).toBe(true)
    }
  })

  it('keeps the subject on one line', () => {
    expect(contactInput.parse({ ...ok, subject: 'أ\r\nBcc: x@y.z\u2028ب' }).subject).toBe(
      'أ Bcc: x@y.z ب',
    )
  })
})

describe('contact emails', () => {
  it('the auto-reply carries fixed words and the number, nothing the sender wrote', () => {
    const mail = autoReply('reader@example.com', 17)
    expect(mail).toMatchObject({ to: 'reader@example.com', subject: m.replySubject })
    expect(mail.text).toContain(`${m.reference}: 17`)
    expect(mail.replyTo).toBeUndefined()
    expect(mail.html).toContain('dir="rtl"')
  })

  it('the message to a member replies to the reader, every value escaped', () => {
    const mail = toMember(
      { email: 'member@example.com', name: 'سارة' },
      {
        name: '<b>ليلى</b>',
        email: 'reader@example.com',
        subject: 'سؤال',
        message: 'سطر\n<script>x</script>',
      },
      5,
    )
    expect(mail).toMatchObject({
      to: 'member@example.com',
      replyTo: 'reader@example.com',
      subject: m.memberSubject('سؤال'),
    })
    expect(mail.text).toContain('<script>x</script>')
    expect(mail.html).not.toContain('<script>')
    expect(mail.html).not.toContain('<b>')
    expect(mail.html).toContain('سطر<br>&lt;script&gt;')
    expect(mail.text).toContain(m.memberNote(5))
  })

  it('the notice to the office carries the number and a link, nothing the sender wrote', () => {
    const mail = toOffice({ email: 'admin@example.com', name: 'هدى' }, 9)
    expect(mail).toMatchObject({ to: 'admin@example.com', subject: m.officeSubject(9) })
    expect(mail.text).toContain('/admin/collections/contact-messages/9')
    expect(mail.replyTo).toBeUndefined()
  })
})

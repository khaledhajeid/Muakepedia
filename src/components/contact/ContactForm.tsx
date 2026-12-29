'use client'

import { type FormEvent, useEffect, useId, useRef, useState } from 'react'

import { Icon } from '@/components/article/icons'
import { Turnstile } from '@/components/article/Turnstile'
import { Done } from '@/components/site/Done'
import { ar } from '@/i18n/site'
import {
  CONTACT_LIMITS,
  CONTACT_TURNSTILE_ACTION,
  type ContactError,
  type ContactField,
  type ContactRefusal,
  checkContact,
  OFFICE,
  type SendContact,
} from '@/lib/contact'
import type { RecipientGroup } from '@/lib/contactPage'

const t = ar.contactPage
const arabicNumber = new Intl.NumberFormat('ar-u-nu-arab')
const FIELDS = ['to', 'name', 'email', 'subject', 'message'] as const

const message = (error: ContactError, field: ContactField) =>
  error === 'required'
    ? t.required
    : error === 'email'
      ? t.invalidEmail
      : error === 'recipient'
        ? t.recipient
        : t.tooLong(arabicNumber.format(CONTACT_LIMITS[field as keyof typeof CONTACT_LIMITS]))

type Status = 'editing' | 'pending' | 'noVerify' | 'sending' | 'sent' | ContactRefusal

/** What the status line says; nothing while editing or sending. */
const statusText: Partial<Record<Status, string>> = {
  pending: t.verifyPending,
  noVerify: t.verifyUnavailable,
  verify: t.verifyFailed,
  limited: t.limited,
  invalid: t.invalid,
  recipient: t.recipientGone,
  unavailable: t.sendFailed,
}

/**
 * The contact form (P3-18, P4-03): to whom (the editorial office, or a member who agreed to
 * messages, by id), name, email, subject and message, then Turnstile (loaded once the reader
 * starts writing). Checked here as the
 * endpoint checks it (`checkContact`); sent with `send` (src/contact/action.ts), which names
 * any refusal; the reader's words are kept for another try. A link from a member's entry on
 * the about page (`?to=<id>`) opens it addressed to that member.
 */
export function ContactForm({
  recipients,
  send,
  siteKey,
}: {
  recipients: RecipientGroup[]
  send: SendContact
  /** Turnstile's site key. */
  siteKey: string
}) {
  const [errors, setErrors] = useState<Partial<Record<ContactField, ContactError>>>({})
  const [status, setStatus] = useState<Status>('editing')
  const [token, setToken] = useState<string | null>(null)
  const [resetKey, setResetKey] = useState(0)
  // Turnstile loads once the reader starts writing, so a visitor who only reads the page never
  // contacts Cloudflare.
  const [started, setStarted] = useState(false)
  const start = () => setStarted(true)
  const form = useRef<HTMLFormElement>(null)
  const select = useRef<HTMLSelectElement>(null)
  const id = useId()

  // Addressed from the about page: only a member who is on the list is taken. The list is
  // uncontrolled, so a reset after sending returns it to the office.
  useEffect(() => {
    const wanted = new URLSearchParams(window.location.search).get('to')
    if (
      select.current &&
      wanted &&
      recipients.some((g) => g.members.some((m) => String(m.id) === wanted))
    ) {
      select.current.value = wanted
    }
  }, [recipients])

  const onSubmit = async (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault()
    if (status === 'sending') return
    const data = new FormData(e.currentTarget)
    const value = {
      to: String(data.get('to') ?? ''),
      name: String(data.get('name') ?? ''),
      email: String(data.get('email') ?? ''),
      subject: String(data.get('subject') ?? ''),
      message: String(data.get('message') ?? ''),
    }
    const found = checkContact(value)
    setErrors(found)
    const first = FIELDS.find((f) => found[f])
    if (first) {
      form.current?.querySelector<HTMLElement>(`[name="${first}"]`)?.focus()
      return
    }
    if (!token) {
      if (status !== 'noVerify') setStatus('pending')
      return
    }
    setStatus('sending')
    try {
      const result = await send({
        to: value.to,
        name: value.name.trim(),
        email: value.email.trim(),
        subject: value.subject.trim(),
        message: value.message.trim(),
        token,
      })
      if (result.ok) {
        form.current?.reset()
        setStatus('sent')
        return
      }
      setStatus(result.reason)
      if (result.reason === 'recipient') select.current?.focus()
    } catch {
      setStatus('unavailable')
    }
    // A token is good once: ask for a fresh one for the next attempt.
    setResetKey((k) => k + 1)
  }

  const described = (name: ContactField, hint?: string) =>
    [hint && `${id}-${name}-hint`, errors[name] && `${id}-${name}-error`]
      .filter(Boolean)
      .join(' ') || undefined

  const error = (name: ContactField) =>
    errors[name] && (
      <p id={`${id}-${name}-error`} className="mk-field__error">
        {message(errors[name], name)}
      </p>
    )

  const field = (name: 'name' | 'email' | 'subject' | 'message', label: string, hint?: string) => {
    const common = {
      id: `${id}-${name}`,
      name,
      'aria-invalid': errors[name] ? true : undefined,
      'aria-describedby': described(name, hint),
      maxLength: CONTACT_LIMITS[name],
      required: true,
      className: 'mk-field__input',
    }
    return (
      <div className="mk-field">
        <label htmlFor={common.id}>{label}</label>
        {hint && (
          <p id={`${id}-${name}-hint`} className="mk-field__hint">
            {hint}
          </p>
        )}
        {name === 'message' ? (
          <textarea {...common} rows={6} />
        ) : (
          <input
            {...common}
            type={name === 'email' ? 'email' : 'text'}
            autoComplete={name === 'email' ? 'email' : name === 'name' ? 'name' : 'off'}
            {...(name === 'email' && { dir: 'ltr', spellCheck: false })}
          />
        )}
        {error(name)}
      </div>
    )
  }

  if (status === 'sent') {
    return <Done className="mk-contact__sent">{t.sent}</Done>
  }

  return (
    <form
      ref={form}
      noValidate
      onSubmit={onSubmit}
      onFocus={start}
      onChange={start}
      className="mk-contact"
    >
      <p className="mk-field__hint">{t.allRequired}</p>
      <div className="mk-field">
        <label htmlFor={`${id}-to`}>{t.to}</label>
        <div className="mk-field__select">
          <select
            id={`${id}-to`}
            ref={select}
            name="to"
            defaultValue={OFFICE}
            aria-invalid={errors.to ? true : undefined}
            aria-describedby={described('to')}
            className="mk-field__input"
          >
            <option value={OFFICE}>{t.office}</option>
            {recipients.map((g) => (
              <optgroup key={g.group} label={g.title}>
                {g.members.map((m) => (
                  <option key={m.id} value={String(m.id)}>
                    {t.member(m.name, m.role)}
                  </option>
                ))}
              </optgroup>
            ))}
          </select>
          <Icon name="expand" className="mk-field__chevron" />
        </div>
        {error('to')}
      </div>
      {field('name', t.name)}
      {field('email', t.yourEmail, t.emailHint)}
      {field('subject', t.subject)}
      {field('message', t.message)}
      {started && (
        <Turnstile
          siteKey={siteKey}
          action={CONTACT_TURNSTILE_ACTION}
          label={t.verify}
          resetKey={resetKey}
          onToken={(next) => {
            setToken(next)
            if (next) setStatus((s) => (s === 'pending' || s === 'verify' ? 'editing' : s))
          }}
          onUnavailable={() => setStatus('noVerify')}
        />
      )}
      <div className="mk-contact__foot">
        <p role="status" className="mk-leaf__status">
          {statusText[status] ?? ''}
        </p>
        <button
          type="submit"
          className="mk-action mk-action--send"
          aria-disabled={status === 'sending' || undefined}
        >
          <Icon name="suggest" />
          <span>{status === 'sending' ? t.sending : t.send}</span>
        </button>
      </div>
    </form>
  )
}

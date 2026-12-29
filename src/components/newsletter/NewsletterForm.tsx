'use client'

import { type FormEvent, useId, useRef, useState } from 'react'

import { Turnstile } from '@/components/article/Turnstile'
import { Done } from '@/components/site/Done'
import { ar } from '@/i18n/site'
import {
  checkNewsletterEmail,
  NEWSLETTER_EMAIL_MAX,
  NEWSLETTER_TURNSTILE_ACTION,
  type NewsletterRefusal,
  type SubscribeNewsletter,
} from '@/lib/newsletter'

const t = ar.newsletter

type Status = 'editing' | 'pending' | 'noVerify' | 'sending' | 'sent' | NewsletterRefusal
type FieldError = 'required' | 'email' | 'long'

const statusText: Partial<Record<Status, string>> = {
  pending: t.verifyPending,
  noVerify: t.verifyUnavailable,
  verify: t.verifyFailed,
  limited: t.limited,
  invalid: t.invalid,
  unavailable: t.failed,
}

const errorText: Record<FieldError, string> = {
  required: t.required,
  email: t.invalidEmail,
  long: t.tooLong,
}

/**
 * The newsletter's sign-up (P4-05): one address, then Turnstile (loaded once the reader
 * starts typing, so a visitor who only reads never contacts Cloudflare), then a confirmation
 * link by email. The same everywhere it stands (footer, home, the newsletter page); the
 * answer never says whether the address was already on the list.
 */
export function NewsletterForm({
  send,
  siteKey,
  hint = false,
}: {
  send: SubscribeNewsletter
  /** Turnstile's site key. */
  siteKey: string
  /** Shows the line on what the address is used for under the label. */
  hint?: boolean
}) {
  const [error, setError] = useState<FieldError | null>(null)
  const [status, setStatus] = useState<Status>('editing')
  const [token, setToken] = useState<string | null>(null)
  const [resetKey, setResetKey] = useState(0)
  const [started, setStarted] = useState(false)
  const input = useRef<HTMLInputElement>(null)
  const id = useId()

  const onSubmit = async (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault()
    if (status === 'sending') return
    const email = input.current?.value ?? ''
    const found = checkNewsletterEmail(email)
    setError(found)
    if (found) {
      input.current?.focus()
      return
    }
    if (!token) {
      if (status !== 'noVerify') setStatus('pending')
      return
    }
    setStatus('sending')
    try {
      const result = await send({ email: email.trim(), token })
      if (result.ok) {
        setStatus('sent')
        return
      }
      setStatus(result.reason)
    } catch {
      setStatus('unavailable')
    }
    setResetKey((k) => k + 1)
  }

  if (status === 'sent') {
    return <Done className="mk-signup__sent">{t.sent}</Done>
  }

  const described =
    [hint && `${id}-hint`, error && `${id}-error`].filter(Boolean).join(' ') || undefined

  return (
    <form
      noValidate
      onSubmit={onSubmit}
      onFocus={() => setStarted(true)}
      onChange={() => setStarted(true)}
      className="mk-signup"
    >
      <label htmlFor={`${id}-email`} className="mk-signup__label">
        {t.email}
      </label>
      {hint && (
        <p id={`${id}-hint`} className="mk-signup__hint">
          {t.emailHint}
        </p>
      )}
      <div className="mk-signup__row">
        <input
          ref={input}
          id={`${id}-email`}
          name="email"
          type="email"
          autoComplete="email"
          dir="ltr"
          spellCheck={false}
          required
          maxLength={NEWSLETTER_EMAIL_MAX}
          aria-invalid={error ? true : undefined}
          aria-describedby={described}
          className="mk-signup__input"
        />
        <button
          type="submit"
          className="mk-signup__send"
          aria-disabled={status === 'sending' || undefined}
        >
          {status === 'sending' ? t.sending : t.send}
        </button>
      </div>
      {error && (
        <p id={`${id}-error`} className="mk-signup__error">
          {errorText[error]}
        </p>
      )}
      {started && (
        <Turnstile
          siteKey={siteKey}
          action={NEWSLETTER_TURNSTILE_ACTION}
          label={t.verify}
          resetKey={resetKey}
          className="mk-signup__verify"
          onToken={(next) => {
            setToken(next)
            if (next) setStatus((s) => (s === 'pending' || s === 'verify' ? 'editing' : s))
          }}
          onUnavailable={() => setStatus('noVerify')}
        />
      )}
      <p role="status" className="mk-signup__status">
        {statusText[status] ?? ''}
      </p>
    </form>
  )
}

'use client'

import { type FormEvent, useId, useRef, useState } from 'react'

import { Done } from '@/components/site/Done'
import { ar } from '@/i18n/site'
import {
  checkSuggestion,
  FEEDBACK_KINDS,
  type FeedbackKind,
  type SendRefusal,
  type SendSuggestion,
  SUGGESTION_LIMITS,
  type SuggestionError,
  type SuggestionField,
  TURNSTILE_ACTION,
} from '@/lib/feedback'

import { Icon } from './icons'
import { Leaf } from './Leaf'
import { Turnstile } from './Turnstile'

const t = ar.articleActions
const arabicNumber = new Intl.NumberFormat('ar-u-nu-arab')

const message = (error: SuggestionError, field: SuggestionField) =>
  error === 'required'
    ? t.required
    : error === 'email'
      ? t.invalidEmail
      : t.tooLong(arabicNumber.format(SUGGESTION_LIMITS[field]))

type Status = 'editing' | 'sending' | 'sent' | SendRefusal | 'pending' | 'noVerify'

const statusText: Partial<Record<Status, string>> = {
  invalid: t.sendFailed,
  unavailable: t.sendFailed,
  limited: t.limited,
  verify: t.verifyFailed,
  pending: t.verifyPending,
  noVerify: t.verifyUnavailable,
}

/**
 * The feedback leaf (P3-06, P4-01; docs/PLAN.md §5.1 item 2; Doc 2 §9.1, §14.2): the kind (a
 * suggested edit, an error report or a complaint), name, email and the message, with the
 * passage the reader had selected when opening it, then Turnstile. Checked here as the endpoint
 * checks it (`checkSuggestion`); sent with `send`, the endpoint's server action, which answers
 * with a reason when it turns a message away.
 */
export function SuggestLeaf({
  open,
  onClose,
  kind,
  onKind,
  quote,
  onClearQuote,
  article,
  version,
  send,
  siteKey,
}: {
  open: boolean
  onClose: () => void
  kind: FeedbackKind
  onKind: (kind: FeedbackKind) => void
  quote: string
  onClearQuote: () => void
  article: string
  version: string
  send: SendSuggestion
  /** Turnstile's site key. */
  siteKey: string
}) {
  const [errors, setErrors] = useState<Partial<Record<SuggestionField, SuggestionError>>>({})
  const [status, setStatus] = useState<Status>('editing')
  const [token, setToken] = useState<string | null>(null)
  const [resetKey, setResetKey] = useState(0)
  const form = useRef<HTMLFormElement>(null)
  const id = useId()

  const close = () => {
    onClose()
    // The widget goes with the leaf; its token can't be used again.
    setToken(null)
    // A sent message leaves a fresh form for the next one; a refusal is not kept either.
    if (status === 'sent') onClearQuote()
    if (status !== 'sending') setStatus('editing')
  }

  const onSubmit = async (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault()
    if (status === 'sending') return
    const data = new FormData(e.currentTarget)
    const value = {
      name: String(data.get('name') ?? ''),
      email: String(data.get('email') ?? ''),
      suggestion: String(data.get('suggestion') ?? ''),
      quote,
    }
    const found = checkSuggestion(value)
    setErrors(found)
    const first = (['name', 'email', 'suggestion'] as const).find((f) => found[f])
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
        kind,
        article,
        version,
        name: value.name.trim(),
        email: value.email.trim(),
        suggestion: value.suggestion.trim(),
        quote: quote.trim(),
        token,
      })
      if (result.ok) {
        form.current?.reset()
        setStatus('sent')
        return
      }
      setStatus(result.reason)
    } catch {
      setStatus('unavailable')
    }
    // A token is good once: ask for a fresh one for the next attempt.
    setResetKey((k) => k + 1)
  }

  const field = (name: 'name' | 'email' | 'suggestion', label: string, hint?: string) => {
    const error = errors[name]
    const describedBy =
      [hint && `${id}-${name}-hint`, error && `${id}-${name}-error`].filter(Boolean).join(' ') ||
      undefined
    const common = {
      id: `${id}-${name}`,
      name,
      'aria-invalid': error ? true : undefined,
      'aria-describedby': describedBy,
      maxLength: SUGGESTION_LIMITS[name],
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
        {name === 'suggestion' ? (
          <textarea {...common} rows={6} />
        ) : (
          <input
            {...common}
            type={name === 'email' ? 'email' : 'text'}
            autoComplete={name === 'email' ? 'email' : 'name'}
            {...(name === 'email' && { dir: 'ltr', spellCheck: false })}
          />
        )}
        {error && (
          <p id={`${id}-${name}-error`} className="mk-field__error">
            {message(error, name)}
          </p>
        )}
      </div>
    )
  }

  return (
    <Leaf open={open} onClose={close} title={t.suggestTitle}>
      {status === 'sent' ? (
        <Done className="mk-suggest__sent">{t.sent}</Done>
      ) : (
        <form ref={form} noValidate onSubmit={onSubmit} className="mk-suggest">
          <fieldset className="mk-display__set mk-suggest__kinds">
            <legend>{t.kindLegend}</legend>
            <div className="mk-display__options">
              {FEEDBACK_KINDS.map((k) => (
                <label key={k} className="mk-display__option">
                  <input
                    type="radio"
                    name="kind"
                    value={k}
                    checked={kind === k}
                    onChange={() => onKind(k)}
                  />
                  <span>{t.kinds[k]}</span>
                </label>
              ))}
            </div>
          </fieldset>
          <p className="mk-suggest__intro">{t.intro[kind]}</p>
          <p className="mk-field__hint">{t.allRequired}</p>
          {quote && (
            <figure className="mk-suggest__quote">
              <figcaption>
                <span>{t.quoted}</span>
                <button type="button" aria-label={t.removeQuote} onClick={onClearQuote}>
                  <Icon name="close" className="size-4" />
                </button>
              </figcaption>
              <blockquote>{quote}</blockquote>
            </figure>
          )}
          {field('name', t.name)}
          {field('email', t.email, t.emailHint)}
          {field('suggestion', t.message[kind], t.messageHint[kind])}
          {open && (
            <Turnstile
              siteKey={siteKey}
              action={TURNSTILE_ACTION}
              label={t.verify}
              resetKey={resetKey}
              onToken={(next) => {
                setToken(next)
                if (next) setStatus((s) => (s === 'pending' || s === 'verify' ? 'editing' : s))
              }}
              onUnavailable={() => setStatus('noVerify')}
            />
          )}
          <div className="mk-suggest__foot">
            <p role="status" className="mk-leaf__status">
              {statusText[status] ?? ''}
            </p>
            <button
              type="submit"
              className="mk-action mk-action--send"
              aria-disabled={status === 'sending' || undefined}
            >
              <Icon name="suggest" />
              <span>{status === 'sending' ? t.sending : t.send[kind]}</span>
            </button>
          </div>
        </form>
      )}
    </Leaf>
  )
}

'use client'

import { type FormEvent, useId, useRef, useState } from 'react'

import { ar } from '@/i18n/ar'
import {
  checkSuggestion,
  type SendSuggestion,
  SUGGESTION_LIMITS,
  type SuggestionError,
  type SuggestionField,
} from '@/lib/feedback'

import { Icon } from './icons'
import { Leaf } from './Leaf'

const t = ar.articleActions
const arabicNumber = new Intl.NumberFormat('ar-u-nu-arab')

const message = (error: SuggestionError, field: SuggestionField) =>
  error === 'required'
    ? t.required
    : error === 'email'
      ? t.invalidEmail
      : t.tooLong(arabicNumber.format(SUGGESTION_LIMITS[field]))

type Status = 'editing' | 'sending' | 'sent' | 'failed'

/**
 * The suggest-edit leaf (P3-06; docs/PLAN.md §5.1 item 2): name, email and the suggestion,
 * with the passage the reader had selected when opening it. Checked here as the endpoint
 * checks it (`checkSuggestion`); sent with `send`, which P4-01 provides.
 */
export function SuggestLeaf({
  open,
  onClose,
  quote,
  onClearQuote,
  article,
  version,
  send,
}: {
  open: boolean
  onClose: () => void
  quote: string
  onClearQuote: () => void
  article: string
  version: string
  send: SendSuggestion
}) {
  const [errors, setErrors] = useState<Partial<Record<SuggestionField, SuggestionError>>>({})
  const [status, setStatus] = useState<Status>('editing')
  const form = useRef<HTMLFormElement>(null)
  const id = useId()

  const close = () => {
    onClose()
    // A sent suggestion leaves a fresh form for the next one.
    if (status === 'sent') {
      setStatus('editing')
      onClearQuote()
    }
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
    setStatus('sending')
    try {
      await send({
        article,
        version,
        name: value.name.trim(),
        email: value.email.trim(),
        suggestion: value.suggestion.trim(),
        quote: quote.trim(),
      })
      form.current?.reset()
      setStatus('sent')
    } catch {
      setStatus('failed')
    }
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
        <p role="status" className="mk-suggest__sent">
          {t.sent}
        </p>
      ) : (
        <form ref={form} noValidate onSubmit={onSubmit} className="mk-suggest">
          <p className="mk-suggest__intro">{t.suggestIntro}</p>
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
          {field('suggestion', t.suggestion, t.suggestionHint)}
          <div className="mk-suggest__foot">
            <p role="status" className="mk-leaf__status">
              {status === 'failed' ? t.sendFailed : ''}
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
      )}
    </Leaf>
  )
}

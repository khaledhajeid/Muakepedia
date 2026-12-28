/*
 * Readers' feedback on an article (docs/PLAN.md §5.1 item 2, §6 item 5; Doc 2 §9.1, §14.2):
 * a suggested edit, a report of an error, or a complaint about the article.
 *
 * The leaf (P3-06) and the endpoint (P4-01, src/feedback) share the kinds, the limits and the
 * check below; the endpoint checks again with its own schema. The leaf is offered only when
 * the endpoint can take it (Turnstile configured, src/feedback/config.ts). The inbox is P4-02.
 */

import { CONTACT_EMAIL } from './contact'

/** Suggested edit, error report (Doc 2 §9.1), complaint (§14.2). */
export const FEEDBACK_KINDS = ['suggestion', 'correction', 'complaint'] as const
export type FeedbackKind = (typeof FEEDBACK_KINDS)[number]

/** The action Turnstile's widget is rendered with and the endpoint expects back. */
export const TURNSTILE_ACTION = 'feedback'

export const isFeedbackKind = (value: unknown): value is FeedbackKind =>
  FEEDBACK_KINDS.includes(value as FeedbackKind)

export const SUGGESTION_LIMITS = {
  name: 120,
  email: 254,
  suggestion: 5000,
  quote: 1000,
} as const

export type Suggestion = {
  kind: FeedbackKind
  /** The article's code and the version read, so the editor sees the text the reader saw. */
  article: string
  version: string
  name: string
  email: string
  suggestion: string
  /** The passage the reader selected, if any. */
  quote: string
}

export type SuggestionField = 'name' | 'email' | 'suggestion' | 'quote'
export type SuggestionError = 'required' | 'email' | 'long'

// The contact form's shape (one @, a dot in the domain, nothing that lets one address pass for
// several in a header): the outcome of a message is emailed back to it (P4-06).
export const EMAIL = CONTACT_EMAIL

/** What is wrong with a suggestion, field by field; empty when it can be sent. */
export function checkSuggestion(
  s: Pick<Suggestion, SuggestionField>,
): Partial<Record<SuggestionField, SuggestionError>> {
  const errors: Partial<Record<SuggestionField, SuggestionError>> = {}
  for (const field of ['name', 'email', 'suggestion'] as const) {
    if (!s[field].trim()) errors[field] = 'required'
  }
  if (!errors.email && !EMAIL.test(s.email.trim())) errors.email = 'email'
  for (const field of ['name', 'email', 'suggestion', 'quote'] as const) {
    if (!errors[field] && s[field].trim().length > SUGGESTION_LIMITS[field]) errors[field] = 'long'
  }
  return errors
}

/**
 * Why the endpoint turned a message away: it fails the check (`invalid`, only when the form
 * was bypassed), the anti-bot check failed or expired (`verify`), too many from this address
 * (`limited`), or the article or the service is not there (`unavailable`).
 */
export type SendRefusal = 'invalid' | 'verify' | 'limited' | 'unavailable'
export type SendResult = { ok: true } | { ok: false; reason: SendRefusal }

/** Sends feedback with the Turnstile token; a server action (src/feedback/action.ts). */
export type SendSuggestion = (s: Suggestion & { token: string }) => Promise<SendResult>

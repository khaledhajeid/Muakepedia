/*
 * Readers' suggestions on an article (docs/PLAN.md §5.1 item 2, §6 item 5; Doc 2 §9.1).
 *
 * P3-06 builds the suggest-edit leaf; the endpoint that receives a suggestion (validation,
 * Turnstile, rate limit, routing to the subtree's editors) is P4-01 and the inbox P4-02.
 * Until then the button stays off the page, so no form is offered that cannot be sent.
 * P4-01 turns `SUGGESTIONS_OPEN` on and passes its sender to the action bar; the limits and
 * the check below are shared by the form and that endpoint.
 */
export const SUGGESTIONS_OPEN = false

export const SUGGESTION_LIMITS = {
  name: 120,
  email: 254,
  suggestion: 5000,
  quote: 1000,
} as const

export type Suggestion = {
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

// One @, something on each side, a dot in the domain; the address is confirmed by use.
const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/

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

/** Sends a suggestion; resolves when it was received (P4-01 provides it). */
export type SendSuggestion = (s: Suggestion) => Promise<void>

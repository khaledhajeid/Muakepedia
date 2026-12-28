import { CONTACT_EMAIL } from './contact'

/*
 * The newsletter (P4-05; docs/PLAN.md §2 item 10): double opt-in. A reader leaves an address
 * (the footer, the home page or the newsletter page); the server sends a link to it, and the
 * address is subscribed only once that link is followed and the reader confirms. Every email
 * carries a link to leave. Broadcasts are sent from Resend to the confirmed contacts.
 *
 * The form is offered only when it can work: Turnstile and Resend both configured
 * (`newsletterSiteKey`, src/feedback/config.ts).
 */

/** The action Turnstile's widget is rendered with and the endpoint expects back. */
export const NEWSLETTER_TURNSTILE_ACTION = 'newsletter'

export const NEWSLETTER_EMAIL_MAX = 254

/** What is wrong with an address; null when it can be sent. */
export function checkNewsletterEmail(email: string): 'required' | 'email' | 'long' | null {
  const value = email.trim()
  if (!value) return 'required'
  if (value.length > NEWSLETTER_EMAIL_MAX) return 'long'
  return CONTACT_EMAIL.test(value) ? null : 'email'
}

export type NewsletterRefusal = 'invalid' | 'verify' | 'limited' | 'unavailable'
/**
 * The same answer whether the address was new, waiting, already subscribed or had left: the
 * form never tells anyone whether an address is on the list.
 */
export type NewsletterResult = { ok: true } | { ok: false; reason: NewsletterRefusal }

export type SubscribeNewsletter = (input: {
  email: string
  token: string
}) => Promise<NewsletterResult>

/** What following a confirmation or unsubscribe link came to. */
export type DecisionResult =
  { ok: true } | { ok: false; reason: 'invalid' | 'expired' | 'unavailable' }

export type NewsletterDecision = (
  state: DecisionResult | null,
  form: FormData,
) => Promise<DecisionResult>

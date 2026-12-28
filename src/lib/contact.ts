/*
 * Writing to the encyclopedia (P3-18, P4-03; docs/PLAN.md §3.6, §6 item 6). A reader writes
 * to the editorial office or, when they agreed to receive messages (`contactable`), to a member
 * of the team. The form names a member by id only; the server looks up the address
 * (`resolveRecipient`, src/lib/contactPage.ts), so no member's email ever reaches a browser.
 *
 * The endpoint (src/contact) checks the message again, with Turnstile and the rate limit from
 * P4-01, keeps it in the contact inbox and answers the sender. The form, and the about page's
 * links to it, are offered only when Turnstile is configured (`contactSiteKey`,
 * src/feedback/config.ts), so no form is offered that cannot be sent.
 */

/** The action Turnstile's widget is rendered with and the endpoint expects back. */
export const CONTACT_TURNSTILE_ACTION = 'contact'

/** The recipient value of the editorial office; a member is their id. */
export const OFFICE = 'office'

export const CONTACT_LIMITS = {
  name: 120,
  email: 254,
  subject: 200,
  message: 5000,
} as const

export type ContactMessage = {
  /** `OFFICE`, or the id of a member who agreed to messages, as a string. */
  to: string
  name: string
  email: string
  subject: string
  message: string
}

export type ContactField = keyof ContactMessage
export type ContactError = 'required' | 'email' | 'long' | 'recipient'

// Payload's own rule for `email` fields (payload/dist/fields/validations.js), so nothing passes
// here that saving then refuses: no quotes, spaces, '..', commas or angle brackets, so one
// address can never pass for several in a header (the member's reply goes back to it), and an
// ASCII domain with a TLD of two letters or more.
export const CONTACT_EMAIL =
  /^(?!.*\.\.)[\w!#$%&'*+/=?^`{|}~-](?:[\w!#$%&'*+/=?^`{|}~.-]*[\w!#$%&'*+/=?^`{|}~-])?@[a-z0-9](?:[a-z0-9-]*[a-z0-9])?(?:\.[a-z0-9](?:[a-z0-9-]*[a-z0-9])?)*\.[a-z]{2,}$/i

/** Whether `to` has the shape of a recipient: the office or a positive integer id. */
export const isRecipientValue = (to: string) => to === OFFICE || /^[1-9][0-9]{0,8}$/.test(to)

/** What is wrong with a message, field by field; empty when it can be sent. */
export function checkContact(m: ContactMessage): Partial<Record<ContactField, ContactError>> {
  const errors: Partial<Record<ContactField, ContactError>> = {}
  if (!isRecipientValue(m.to.trim())) errors.to = 'recipient'
  for (const field of ['name', 'email', 'subject', 'message'] as const) {
    if (!m[field].trim()) errors[field] = 'required'
    else if (m[field].trim().length > CONTACT_LIMITS[field]) errors[field] = 'long'
  }
  if (!errors.email && !CONTACT_EMAIL.test(m.email.trim())) errors.email = 'email'
  return errors
}

export type ContactRefusal = 'invalid' | 'verify' | 'limited' | 'unavailable' | 'recipient'
export type ContactResult = { ok: true } | { ok: false; reason: ContactRefusal }

/** Sends a message with its Turnstile token; never throws on a refusal, it names it. */
export type SendContact = (m: ContactMessage & { token: string }) => Promise<ContactResult>

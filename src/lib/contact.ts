/*
 * Writing to the encyclopedia (P3-18; docs/PLAN.md §3.6, §6 item 6). A reader writes to
 * the editorial office or, when they agreed to receive messages (`contactable`), to a member
 * of the team. The form names a member by id only; the server looks up the address
 * (`resolveRecipient`, src/lib/contactPage.ts), so no member's email ever reaches a browser.
 *
 * P3-18 builds the page and the form; the endpoint that receives a message (inbox, auto-reply)
 * is P4-03, with Turnstile and the rate limit from P4-01. Until then the form stays off the
 * page, and so do the about page's links to it, so no form is offered that cannot be sent.
 * P4-03 turns `CONTACT_OPEN` on and passes its sender to the page.
 */
export const CONTACT_OPEN = false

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

const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/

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
  if (!errors.email && !EMAIL.test(m.email.trim())) errors.email = 'email'
  return errors
}

/** Sends a message; resolves when it was received (P4-03 provides it). */
export type SendContact = (m: ContactMessage) => Promise<void>

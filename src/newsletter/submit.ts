import type { Payload, Where } from 'payload'
import { z } from 'zod'

import { NEWSLETTER_SLUG } from '@/collections/NewsletterSubscribers'
import { type Mailer, mailer, trySend } from '@/email/send'
import { turnstileKeys } from '@/feedback/config'
import { ipKey, overLimit } from '@/feedback/rateLimit'
import { TOKEN_MAX, verifyTurnstile } from '@/feedback/turnstile'
import { CONTACT_EMAIL } from '@/lib/contact'
import {
  type DecisionResult,
  NEWSLETTER_EMAIL_MAX,
  NEWSLETTER_TURNSTILE_ACTION,
  type NewsletterRefusal,
  type NewsletterResult,
} from '@/lib/newsletter'
import type { NewsletterSubscriber } from '@/payload-types'

import { confirmMail, welcomeMail } from './mail'
import { type ContactsClient, resendContacts } from './resend'
import { CONFIRM_TTL_MS, checkToken, makeToken, tokenId } from './tokens'

/*
 * The newsletter's endpoints (P4-05): double opt-in.
 *
 * Subscribing checks the address, the rate limit and the Turnstile token (as the feedback and
 * contact endpoints), then emails a confirmation link to the address. The answer is the same
 * whatever the address's standing, so the form tells nobody who is on the list; an address
 * already subscribed gets no email, and one asked for again within `RESEND_AFTER_MS` (a day)
 * gets no second one, so the form cannot be used to flood an inbox. Nothing anyone types reaches the
 * email but the address itself.
 *
 * Confirming and leaving follow the links in those emails (src/newsletter/tokens.ts), each a
 * button on the newsletter page, never a bare visit: mail scanners open links. Confirming
 * subscribes the address here and at Resend and sends the welcome with the link to leave;
 * leaving marks it unsubscribed in both. None of them throws: the reader gets a reason, the log
 * the error.
 */

/**
 * A second confirmation to the same address no sooner than this. Repeats for one address keep
 * to one row, so the rate limit by sender never counts them: this hold is what keeps the form
 * from flooding a stranger's inbox, at most one email a day (as the contact auto-reply).
 */
export const RESEND_AFTER_MS = 24 * 60 * 60_000

export type NewsletterDeps = {
  payload: Payload
  ip?: string | null
  now?: Date
  /** Replaces the call to Cloudflare in tests. */
  verify?: (token: string, ip: string | null) => Promise<boolean>
  /** Sends an email; by default Payload's adapter (Resend), or none when it is not configured. */
  mail?: Mailer | null
  /** The list at Resend; by default the REST client, or none without a key. */
  contacts?: ContactsClient | null
}

const input = z.object({
  email: z
    .string()
    .trim()
    .max(NEWSLETTER_EMAIL_MAX)
    .regex(CONTACT_EMAIL)
    .transform((e) => e.toLowerCase()),
  token: z.string().min(1).max(TOKEN_MAX),
})

const local = { overrideAccess: true, depth: 0 } as const
/** A date as the token binds it: milliseconds, whatever the database's spelling. */
const stamp = (date: string | null | undefined) => String(date ? Date.parse(date) : 0)

const refuse = (reason: NewsletterRefusal): NewsletterResult => ({ ok: false, reason })

async function findByEmail(payload: Payload, email: string) {
  const { docs } = await payload.find({
    collection: NEWSLETTER_SLUG,
    ...local,
    where: { email: { equals: email } },
    limit: 1,
  })
  return (docs[0] as NewsletterSubscriber | undefined) ?? null
}

async function findById(payload: Payload, id: number) {
  const { docs } = await payload.find({
    collection: NEWSLETTER_SLUG,
    ...local,
    where: { id: { equals: id } },
    limit: 1,
  })
  return (docs[0] as NewsletterSubscriber | undefined) ?? null
}

/**
 * Clears waiting addresses whose link has expired: an address nobody confirmed is not kept.
 * One that never reached Resend is deleted; one that was subscribed before and asked again
 * (still a contact at Resend, marked unsubscribed) goes back to unsubscribed, so its record
 * stays, and erasing it from the admin still removes it at Resend.
 */
async function pruneExpired(payload: Payload, now: Date) {
  const expired: Where[] = [
    { status: { equals: 'pending' } },
    { requestedAt: { less_than: new Date(now.getTime() - CONFIRM_TTL_MS).toISOString() } },
  ]
  try {
    await payload.update({
      collection: NEWSLETTER_SLUG,
      ...local,
      where: { and: [...expired, { confirmedAt: { exists: true } }] },
      data: { status: 'unsubscribed' },
    })
    await payload.delete({
      collection: NEWSLETTER_SLUG,
      ...local,
      context: { newsletterPrune: true },
      where: { and: [...expired, { confirmedAt: { exists: false } }] },
    })
  } catch (err) {
    payload.logger.error({ err, msg: 'newsletter: could not prune' })
  }
}

const contactsOf = (deps: NewsletterDeps) =>
  deps.contacts === undefined ? resendContacts() : deps.contacts

/** Brings Resend in line with a subscriber; the time it did, or null. */
async function syncContact(
  payload: Payload,
  contacts: ContactsClient | null,
  doc: Pick<NewsletterSubscriber, 'id' | 'email'>,
  subscribed: boolean,
): Promise<string | null> {
  if (!contacts) return null
  try {
    const ok = subscribed
      ? await contacts.subscribe(doc.email)
      : await contacts.unsubscribe(doc.email)
    if (ok) return new Date().toISOString()
  } catch (err) {
    payload.logger.error({ err, id: doc.id, msg: 'newsletter: Resend contact not updated' })
    return null
  }
  payload.logger.error({ id: doc.id, msg: 'newsletter: Resend refused the contact update' })
  return null
}

export async function subscribe(raw: unknown, deps: NewsletterDeps): Promise<NewsletterResult> {
  const { payload, ip = null, now = new Date() } = deps
  const keys = turnstileKeys()
  const secret = process.env.PAYLOAD_SECRET
  const send = deps.mail === undefined ? mailer(payload) : deps.mail
  if (!keys || !secret || !send) return refuse('unavailable')

  const parsed = input.safeParse(raw)
  if (!parsed.success) return refuse('invalid')
  const { email, token } = parsed.data

  try {
    const key = ipKey(ip, secret)
    if (await overLimit(payload, key, now, NEWSLETTER_SLUG)) return refuse('limited')

    const verify =
      deps.verify ??
      ((t: string, from: string | null) =>
        verifyTurnstile(t, { secret: keys.secret, ip: from, action: NEWSLETTER_TURNSTILE_ACTION }))
    if (!(await verify(token, ip))) return refuse('verify')

    await pruneExpired(payload, now)
    const seen = { receivedAt: now.toISOString(), ipKey: key }
    const existing = await findByEmail(payload, email)

    if (existing?.status === 'subscribed') {
      // Already on the list: nothing to send. Catch up with Resend if it missed the address.
      const syncedAt = existing.syncedAt
        ? existing.syncedAt
        : await syncContact(payload, contactsOf(deps), existing, true)
      await payload.update({
        collection: NEWSLETTER_SLUG,
        id: existing.id,
        ...local,
        data: { ...seen, syncedAt },
      })
      return { ok: true }
    }
    if (
      existing?.status === 'pending' &&
      now.getTime() - Date.parse(existing.requestedAt) < RESEND_AFTER_MS
    ) {
      await payload.update({ collection: NEWSLETTER_SLUG, id: existing.id, ...local, data: seen })
      return { ok: true }
    }

    const requestedAt = now.toISOString()
    const doc = existing
      ? ((await payload.update({
          collection: NEWSLETTER_SLUG,
          id: existing.id,
          ...local,
          data: { ...seen, status: 'pending', requestedAt },
        })) as NewsletterSubscriber)
      : ((await payload.create({
          collection: NEWSLETTER_SLUG,
          ...local,
          data: { ...seen, email, status: 'pending', requestedAt },
        })) as NewsletterSubscriber)

    const link = makeToken(secret, 'confirm', doc.id, stamp(doc.requestedAt))
    if (
      await trySend(payload, send, confirmMail(email, link), `newsletter ${doc.id}: confirmation`)
    ) {
      return { ok: true }
    }
    // Not sent: undo the request, so trying again is not held back as a repeat.
    if (existing) {
      await payload.update({
        collection: NEWSLETTER_SLUG,
        id: doc.id,
        ...local,
        data: { status: existing.status, requestedAt: existing.requestedAt },
      })
    } else {
      await payload.delete({
        collection: NEWSLETTER_SLUG,
        id: doc.id,
        ...local,
        context: { newsletterPrune: true },
      })
    }
    return refuse('unavailable')
  } catch (error) {
    payload.logger.error({ err: error, msg: 'newsletter: could not record a request' })
    return refuse('unavailable')
  }
}

export async function confirm(token: unknown, deps: NewsletterDeps): Promise<DecisionResult> {
  const { payload, now = new Date() } = deps
  const secret = process.env.PAYLOAD_SECRET
  if (!secret) return { ok: false, reason: 'unavailable' }
  const id = tokenId(token)
  if (id === null) return { ok: false, reason: 'invalid' }
  try {
    const doc = await findById(payload, id)
    if (!doc || !checkToken(secret, 'confirm', token, id, stamp(doc.requestedAt))) {
      return { ok: false, reason: 'invalid' }
    }
    if (doc.status === 'subscribed') return { ok: true }
    if (doc.status !== 'pending') return { ok: false, reason: 'invalid' }
    if (now.getTime() - Date.parse(doc.requestedAt) > CONFIRM_TTL_MS) {
      return { ok: false, reason: 'expired' }
    }
    await payload.update({
      collection: NEWSLETTER_SLUG,
      id,
      ...local,
      data: { status: 'subscribed', confirmedAt: now.toISOString(), unsubscribedAt: null },
    })
    const syncedAt = await syncContact(payload, contactsOf(deps), doc, true)
    await payload.update({ collection: NEWSLETTER_SLUG, id, ...local, data: { syncedAt } })

    const send = deps.mail === undefined ? mailer(payload) : deps.mail
    const leave = makeToken(secret, 'unsubscribe', id, doc.email)
    await trySend(payload, send, welcomeMail(doc.email, leave), `newsletter ${id}: welcome`)
    return { ok: true }
  } catch (error) {
    payload.logger.error({ err: error, msg: 'newsletter: could not confirm' })
    return { ok: false, reason: 'unavailable' }
  }
}

export async function unsubscribe(token: unknown, deps: NewsletterDeps): Promise<DecisionResult> {
  const { payload, now = new Date() } = deps
  const secret = process.env.PAYLOAD_SECRET
  if (!secret) return { ok: false, reason: 'unavailable' }
  const id = tokenId(token)
  if (id === null) return { ok: false, reason: 'invalid' }
  try {
    const doc = await findById(payload, id)
    if (!doc || !checkToken(secret, 'unsubscribe', token, id, doc.email)) {
      return { ok: false, reason: 'invalid' }
    }
    if (doc.status === 'unsubscribed') return { ok: true }
    await payload.update({
      collection: NEWSLETTER_SLUG,
      id,
      ...local,
      data: { status: 'unsubscribed', unsubscribedAt: now.toISOString() },
    })
    const syncedAt = await syncContact(payload, contactsOf(deps), doc, false)
    await payload.update({ collection: NEWSLETTER_SLUG, id, ...local, data: { syncedAt } })
    return { ok: true }
  } catch (error) {
    payload.logger.error({ err: error, msg: 'newsletter: could not unsubscribe' })
    return { ok: false, reason: 'unavailable' }
  }
}

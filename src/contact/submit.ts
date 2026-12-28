import type { Payload } from 'payload'

import { superAdmins } from '@/email/recipients'
import { type Mail, type Mailer, mailer, trySend } from '@/email/send'
import { turnstileKeys } from '@/feedback/config'
import { ipKey, overLimit } from '@/feedback/rateLimit'
import { verifyTurnstile } from '@/feedback/turnstile'
import { CONTACT_TURNSTILE_ACTION, type ContactRefusal, type ContactResult } from '@/lib/contact'
import { resolveRecipient } from '@/lib/contactPage'

import { autoReply, toMember, toOffice } from './mail'
import { contactInput } from './schema'

/*
 * The contact endpoint (P4-03; docs/PLAN.md §3.6, §6 item 6): checks the message, the rate
 * limit and the Turnstile token, in that order (as the feedback endpoint, P4-01), finds where it
 * goes (the office, or a member still listed and still agreeing to messages), keeps it in the
 * contact inbox, dated by the server, then sends it on to the member (or tells the Super Admins
 * of a message to the office) and answers the sender, once a day at most for one address.
 * An email that fails does not lose the message: it stays in the inbox, and the record says
 * which emails went. Never throws: the reader gets a reason, the log the error.
 */

export type ContactDeps = {
  payload: Payload
  ip: string | null
  now?: Date
  /** Replaces the call to Cloudflare in tests. */
  verify?: (token: string, ip: string | null) => Promise<boolean>
  /** Sends an email; by default Payload's adapter (Resend), or none when it is not configured. */
  mail?: Mailer | null
}

const refuse = (reason: ContactRefusal): ContactResult => ({ ok: false, reason })

/** One auto-reply to an address in this long, however many messages name it (P4-06). */
export const AUTO_REPLY_WINDOW_MS = 24 * 60 * 60_000

/**
 * Whether `email` was answered within the window. The auto-reply goes to whatever address the
 * form was given, so without this the form could be used to fill a stranger's inbox.
 */
async function repliedRecently(payload: Payload, email: string, id: number, now: Date) {
  const { totalDocs } = await payload.count({
    collection: 'contact-messages',
    overrideAccess: true,
    where: {
      and: [
        { email: { equals: email } },
        { id: { not_equals: id } },
        {
          repliedAt: { greater_than: new Date(now.getTime() - AUTO_REPLY_WINDOW_MS).toISOString() },
        },
      ],
    },
  })
  return totalDocs > 0
}

export async function submitContact(input: unknown, deps: ContactDeps): Promise<ContactResult> {
  const { payload, ip, now = new Date() } = deps
  const keys = turnstileKeys()
  const secret = process.env.PAYLOAD_SECRET
  if (!keys || !secret) return refuse('unavailable')

  const parsed = contactInput.safeParse(input)
  if (!parsed.success) return refuse('invalid')
  const { token, to, ...message } = parsed.data

  let id: number
  let mails: { member: Mail | null; reply: Mail | null }
  try {
    const key = ipKey(ip, secret)
    if (await overLimit(payload, key, now, 'contact-messages')) return refuse('limited')

    const verify =
      deps.verify ??
      ((t: string, from: string | null) =>
        verifyTurnstile(t, { secret: keys.secret, ip: from, action: CONTACT_TURNSTILE_ACTION }))
    if (!(await verify(token, ip))) return refuse('verify')

    const recipient = await resolveRecipient(payload, to)
    if (!recipient) return refuse('recipient')

    const doc = await payload.create({
      collection: 'contact-messages',
      overrideAccess: true,
      data: {
        recipient: recipient.kind,
        member: recipient.kind === 'member' ? recipient.id : null,
        memberName: recipient.kind === 'member' ? recipient.name : null,
        name: message.name,
        email: message.email,
        subject: message.subject,
        message: message.message,
        ipKey: key,
        receivedAt: now.toISOString(),
        status: 'new',
      },
    })
    id = doc.id
    mails = {
      member: recipient.kind === 'member' ? toMember(recipient, message, id) : null,
      reply: (await repliedRecently(payload, message.email, id, now))
        ? null
        : autoReply(message.email, id),
    }
  } catch (error) {
    payload.logger.error({ err: error }, 'contact: could not record a message')
    return refuse('unavailable')
  }

  // The message is kept; from here on a failure is logged and recorded, never the reader's.
  const send = deps.mail === undefined ? mailer(payload) : deps.mail
  if (!send) return { ok: true }
  const sentAt = async (m: Mail | null, what: string) =>
    m && (await trySend(payload, send, m, `contact ${id}: ${what}`))
      ? new Date().toISOString()
      : null
  const deliveredAt = await sentAt(mails.member, 'message to the member')
  const repliedAt = await sentAt(mails.reply, 'auto-reply')
  if (deliveredAt || repliedAt) {
    await payload
      .update({
        collection: 'contact-messages',
        id,
        overrideAccess: true,
        context: { contactMail: true },
        data: { deliveredAt, repliedAt },
      })
      .catch((error) =>
        payload.logger.error({ err: error, id }, 'contact: could not record the emails'),
      )
  }
  if (!mails.member) {
    const admins = await superAdmins(payload).catch(() => [])
    for (const admin of admins) {
      await trySend(payload, send, toOffice(admin, id), `contact ${id}: notice to the office`)
    }
  }
  return { ok: true }
}

import { adminURL } from '@/email/site'
import type { Mail } from '@/email/send'
import { renderEmail } from '@/email/template'
import { ar } from '@/i18n/ar'

/*
 * The emails the contact endpoint sends (P4-03), in the house template (P4-04, src/email).
 *
 * - The auto-reply to the sender: fixed words and the message's number, nothing the sender
 *   wrote, so the form cannot be used to send someone else text of one's choosing.
 * - The message to a team member who agreed to messages: what the reader wrote, with the reply
 *   going straight to the reader (`replyTo`); the member's address is never shown to them.
 * - A notice to the Super Admins of a message to the editorial office: its number and a link
 *   to it in the admin, nothing the sender wrote (it is read in the admin, past 2FA).
 */

const t = ar.contactMessages.mail

export type { Mail }

export function autoReply(to: string, reference: number): Mail {
  return {
    to,
    subject: t.replySubject,
    ...renderEmail({
      preview: t.replyBody,
      greeting: t.replyGreeting,
      body: [t.replyBody],
      fields: [{ label: t.reference, value: String(reference), latin: true }],
      footer: t.replyNote,
    }),
  }
}

export function toMember(
  member: { email: string; name: string },
  message: { name: string; email: string; subject: string; message: string },
  reference: number,
): Mail {
  return {
    to: member.email,
    replyTo: message.email,
    subject: t.memberSubject(message.subject),
    ...renderEmail({
      preview: t.memberIntro,
      greeting: t.memberGreeting(member.name),
      body: [t.memberIntro],
      fields: [
        { label: t.from, value: message.name },
        { label: t.fromEmail, value: message.email, latin: true },
        { label: t.subject, value: message.subject },
      ],
      quote: { label: t.message, text: message.message },
      footer: t.memberNote(reference),
    }),
  }
}

export function toOffice(admin: { email: string; name?: string | null }, reference: number): Mail {
  return {
    to: admin.email,
    subject: t.officeSubject(reference),
    ...renderEmail({
      preview: t.officeBody,
      greeting: admin.name ? t.memberGreeting(admin.name) : t.replyGreeting,
      body: [t.officeBody],
      fields: [{ label: t.reference, value: String(reference), latin: true }],
      action: { label: t.officeAction, url: adminURL(`collections/contact-messages/${reference}`) },
      footer: t.officeFooter,
    }),
  }
}

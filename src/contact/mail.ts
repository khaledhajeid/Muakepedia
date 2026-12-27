import { ar } from '@/i18n/ar'

/*
 * The two emails the contact endpoint sends (P4-03); P4-04 gives them the house templates.
 *
 * - The auto-reply to the sender: fixed words and the message's number, nothing the sender
 *   wrote, so the form cannot be used to send someone else text of one's choosing.
 * - The message to a team member who agreed to messages: what the reader wrote, with the reply
 *   going straight to the reader (`replyTo`); the member's address is never shown to them.
 *
 * Each in plain text and in right-to-left HTML, every value escaped.
 */

const t = ar.contactMessages.mail

export type Mail = { to: string; subject: string; text: string; html: string; replyTo?: string }

const escape = (s: string) =>
  s.replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`).replace(/\r?\n/g, '<br>')

const html = (paragraphs: string[]) =>
  `<div dir="rtl" lang="ar" style="font-family:Tahoma,Arial,sans-serif;line-height:1.8">${paragraphs
    .map((p) => `<p>${escape(p)}</p>`)
    .join('')}</div>`

export function autoReply(to: string, reference: number): Mail {
  const paragraphs = [t.replyGreeting, t.replyBody, t.replyReference(reference), t.replyNote]
  return { to, subject: t.replySubject, text: paragraphs.join('\n\n'), html: html(paragraphs) }
}

export function toMember(
  member: { email: string; name: string },
  message: { name: string; email: string; subject: string; message: string },
  reference: number,
): Mail {
  const paragraphs = [
    t.memberGreeting(member.name),
    t.memberIntro,
    `${t.from}: ${message.name} (${message.email})`,
    `${t.subject}: ${message.subject}`,
    message.message,
    t.memberNote(reference),
  ]
  return {
    to: member.email,
    replyTo: message.email,
    subject: t.memberSubject(message.subject),
    text: paragraphs.join('\n\n'),
    html: html(paragraphs),
  }
}

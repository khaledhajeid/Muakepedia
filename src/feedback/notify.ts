import type { Payload } from 'payload'

import type { Recipient } from '@/email/recipients'
import { activeUsers, superAdmins } from '@/email/recipients'
import type { Mail } from '@/email/send'
import { adminURL, articleCodeURL } from '@/email/site'
import { renderEmail } from '@/email/template'
import { ar } from '@/i18n/ar'
import type { FeedbackKind } from '@/lib/feedback'

import type { FeedbackOutcome } from './inbox'

/*
 * The feedback emails (P4-04; Doc 2 §9.1, §14.2), in the house template (src/email).
 *
 * - On arrival, a notice to whoever the message went to: the scope's editors, or the Super
 *   Admins for a complaint or a message no editor's scope holds. The kind, the article and a
 *   link to the message in the admin; nothing the reader wrote, which is read past 2FA.
 * - On closing, the sender told the outcome: the outcome, the reply staff wrote and a link to
 *   the article. Nothing the sender wrote goes back out, so the form cannot be used to send
 *   someone else text of one's choosing; the greeting names nobody for the same reason.
 */

const t = ar.feedback.mail
const kinds = ar.feedback.kinds

export type FeedbackArticleRef = { code: string; title?: string | null }

const titleOf = (a: FeedbackArticleRef) => a.title || a.code

/** Who hears of a new message: its routed editors, else the Super Admins. */
export async function arrivalRecipients(
  payload: Payload,
  kind: FeedbackKind,
  routedEditors: readonly number[],
): Promise<{ to: Recipient[]; asAdmin: boolean }> {
  const editors = kind === 'complaint' ? [] : await activeUsers(payload, routedEditors)
  if (editors.length) return { to: editors, asAdmin: false }
  return { to: await superAdmins(payload), asAdmin: true }
}

export function arrivalNotice(
  recipient: Recipient,
  message: { id: number; kind: FeedbackKind },
  article: FeedbackArticleRef,
  asAdmin: boolean,
): Mail {
  const title = titleOf(article)
  return {
    to: recipient.email,
    subject: t.arrivalSubject(kinds[message.kind], title),
    ...renderEmail({
      preview: t.arrivalBody(title),
      greeting: recipient.name ? `${ar.email.hello} ${recipient.name}،` : `${ar.email.hello}،`,
      body: [t.arrivalBody(title), message.kind === 'complaint' ? t.complaintNote : t.arrivalNote],
      fields: [
        { label: ar.feedback.kind, value: kinds[message.kind] },
        { label: ar.feedback.article, value: title },
        { label: ar.feedback.articleCode, value: article.code, latin: true },
      ],
      action: { label: t.arrivalAction, url: adminURL(`collections/feedback/${message.id}`) },
      footer: asAdmin ? t.arrivalFooterAdmin : t.arrivalFooterEditor,
    }),
  }
}

export function outcomeNotice(
  to: string,
  message: { id: number; kind: FeedbackKind; outcome: FeedbackOutcome; reply: string },
  article: FeedbackArticleRef,
): Mail {
  const title = titleOf(article)
  return {
    to,
    subject: t.outcomeSubject(title),
    ...renderEmail({
      preview: t.outcomeBody(title),
      greeting: `${ar.email.hello}،`,
      body: [t.outcomeBody(title)],
      fields: [
        { label: ar.feedback.kind, value: kinds[message.kind] },
        { label: ar.feedback.outcome, value: ar.feedback.outcomes[message.outcome] },
        { label: t.reference, value: String(message.id), latin: true },
      ],
      quote: { label: t.outcomeReply, text: message.reply },
      action: { label: t.outcomeAction, url: articleCodeURL(article.code) },
      footer: t.outcomeFooter,
    }),
  }
}

import type { Mail } from '@/email/send'
import { siteURL } from '@/email/site'
import { renderEmail } from '@/email/template'
import { ar } from '@/i18n/ar'
import { NEWSLETTER_PATH } from '@/components/site/nav'

/*
 * The newsletter's own emails (P4-05), in the house template (P4-04). Fixed words and the
 * site's own links only: nothing a visitor typed reaches the address they typed, so the form
 * cannot send anyone words of a stranger's choosing.
 *
 * - The confirmation: the link that subscribes the address, how long it lasts, and that
 *   nothing more comes if it is ignored.
 * - The welcome, once confirmed: what to expect and the link to leave.
 */

const t = ar.newsletter.mail

/** The newsletter page with a token for `key` (`confirm` or `unsubscribe`). */
export const newsletterURL = (key: 'confirm' | 'unsubscribe', token: string): string =>
  `${siteURL()}${encodeURI(NEWSLETTER_PATH)}?${key}=${encodeURIComponent(token)}`

export function confirmMail(to: string, token: string): Mail {
  return {
    to,
    subject: t.confirmSubject,
    ...renderEmail({
      preview: t.confirmPreview,
      greeting: t.greeting,
      body: [t.confirmBody],
      action: { label: t.confirmAction, url: newsletterURL('confirm', token) },
      footer: t.confirmFooter,
    }),
  }
}

export function welcomeMail(to: string, token: string): Mail {
  return {
    to,
    subject: t.welcomeSubject,
    ...renderEmail({
      preview: t.welcomeBody,
      greeting: t.greeting,
      body: [t.welcomeBody],
      action: { label: t.unsubscribeAction, url: newsletterURL('unsubscribe', token) },
      footer: t.welcomeFooter,
    }),
  }
}

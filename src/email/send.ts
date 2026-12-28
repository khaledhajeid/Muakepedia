import type { Payload } from 'payload'

/*
 * Sending (P4-04). Resend is the adapter when `RESEND_API_KEY` is set (src/payload.config.ts);
 * without it Payload only logs each email. The notices that record what went (the contact
 * emails' dates, the date a feedback sender was told) send only with Resend configured, so
 * nothing is recorded as sent that never left; and a failed email is logged, never thrown, so
 * it never undoes what the email was about.
 */

export type Mail = { to: string; subject: string; html: string; text: string; replyTo?: string }

export type Mailer = (mail: Mail) => Promise<unknown>

export const emailConfigured = (): boolean => Boolean(process.env.RESEND_API_KEY)

/** Payload's sender when Resend is configured, otherwise none. */
export const mailer = (payload: Payload): Mailer | null =>
  emailConfigured() ? (mail) => payload.sendEmail(mail) : null

/**
 * Sends `mail` with `send`; true when it went. A failure is logged under `what` (never the
 * address) and answered false.
 */
export async function trySend(
  payload: Payload,
  send: Mailer | null,
  mail: Mail,
  what: string,
): Promise<boolean> {
  if (!send) return false
  try {
    await send(mail)
    return true
  } catch (err) {
    payload.logger.error({ err, msg: `${what}: email not sent` })
    return false
  }
}

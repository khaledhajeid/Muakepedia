import type { Payload } from 'payload'

import { type Mailer, mailer, trySend } from '@/email/send'
import type { SendResult } from '@/lib/feedback'

import { turnstileKeys } from './config'
import { ipKey, overLimit } from './rateLimit'
import { findPublicArticle, scopeEditors } from './routing'
import { arrivalNotice, arrivalRecipients } from './notify'
import { feedbackInput } from './schema'
import { verifyTurnstile } from './turnstile'

/*
 * The feedback endpoint (P4-01; Doc 2 §9.1, §14.2): checks the message, the rate limit and the
 * Turnstile token, in that order (the cheap checks first, and a token is spent only on a message
 * that can be kept), finds the public article, routes the message and records it, dated by the
 * server, then tells those it went to by email (P4-04). Never throws: the reader gets a reason,
 * the log the error.
 */

export type SubmitDeps = {
  payload: Payload
  ip: string | null
  now?: Date
  /** Replaces the call to Cloudflare in tests. */
  verify?: (token: string, ip: string | null) => Promise<boolean>
  /** Sends an email; by default Payload's adapter (Resend), or none when it is not configured. */
  mail?: Mailer | null
}

const refuse = (reason: Extract<SendResult, { ok: false }>['reason']): SendResult => ({
  ok: false,
  reason,
})

export async function submitFeedback(input: unknown, deps: SubmitDeps): Promise<SendResult> {
  const { payload, ip, now = new Date() } = deps
  const keys = turnstileKeys()
  const secret = process.env.PAYLOAD_SECRET
  if (!keys || !secret) return refuse('unavailable')

  const parsed = feedbackInput.safeParse(input)
  if (!parsed.success) return refuse('invalid')
  const { token, ...message } = parsed.data

  try {
    const key = ipKey(ip, secret)
    if (await overLimit(payload, key, now)) return refuse('limited')

    const verify =
      deps.verify ??
      ((t: string, from: string | null) => verifyTurnstile(t, { secret: keys.secret, ip: from }))
    if (!(await verify(token, ip))) return refuse('verify')

    const article = await findPublicArticle(payload, message.article)
    if (!article) return refuse('unavailable')
    const routedEditors =
      message.kind === 'complaint' ? [] : await scopeEditors(payload, article.path)

    const doc = await payload.create({
      collection: 'feedback',
      overrideAccess: true,
      data: {
        kind: message.kind,
        article: article.id,
        articleCode: message.article,
        version: message.version || null,
        quote: message.quote || null,
        message: message.suggestion,
        name: message.name,
        email: message.email,
        routedEditors,
        ipKey: key,
        receivedAt: now.toISOString(),
        status: 'new',
      },
    })
    // Kept; telling staff of it is a courtesy that never fails the reader.
    const send = deps.mail === undefined ? mailer(payload) : deps.mail
    if (send) {
      const { to, asAdmin } = await arrivalRecipients(payload, message.kind, routedEditors).catch(
        (err) => {
          payload.logger.error({ err, msg: `feedback ${doc.id}: no one to tell` })
          return { to: [], asAdmin: true }
        },
      )
      const ref = { code: message.article, title: article.title }
      for (const recipient of to) {
        await trySend(
          payload,
          send,
          arrivalNotice(recipient, { id: doc.id, kind: message.kind }, ref, asAdmin),
          `feedback ${doc.id}: notice`,
        )
      }
    }
    return { ok: true }
  } catch (error) {
    payload.logger.error({ err: error }, 'feedback: could not record a message')
    return refuse('unavailable')
  }
}

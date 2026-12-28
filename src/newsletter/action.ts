'use server'

import config from '@payload-config'
import { headers } from 'next/headers'
import { getPayload } from 'payload'

import { clientIp } from '@/feedback/rateLimit'
import type { DecisionResult, NewsletterResult } from '@/lib/newsletter'

import { confirm, subscribe, unsubscribe } from './submit'

/*
 * The server actions the newsletter's forms take (P4-05). Input is untrusted: the address and
 * the Turnstile token, or the token from an email's link, from the form's hidden field.
 */

export async function subscribeNewsletter(input: unknown): Promise<NewsletterResult> {
  const payload = await getPayload({ config })
  return subscribe(input, { payload, ip: clientIp(await headers()) })
}

export async function confirmNewsletter(
  _state: DecisionResult | null,
  form: FormData,
): Promise<DecisionResult> {
  return confirm(form.get('token'), { payload: await getPayload({ config }) })
}

export async function unsubscribeNewsletter(
  _state: DecisionResult | null,
  form: FormData,
): Promise<DecisionResult> {
  return unsubscribe(form.get('token'), { payload: await getPayload({ config }) })
}

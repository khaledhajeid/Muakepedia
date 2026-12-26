'use server'

import config from '@payload-config'
import { headers } from 'next/headers'
import { getPayload } from 'payload'

import type { SendResult } from '@/lib/feedback'

import { clientIp } from './rateLimit'
import { submitFeedback } from './submit'

/** The server action article pages hand the suggest leaf (P4-01). Input is untrusted. */
export async function sendFeedback(input: unknown): Promise<SendResult> {
  const payload = await getPayload({ config })
  return submitFeedback(input, { payload, ip: clientIp(await headers()) })
}

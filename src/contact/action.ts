'use server'

import config from '@payload-config'
import { headers } from 'next/headers'
import { getPayload } from 'payload'

import { clientIp } from '@/feedback/rateLimit'
import type { ContactResult } from '@/lib/contact'

import { submitContact } from './submit'

/** The server action the contact page hands its form (P4-03). Input is untrusted. */
export async function sendContact(input: unknown): Promise<ContactResult> {
  const payload = await getPayload({ config })
  return submitContact(input, { payload, ip: clientIp(await headers()) })
}

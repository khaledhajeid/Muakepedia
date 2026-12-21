import config from '@payload-config'
import type { Metadata } from 'next'
import { getPayload } from 'payload'
import { cache } from 'react'

import type { PolicyDocument } from '@/globals/EditorialPolicy'
import { displayVersion } from '@/editorial/versions'
import { ar } from '@/i18n/ar'
import { loadPolicyPage, POLICY_PATHS } from '@/lib/policyPages'

/** One read per request, shared by the page and its metadata. */
export const readPolicy = cache(async (slug: PolicyDocument) =>
  loadPolicyPage(await getPayload({ config }), slug),
)

export async function policyMetadata(slug: PolicyDocument): Promise<Metadata> {
  const page = await readPolicy(slug)
  if (!page) return {}
  return {
    title: page.title,
    description: ar.policyPages.version(displayVersion(page.version.label)) + ` — ${page.title}`,
    alternates: { canonical: POLICY_PATHS[slug] },
  }
}

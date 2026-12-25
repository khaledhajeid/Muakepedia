import { notFound } from 'next/navigation'

import { PolicyDocument } from '@/components/policy/PolicyDocument'
import { POLICY_SLUG } from '@/globals/EditorialPolicy'

import { policyMetadata, readPolicy } from '../policies/document'

import '../article.css'

// Cached, and rebuilt on the next visit after a publish (src/lib/revalidate.ts); hourly at the
// latest.
export const revalidate = 3600

export const generateMetadata = () => policyMetadata(POLICY_SLUG)

/** The editorial and scientific policy (Doc 2), once published (P3-17). */
export default async function EditorialPolicyPage() {
  const page = await readPolicy(POLICY_SLUG)
  if (!page) notFound()
  return <PolicyDocument page={page} />
}

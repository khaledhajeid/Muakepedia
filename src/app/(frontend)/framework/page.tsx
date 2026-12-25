import { notFound } from 'next/navigation'

import { PolicyDocument } from '@/components/policy/PolicyDocument'
import { FRAMEWORK_SLUG } from '@/globals/EditorialPolicy'

import { policyMetadata, readPolicy } from '../policies/document'

import '../article.css'

// Cached, and rebuilt on the next visit after a publish (src/lib/revalidate.ts); hourly at the
// latest.
export const revalidate = 3600

export const generateMetadata = () => policyMetadata(FRAMEWORK_SLUG)

/** The theoretical framework (Doc 1), once published (P3-17). */
export default async function FrameworkPage() {
  const page = await readPolicy(FRAMEWORK_SLUG)
  if (!page) notFound()
  return <PolicyDocument page={page} />
}

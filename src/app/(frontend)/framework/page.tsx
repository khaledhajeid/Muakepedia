import { notFound } from 'next/navigation'

import { PolicyDocument } from '@/components/policy/PolicyDocument'
import { FRAMEWORK_SLUG } from '@/globals/EditorialPolicy'

import { policyMetadata, readPolicy } from '../policies/document'

import '../article.css'

// A new version appears within five minutes until on-demand revalidation lands (P3-20).
export const revalidate = 300

export const generateMetadata = () => policyMetadata(FRAMEWORK_SLUG)

/** The theoretical framework (Doc 1), once published (P3-17). */
export default async function FrameworkPage() {
  const page = await readPolicy(FRAMEWORK_SLUG)
  if (!page) notFound()
  return <PolicyDocument page={page} />
}

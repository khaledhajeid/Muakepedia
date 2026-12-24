import config from '@payload-config'
import type { Metadata } from 'next'
import { notFound, redirect } from 'next/navigation'
import { getPayload } from 'payload'

import { ar } from '@/i18n/ar'
import { resolveArticleCode } from '@/lib/redirects'
import { loadTombstoneByCode } from '@/lib/tombstone'

// Where a code leads changes with the article's slug: resolved on every request.
export const dynamic = 'force-dynamic'

type Params = { params: Promise<{ code: string }> }

export async function generateMetadata({ params }: Params): Promise<Metadata> {
  const tombstone = await loadTombstoneByCode(await getPayload({ config }), (await params).code)
  return tombstone ? { title: ar.errorPages.tombstone.title(tombstone.titleAr) } : {}
}

/**
 * The short, permanent link by code (`/a/MAA-000123`, docs/PLAN.md §7): on to the article's
 * current address, or to the article it was merged into. The code never changes but the
 * slug may, so the redirect is temporary and nothing caches the old destination. A
 * withdrawn article still leads to its address, which shows the notice (P2-20). An archived
 * one with no successor shows its tombstone here.
 */
export default async function ArticleCodePage({ params }: Params) {
  const resolved = await resolveArticleCode(await getPayload({ config }), (await params).code)
  // An archived article with nowhere to go gets its tombstone from not-found.tsx (P3-19).
  if (resolved.kind !== 'redirect') notFound()
  // Location headers are ASCII: the Arabic path is sent percent-encoded.
  redirect(encodeURI(resolved.to))
}

import config from '@payload-config'
import { notFound, redirect } from 'next/navigation'
import { getPayload } from 'payload'

import { resolveArticleCode } from '@/lib/redirects'

// Where a code leads changes with the article's slug: resolved on every request.
export const dynamic = 'force-dynamic'

type Params = { params: Promise<{ code: string }> }

/**
 * The short, permanent link by code (`/a/MAA-000123`, docs/PLAN.md §7): on to the article's
 * current address, or to the article it was merged into. The code never changes but the
 * slug may, so the redirect is temporary and nothing caches the old destination. A
 * withdrawn article still leads to its address, which shows the notice (P2-20).
 */
export default async function ArticleCodePage({ params }: Params) {
  const resolved = await resolveArticleCode(await getPayload({ config }), (await params).code)
  if (resolved.kind !== 'redirect') notFound()
  // Location headers are ASCII: the Arabic path is sent percent-encoded.
  redirect(encodeURI(resolved.to))
}

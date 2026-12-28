import config from '@payload-config'
import { getPayload } from 'payload'

import { siteUrl } from '@/lib/siteUrl'
import { loadFeed } from '@/seo/entries'
import { rssFeed } from '@/seo/rss'
import { absoluteUrl, RSS_PATH } from '@/seo/site'

// Cached, and rebuilt on the next request after a publish (src/lib/revalidate.ts); hourly at
// the latest.
export const revalidate = 3600

/** The feed of newly published articles (P5-01), linked from every page's head and the footer. */
export async function GET() {
  const items = await loadFeed(await getPayload({ config }))
  return new Response(rssFeed({ site: siteUrl(), self: absoluteUrl(RSS_PATH), items }), {
    headers: { 'Content-Type': 'application/rss+xml; charset=utf-8' },
  })
}

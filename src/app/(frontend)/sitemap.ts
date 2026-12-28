import config from '@payload-config'
import type { MetadataRoute } from 'next'
import { getPayload } from 'payload'

import { loadSectionContent } from '@/lib/siteSections'
import { loadSitemap } from '@/seo/entries'

// Cached, and rebuilt on the next request after a publish (src/lib/revalidate.ts); hourly at
// the latest.
export const revalidate = 3600

/** `/sitemap.xml` (P5-01): every public address worth indexing (src/seo/entries.ts). */
export default async function sitemap(): Promise<MetadataRoute.Sitemap> {
  return loadSitemap(await getPayload({ config }), await loadSectionContent())
}

import type { MetadataRoute } from 'next'

import { absoluteUrl } from '@/seo/site'

/**
 * `/robots.txt` (P5-01): the encyclopedia is open to crawlers; the admin, the API and draft
 * previews are not. Pages that stay reachable but out of search (search results, fixed
 * versions, archived entries) say so with their own `noindex`, which a crawler must be let in
 * to read.
 */
export default function robots(): MetadataRoute.Robots {
  return {
    rules: {
      userAgent: '*',
      // Media is served under the API where no bucket is set; link previews fetch it.
      allow: ['/', '/api/media/file/'],
      disallow: ['/admin', '/api/', '/preview/'],
    },
    sitemap: absoluteUrl('/sitemap.xml'),
  }
}

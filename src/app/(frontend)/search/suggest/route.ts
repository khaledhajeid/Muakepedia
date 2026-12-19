import { suggest } from '@/search/query'

/*
 * The masthead's suggestions (P3-13): `GET /search/suggest?q=…` → `{ hits }`, a handful of
 * entries for what the reader is typing. Only public entries are in the index, and only their
 * display fields come back; the Meilisearch key stays on the server.
 */

export async function GET(request: Request) {
  const q = new URL(request.url).searchParams.get('q') ?? ''
  const hits = await suggest(q)
  return Response.json(
    { hits },
    {
      headers: {
        // The same words give the same entries for a minute; the CDN answers repeats.
        'Cache-Control': 'public, max-age=0, s-maxage=60, stale-while-revalidate=300',
        'X-Robots-Tag': 'noindex',
      },
    },
  )
}

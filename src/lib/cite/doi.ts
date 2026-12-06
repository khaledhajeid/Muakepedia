import { crossrefToCsl, type LooseCsl } from './import'

/*
 * DOI lookup for reference import (P2-09). Crossref registers most scholarly DOIs (articles,
 * books, chapters, proceedings); DataCite registers datasets and much grey literature, so a
 * DOI Crossref doesn't know is asked of DataCite. Both are called at fixed addresses with the
 * DOI as one encoded path segment, redirects refused, a short timeout and a size cap.
 *
 * Crossref asks API clients for a contact address to join its "polite" pool
 * (https://www.crossref.org/documentation/retrieve-metadata/rest-api/tips-for-using-the-crossref-rest-api/):
 * set CROSSREF_MAILTO to the project's shared contact address.
 */

const TIMEOUT_MS = 8000
const MAX_BYTES = 2_000_000

export type DoiLookup =
  | { ok: true; item: LooseCsl; source: 'crossref' | 'datacite' }
  | { ok: false; error: 'doiNotFound' | 'doiUnavailable' }

type Fetch = typeof fetch

function userAgent(): string {
  const mailto = process.env.CROSSREF_MAILTO?.trim()
  return `Muakepedia/1.0 (reference import${mailto ? `; mailto:${mailto}` : ''})`
}

async function getJson(
  url: string,
  accept: string,
  fetcher: Fetch,
): Promise<{ status: number; body?: unknown }> {
  const res = await fetcher(url, {
    headers: { Accept: accept, 'User-Agent': userAgent() },
    redirect: 'error',
    signal: AbortSignal.timeout(TIMEOUT_MS),
    cache: 'no-store',
  })
  if (!res.ok) return { status: res.status }
  const length = Number(res.headers.get('content-length') ?? 0)
  if (length > MAX_BYTES) return { status: 502 }
  const text = await res.text()
  if (text.length > MAX_BYTES) return { status: 502 }
  try {
    return { status: res.status, body: JSON.parse(text) }
  } catch {
    return { status: 502 }
  }
}

const isObject = (value: unknown): value is LooseCsl =>
  typeof value === 'object' && value !== null && !Array.isArray(value)

/** Looks a normalized DOI up in Crossref, then DataCite. */
export async function lookupDoi(doi: string, fetcher: Fetch = fetch): Promise<DoiLookup> {
  const id = encodeURIComponent(doi)
  try {
    const crossref = await getJson(
      `https://api.crossref.org/works/${id}`,
      'application/json',
      fetcher,
    )
    const message = isObject(crossref.body) ? crossref.body.message : undefined
    if (crossref.status === 200 && isObject(message)) {
      return { ok: true, item: crossrefToCsl(message), source: 'crossref' }
    }
    if (crossref.status !== 404) return { ok: false, error: 'doiUnavailable' }

    const datacite = await getJson(
      `https://api.datacite.org/dois/${id}`,
      'application/vnd.citationstyles.csl+json',
      fetcher,
    )
    if (datacite.status === 200 && isObject(datacite.body)) {
      return { ok: true, item: datacite.body, source: 'datacite' }
    }
    return { ok: false, error: datacite.status === 404 ? 'doiNotFound' : 'doiUnavailable' }
  } catch {
    return { ok: false, error: 'doiUnavailable' }
  }
}

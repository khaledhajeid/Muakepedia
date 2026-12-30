import { checkableUrl } from './rules'

/*
 * A saved copy of a page that is gone, from the Internet Archive's Wayback Machine
 * (https://archive.org/help/wayback_api.php): the one closest to the day the page was read,
 * since that is what the article cites.
 */

const TIMEOUT_MS = 12_000

/** An address, `null` when there is no copy, `undefined` when the archive didn't say. */
export type ArchiveAnswer = string | null | undefined

export async function findArchivedCopy(
  url: string,
  readOn: string | null | undefined,
  fetcher: typeof fetch = fetch,
): Promise<ArchiveAnswer> {
  const query = new URLSearchParams({ url })
  if (readOn) query.set('timestamp', readOn.slice(0, 10).replaceAll('-', ''))
  try {
    const response = await fetcher(`https://archive.org/wayback/available?${query}`, {
      cache: 'no-store',
      signal: AbortSignal.timeout(TIMEOUT_MS),
    })
    if (!response.ok) return undefined
    const body = (await response.json()) as {
      error?: unknown
      archived_snapshots?: { closest?: { available?: boolean; status?: string; url?: string } }
    }
    // It answers 200 with no copies when its own lookup timed out.
    if (body.error || !body.archived_snapshots) return undefined
    const copy = body.archived_snapshots.closest
    if (!copy?.available || copy.status !== '200') return null
    const address = checkableUrl(copy.url?.replace(/^http:/, 'https:'))
    return address && new URL(address).hostname === 'web.archive.org' ? address : null
  } catch {
    return undefined
  }
}

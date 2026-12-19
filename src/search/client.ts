import { Meilisearch } from 'meilisearch'

import { searchEnv } from './config'

/**
 * A client for queries (P3-13): the search-only key where one is set, else the admin key.
 * Server-side only: the key never reaches the browser.
 */
export function queryClient(): Meilisearch | null {
  const { host, searchKey } = searchEnv()
  if (!host || !searchKey) return null
  return new Meilisearch({ host, apiKey: searchKey, timeout: 5_000 })
}

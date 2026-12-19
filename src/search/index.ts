import { Meilisearch, MeilisearchApiError } from 'meilisearch'
import type { Payload } from 'payload'

import { INDEX_SETTINGS, searchEnv } from './config'
import type { SearchDocument } from './documents'
import { indexContext, loadAllDocuments, visitorReq } from './load'

/** A client for the configured server, or null when search isn't configured. */
export function searchClient(): Meilisearch | null {
  const { host, apiKey } = searchEnv()
  if (!host || !apiKey) return null
  return new Meilisearch({ host, apiKey, timeout: 10_000 })
}

const notFound = (error: unknown) =>
  error instanceof MeilisearchApiError && error.cause?.code === 'index_not_found'

let ensured: { uid: string; done: Promise<void> } | null = null

/**
 * Creates the index with its settings the first time a save reaches a server that doesn't have
 * it yet, so incremental syncs never build an index with Meilisearch's defaults. Once per
 * process.
 */
export function ensureIndex(client: Meilisearch, uid: string): Promise<void> {
  if (ensured?.uid === uid) return ensured.done
  const done = client
    .getIndex(uid)
    .then(() => undefined)
    .catch(async (error) => {
      if (!notFound(error)) throw error
      await client.createIndex(uid, { primaryKey: 'id' }).waitTask()
      await client.index(uid).updateSettings(INDEX_SETTINGS).waitTask()
    })
  ensured = { uid, done }
  done.catch(() => {
    if (ensured?.done === done) ensured = null
  })
  return done
}

/** Only for tests that switch servers or indexes. */
export const forgetEnsuredIndex = () => {
  ensured = null
}

export type RebuildResult = { uid: string; documents: number; synonyms: number }

/**
 * Builds the whole index from the database into `<index>_next`, then swaps it in atomically,
 * so readers never search a half-built index. Settings go in before the documents, so they're
 * indexed once.
 */
export async function rebuildIndex(payload: Payload): Promise<RebuildResult> {
  const client = searchClient()
  const { index: uid } = searchEnv()
  if (!client) throw new Error('Search is not configured: set MEILI_HOST and MEILI_ADMIN_KEY.')
  const next = `${uid}_next`
  const req = await visitorReq(payload)
  const ctx = await indexContext(payload, req)
  const documents = await loadAllDocuments(ctx)

  await client.deleteIndexIfExists(next)
  await client.createIndex(next, { primaryKey: 'id' }).waitTask()
  await client.index(next).updateSettings(INDEX_SETTINGS).waitTask({ timeout: 60_000 })
  for (const task of client.index<SearchDocument>(next).addDocumentsInBatches(documents, 500)) {
    const done = await task.waitTask({ timeout: 120_000 })
    if (done.status !== 'succeeded') {
      throw new Error(`Indexing failed: ${done.error?.message ?? done.status}`)
    }
  }

  const exists = await client
    .getIndex(uid)
    .then(() => true)
    .catch((error) => {
      if (notFound(error)) return false
      throw error
    })
  if (!exists) await client.createIndex(uid, { primaryKey: 'id' }).waitTask()
  await client.swapIndexes([{ indexes: [uid, next] }]).waitTask()
  await client.deleteIndex(next).waitTask()
  forgetEnsuredIndex()
  return { uid, documents: documents.length, synonyms: ctx.synonyms.size }
}

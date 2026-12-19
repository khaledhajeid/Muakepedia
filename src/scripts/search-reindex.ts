/**
 * Rebuilds the search index from the database (P3-12). Run with: pnpm search:reindex
 *
 * Needs MEILI_HOST and MEILI_ADMIN_KEY (locally MEILI_MASTER_KEY) and optionally MEILI_INDEX.
 * Builds into `<index>_next` and swaps it in, so searches keep working meanwhile. Run it after
 * changing the index settings or the folding (`src/search/`), after restoring a database, and
 * whenever the log reports a failed search sync.
 */
import config from '@payload-config'
import { getPayload } from 'payload'

import { rebuildIndex } from '@/search'

try {
  const payload = await getPayload({ config })
  const { uid, documents, synonyms } = await rebuildIndex(payload)
  payload.logger.info(
    `Search index "${uid}" rebuilt: ${documents} documents, ${synonyms} synonyms.`,
  )
  process.exit(0)
} catch (err) {
  console.error(err)
  process.exit(1)
}

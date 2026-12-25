import { revalidatePath } from 'next/cache'
import type {
  CollectionAfterChangeHook,
  CollectionAfterDeleteHook,
  CollectionConfig,
  GlobalAfterChangeHook,
  GlobalConfig,
} from 'payload'

/**
 * On-demand revalidation (P3-20). The public pages are cached (ISR) and rebuilt on their next
 * visit once something readers can see has changed. One article reaches the home page, the
 * tree, the A–Z index, its authors, its dossier and the articles that cite it, so a change
 * marks the whole site stale rather than guessing which pages show it: nothing is rebuilt
 * until someone asks for it, so this costs one render per page actually visited.
 *
 * Inside a Payload request (admin saves, the REST API, scheduled publishing) Next.js applies
 * the revalidation once the response is done, after Payload has committed its transaction.
 * Outside a Next.js request (scripts, seeds, tests) there is no cache to drop.
 */
export function revalidateSite(): void {
  try {
    revalidatePath('/', 'layout')
  } catch {
    // No Next.js request: nothing cached.
  }
}

/** Collections no public page reads: changes to them never touch the cache. */
export const PRIVATE_COLLECTIONS = new Set([
  'users',
  'revision-requests',
  'dossier-assessments',
  'article-checklists',
  'review-reports',
  'node-proposals',
])

type Status = { _status?: unknown } | null | undefined

/**
 * Readers see only published documents. A draft save (autosave runs every few seconds while
 * an article is edited) changes nothing they see; a publish does, and so does unpublishing
 * what was published. Documents without drafts have no status and always count.
 */
export function changesWhatReadersSee(doc: Status, previousDoc: Status): boolean {
  const status = doc?._status
  if (status === undefined || status === 'published') return true
  return previousDoc?._status === 'published'
}

const afterChange: CollectionAfterChangeHook = ({ doc, previousDoc }) => {
  if (changesWhatReadersSee(doc, previousDoc)) revalidateSite()
  return doc
}

const afterDelete: CollectionAfterDeleteHook = ({ doc }) => {
  if (changesWhatReadersSee(doc, null)) revalidateSite()
  return doc
}

const globalAfterChange: GlobalAfterChangeHook = ({ doc, previousDoc }) => {
  if (changesWhatReadersSee(doc, previousDoc)) revalidateSite()
  return doc
}

/** Adds the revalidation hooks to every collection a public page can read. */
export function withRevalidation(collection: CollectionConfig): CollectionConfig {
  if (PRIVATE_COLLECTIONS.has(collection.slug)) return collection
  const hooks = collection.hooks ?? {}
  return {
    ...collection,
    hooks: {
      ...hooks,
      afterChange: [...(hooks.afterChange ?? []), afterChange],
      afterDelete: [...(hooks.afterDelete ?? []), afterDelete],
    },
  }
}

/** Every global is read by a public page (site pages, settings, policies). */
export function withGlobalRevalidation(global: GlobalConfig): GlobalConfig {
  const hooks = global.hooks ?? {}
  return {
    ...global,
    hooks: { ...hooks, afterChange: [...(hooks.afterChange ?? []), globalAfterChange] },
  }
}

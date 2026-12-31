import { createHmac, timingSafeEqual } from 'node:crypto'

import { revalidatePath } from 'next/cache'
import type {
  CollectionAfterChangeHook,
  CollectionAfterDeleteHook,
  CollectionConfig,
  Endpoint,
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
 * Outside one (a script run with `payload run`, a seed, the end-to-end tests) the write
 * happens in another process than the site's: with `REVALIDATE_URL` set to the site's
 * `/api/revalidate`, that process asks the site to revalidate; without it, the pages catch
 * up within the hour. (That request goes out before the script's transaction commits; a
 * visit in those few milliseconds could cache the page as it was, until the hour is up.)
 */
export async function revalidateSite(): Promise<void> {
  if (revalidateHere()) return
  const url = process.env.REVALIDATE_URL
  const token = revalidateToken()
  if (!url || !token) return
  try {
    await fetch(url, {
      method: 'POST',
      headers: { authorization: `Bearer ${token}` },
      signal: AbortSignal.timeout(5000),
    })
  } catch {
    // The site is down or unreachable: its pages catch up within the hour.
  }
}

/** Marks the site stale in this process; false outside a Next.js request. */
function revalidateHere(): boolean {
  try {
    revalidatePath('/', 'layout')
    return true
  } catch {
    return false
  }
}

/**
 * The key a process outside the site proves itself with: derived from the Payload secret,
 * which the site and its scripts already share and which already signs every session.
 */
export function revalidateToken(): string | null {
  const secret = process.env.PAYLOAD_SECRET
  if (!secret) return null
  return createHmac('sha256', secret).update('muakepedia:revalidate').digest('hex')
}

function sameToken(given: string, expected: string): boolean {
  const a = Buffer.from(given)
  const b = Buffer.from(expected)
  return a.length === b.length && timingSafeEqual(a, b)
}

/**
 * POST /api/revalidate — marks the whole site stale, for writes made outside the site's
 * process. Only with the key; it reveals nothing and changes no content.
 */
export const revalidateEndpoint: Endpoint = {
  path: '/revalidate',
  method: 'post',
  handler: (req) => {
    const expected = revalidateToken()
    const given = req.headers.get('authorization')?.replace(/^Bearer /, '') ?? ''
    if (!expected || !sameToken(given, expected)) {
      return Response.json({ message: req.t('error:unauthorized') }, { status: 401 })
    }
    revalidateHere()
    return new Response(null, { status: 204 })
  },
}

/** Collections no public page reads: changes to them never touch the cache. */
export const PRIVATE_COLLECTIONS = new Set([
  'users',
  'revision-requests',
  'dossier-assessments',
  'article-checklists',
  'review-reports',
  'node-proposals',
  // Readers' messages (P4-01, P4-03): staff-only inboxes.
  'feedback',
  'contact-messages',
  // The newsletter's list (P4-05): written on every sign-up, read by no public page.
  'newsletter-subscribers',
  // Quality audit (P5-07a). A dead reference link reaches readers through the reference.
  'link-checks',
  'quality-samples',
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

const afterChange: CollectionAfterChangeHook = async ({ doc, previousDoc }) => {
  if (changesWhatReadersSee(doc, previousDoc)) await revalidateSite()
  return doc
}

const afterDelete: CollectionAfterDeleteHook = async ({ doc }) => {
  if (changesWhatReadersSee(doc, null)) await revalidateSite()
  return doc
}

const globalAfterChange: GlobalAfterChangeHook = async ({ doc, previousDoc }) => {
  if (changesWhatReadersSee(doc, previousDoc)) await revalidateSite()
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

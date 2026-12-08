import type { PayloadRequest, Where } from 'payload'

/*
 * Flags passed between hooks through `req.context` (server-side only: clients can't set
 * them) while a revision request is decided, and the version lookups it relies on.
 */

/**
 * Set by the approve endpoint: the request whose submitted version the editor reviewed and
 * is publishing (`{ version, submittedAt }`).
 */
export const REVIEWED_VERSION = 'mk:revisions:reviewedVersion'

/** Set while a rejection puts the live version back as the draft. */
export const DISCARDING = 'mk:revisions:discarding'

/** Set while a reviewer's open requests move to their new supervising editor. */
export const REASSIGNING = 'mk:revisions:reassigning'

type VersionRow = { id: number; updatedAt: string }

/** The article's newest version matching `where`, or null. */
export async function latestVersion(
  req: PayloadRequest,
  articleId: number,
  where?: Where,
): Promise<VersionRow | null> {
  const { docs } = await req.payload.findVersions({
    collection: 'articles',
    where: { and: [{ parent: { equals: articleId } }, ...(where ? [where] : [])] },
    sort: '-updatedAt',
    limit: 1,
    depth: 0,
    pagination: false,
    overrideAccess: true,
    req,
    select: { updatedAt: true },
  } as Parameters<typeof req.payload.findVersions<'articles'>>[0])
  const row = docs[0]
  return row ? { id: Number(row.id), updatedAt: String(row.updatedAt) } : null
}

/**
 * Whether the article's draft is still exactly the version a request submitted. Autosave
 * rewrites the newest autosave version in place (same id, new content), so the id alone
 * isn't enough: a version saved after the submission has changed since.
 */
export async function draftUnchanged(
  req: PayloadRequest,
  articleId: number,
  submitted: { version?: number | null; submittedAt?: string | null },
): Promise<boolean> {
  const latest = await latestVersion(req, articleId)
  if (!latest || submitted.version == null || latest.id !== submitted.version) return false
  return !submitted.submittedAt || Date.parse(latest.updatedAt) <= Date.parse(submitted.submittedAt)
}

export const PUBLISHED_VERSION: Where = { 'version._status': { equals: 'published' } }

/** The article's latest version and its latest published one, by version id. */
export async function versionsOf(req: PayloadRequest, articleId: number) {
  return {
    version: (await latestVersion(req, articleId))?.id ?? null,
    baseVersion: (await latestVersion(req, articleId, PUBLISHED_VERSION))?.id ?? null,
  }
}

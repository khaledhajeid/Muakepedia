import type { PayloadRequest, Where } from 'payload'

/*
 * Flags passed between hooks through `req.context` (server-side only: clients can't set
 * them) while a revision request is decided, and the version lookups it relies on.
 */

/** Set by the approve endpoint: the article version the editor reviewed and is publishing. */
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

export const PUBLISHED_VERSION: Where = { 'version._status': { equals: 'published' } }

/** The article's latest version and its latest published one, by version id. */
export async function versionsOf(req: PayloadRequest, articleId: number) {
  return {
    version: (await latestVersion(req, articleId))?.id ?? null,
    baseVersion: (await latestVersion(req, articleId, PUBLISHED_VERSION))?.id ?? null,
  }
}

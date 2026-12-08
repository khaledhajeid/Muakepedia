import { type PayloadRequest, restoreVersionOperation } from 'payload'

import { relationId } from '@/access/roles'
import type { Article, RevisionRequest } from '@/payload-types'

import { DISCARDING, latestVersion, PUBLISHED_VERSION } from './shared'

/**
 * A rejected request takes the reviewer's changes out of the article's draft: the live
 * version is restored as the newest draft, so the next editor to open the article starts
 * from what readers see. Only when the draft holds nobody else's work: the reviewer is its
 * only pending reviewer and every version saved since the live one is theirs. Otherwise
 * (or for an article never published) the draft stays, and publishing it still needs the
 * reviewer's own editor. Returns whether the draft was discarded.
 */
export async function discardDraft(req: PayloadRequest, request: RevisionRequest) {
  const articleId = relationId(request.article)
  const submitter = relationId(request.submitter ?? null)
  if (articleId == null || submitter == null) return false

  const draft = (await req.payload
    .findByID({
      collection: 'articles',
      id: articleId,
      draft: true,
      depth: 0,
      overrideAccess: true,
      req,
      select: { pendingReviewers: true },
    })
    .catch(() => null)) as Pick<Article, 'pendingReviewers'> | null
  const pending = (draft?.pendingReviewers ?? []).map((r) => relationId(r))
  if (pending.length !== 1 || pending[0] !== submitter) return false

  const live = await latestVersion(req, articleId, PUBLISHED_VERSION)
  if (!live) return false
  const othersSince = await latestVersion(req, articleId, {
    and: [
      { updatedAt: { greater_than: live.updatedAt } },
      {
        or: [
          { 'version.lastEditedBy': { not_equals: submitter } },
          { 'version.lastEditedBy': { exists: false } },
        ],
      },
    ],
  })
  if (othersSince) return false

  req.context[DISCARDING] = true
  try {
    // The operation itself: the local API's `restoreVersion` drops `draft` and would
    // restore over the live row.
    await restoreVersionOperation({
      collection: req.payload.collections.articles,
      id: live.id,
      draft: true,
      depth: 0,
      overrideAccess: true,
      req,
    })
  } finally {
    delete req.context[DISCARDING]
    // Payload leaves this on the request; later operations in it are not restores.
    delete req.context.isRestoringVersion
  }
  return true
}

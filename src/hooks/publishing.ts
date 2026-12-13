import type { PayloadRequest } from 'payload'

/** Set by Articles' `beforeOperation`: this operation restores a version as the draft. */
export const DRAFT_RESTORE = 'mk:articles:draftRestore'

/** Set by Articles' `beforeOperation`: this operation restores an old version (live or draft). */
export const RESTORING = 'mk:articles:restoring'

/**
 * Set by Articles' `beforeChange`: this save changes only how the published article is
 * listed (archived, merged, featured) and there is no draft waiting, so nothing new goes
 * live — it is no publication, and makes no version, changelog line or review.
 */
export const STATE_ONLY = 'mk:articles:stateOnly'

/**
 * Whether an article write publishes. Restoring a published version as the draft (what
 * rejecting a revision request does, or an editor's "restore as draft") hands the hooks
 * the version's `_status: 'published'`; Payload sets it to `draft` only after they run.
 */
export const publishes = (data: { _status?: string | null } | undefined, req: PayloadRequest) =>
  data?._status === 'published' && !req.context[DRAFT_RESTORE] && !req.context[STATE_ONLY]

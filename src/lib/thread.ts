/*
 * Comment threads on workflow records (revision requests, node proposals): append-only.
 * Earlier comments stay as they were; new ones are signed by the caller and timed by the
 * server, whatever the client sent for author or time.
 */

export type ThreadComment = {
  id?: string | null
  body: string
  author?: unknown
  at?: string | null
}

export function appendOnly<C extends ThreadComment>(
  incoming: C[] | null | undefined,
  before: C[] | null | undefined,
  author: number | null,
): C[] {
  const kept = before ?? []
  if (!Array.isArray(incoming)) return kept
  const known = new Set(kept.map((c) => c.id).filter(Boolean))
  const added = incoming
    .filter((c) => !c.id || !known.has(c.id))
    .filter((c) => typeof c.body === 'string' && c.body.trim() !== '')
    .map((c) => ({ body: c.body.trim(), author, at: new Date().toISOString() }) as C)
  return [...kept, ...added]
}

/** Whether `after` holds a comment `before` did not. */
export const commented = (
  after: unknown[] | null | undefined,
  before: unknown[] | null | undefined,
) => (after?.length ?? 0) > (before?.length ?? 0)

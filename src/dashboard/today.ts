import type { Feedback } from '@/payload-types'

import type { OpenFeedback, PendingRevisions, Queue, ReviewDue } from './data'

/*
 * What waits on the signed-in person, for the top of the dashboard (P6-08): one list out of the
 * separate queues, the work someone else is held up by first, and a place for every kind.
 */

export const TODAY_LIMIT = 6

export type TodayItem = { id: number; title: string | null | undefined } & (
  | { kind: 'sentBack'; since: string | null }
  | { kind: 'revision'; since: string | null; from: string | null; editor: string | null }
  | { kind: 'feedback'; since: string | null; about: Feedback['kind']; assignee: string | null }
  | { kind: 'overdue'; since: string }
)

/** `more`: the kinds with items left out of the list, each with how many there are in all. */
export type Today = { items: TodayItem[]; more: { kind: TodayItem['kind']; total: number }[] }

export function todayOf({
  viewer,
  queue,
  pending,
  feedback,
  review,
}: {
  viewer: number
  queue: Queue | null
  pending: PendingRevisions | null
  feedback: OpenFeedback | null
  review: ReviewDue | null
}): Today {
  // A reviewer's own pending requests wait on their editor, not on them.
  const asked = pending && pending.view !== 'mine' ? pending : null
  const sentBack = queue?.sentBack ?? []
  const late = review?.items.filter((a) => a.late) ?? []
  const groups: { total: number; items: TodayItem[] }[] = [
    {
      total: queue?.totalSentBack ?? 0,
      items: sentBack.map((r) => ({
        kind: 'sentBack' as const,
        id: r.id,
        title: r.article?.titleAr,
        since: r.decidedAt,
      })),
    },
    {
      total: asked?.total ?? 0,
      items: (asked?.items ?? []).map((r) => ({
        kind: 'revision' as const,
        id: r.id,
        title: r.article?.titleAr,
        since: r.submittedAt,
        from: r.submitter?.name ?? null,
        // Named only where the viewer sees everyone's requests.
        editor: asked?.view === 'all' ? (r.editor?.name ?? null) : null,
      })),
    },
    {
      total: feedback?.total ?? 0,
      items: (feedback?.items ?? []).map((m) => ({
        kind: 'feedback' as const,
        id: m.id,
        title: m.article,
        since: m.receivedAt,
        about: m.kind,
        assignee: m.assignee && m.assignee.id !== viewer ? m.assignee.name : null,
      })),
    },
    {
      total: review?.overdue ?? 0,
      items: late.map((a) => ({
        kind: 'overdue' as const,
        id: a.id,
        title: a.titleAr,
        since: a.reviewDueAt,
      })),
    },
  ]
  // One place for each kind that has something, the rest to the first kinds.
  const waiting = groups.filter((g) => g.items.length)
  let free = TODAY_LIMIT - waiting.length
  const shown = waiting.map((g) => {
    const extra = Math.min(free, g.items.length - 1)
    free -= extra
    return g.items.slice(0, 1 + extra)
  })
  return {
    items: shown.flat(),
    more: waiting.flatMap((g, i) =>
      g.total > shown[i].length ? [{ kind: g.items[0].kind, total: g.total }] : [],
    ),
  }
}

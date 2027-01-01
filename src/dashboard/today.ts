import type { Feedback } from '@/payload-types'

import type { OpenFeedback, PendingRevisions, Queue, ReviewDue } from './data'

/*
 * What waits on the signed-in person, for the top of the dashboard (P6-08): one list out of the
 * separate queues, the work someone else is held up by first.
 */

export const TODAY_LIMIT = 6

export type TodayItem = { id: number; title: string | null | undefined } & (
  | { kind: 'sentBack'; since: string | null }
  | { kind: 'revision'; since: string | null; from: string | null; editor: string | null }
  | { kind: 'feedback'; since: string | null; about: Feedback['kind'] }
  | { kind: 'overdue'; since: string }
)

export type Today = { total: number; items: TodayItem[] }

export function todayOf({
  queue,
  pending,
  feedback,
  review,
}: {
  queue: Queue | null
  pending: PendingRevisions | null
  feedback: OpenFeedback | null
  review: ReviewDue | null
}): Today {
  // A reviewer's own pending requests wait on their editor, not on them.
  const asked = pending && pending.view !== 'mine' ? pending : null
  const sentBack = queue?.sentBack ?? []
  const late = review?.items.filter((a) => a.late) ?? []
  const items: TodayItem[] = [
    ...sentBack.map((r) => ({
      kind: 'sentBack' as const,
      id: r.id,
      title: r.article?.titleAr,
      since: r.decidedAt,
    })),
    ...(asked?.items ?? []).map((r) => ({
      kind: 'revision' as const,
      id: r.id,
      title: r.article?.titleAr,
      since: r.submittedAt,
      from: r.submitter?.name ?? null,
      // Named only where the viewer sees everyone's requests.
      editor: asked?.view === 'all' ? (r.editor?.name ?? null) : null,
    })),
    ...(feedback?.items ?? []).map((m) => ({
      kind: 'feedback' as const,
      id: m.id,
      title: m.article,
      since: m.receivedAt,
      about: m.kind,
    })),
    ...late.map((a) => ({
      kind: 'overdue' as const,
      id: a.id,
      title: a.titleAr,
      since: a.reviewDueAt,
    })),
  ]
  return {
    total: sentBack.length + (asked?.total ?? 0) + (feedback?.total ?? 0) + (review?.overdue ?? 0),
    items: items.slice(0, TODAY_LIMIT),
  }
}

/*
 * The feedback inbox's rules (P4-02; Doc 2 §9.1, §14.2), apart from Payload so they can be
 * tested alone. The hook in src/collections/Feedback.ts applies them.
 *
 * - A message is new, in progress or closed. Closing takes an outcome and the reply the sender
 *   is told (its result and reasons, §9.1.2, §14.2.3); closed is final, the notes and the date
 *   the sender was told aside.
 * - A complaint also takes who complained, the reasoning and whether the person deciding took
 *   no part in the decision complained of (or why not, §14.2.2). Closing it records the outcome
 *   in the decision log (P2-25), its author the one who closed it, never an author of the article.
 * - The notes are internal and append-only: each dated and signed by the server.
 */

export const FEEDBACK_STATUSES = ['new', 'inProgress', 'closed'] as const
export type FeedbackStatus = (typeof FEEDBACK_STATUSES)[number]

export const FEEDBACK_OUTCOMES = ['accepted', 'partly', 'declined'] as const
export type FeedbackOutcome = (typeof FEEDBACK_OUTCOMES)[number]

/** A complaint's outcome as the decision log words it. */
export const COMPLAINT_OUTCOME = {
  accepted: 'upheld',
  partly: 'partlyUpheld',
  declined: 'rejected',
} as const satisfies Record<FeedbackOutcome, string>

/** The fields that settle a message; frozen once it is closed. */
export const SETTLING_FIELDS = [
  'outcome',
  'reply',
  'rationale',
  'complainant',
  'independent',
  'independenceNote',
] as const

/**
 * What the sender sent, and what the endpoint recorded with it; never changed (the address hash
 * too, kept by its field access).
 */
export const SUBMITTED_FIELDS = [
  'kind',
  'article',
  'articleCode',
  'version',
  'quote',
  'message',
  'name',
  'email',
  'receivedAt',
  'routedEditors',
] as const

export type Settling = {
  kind: string
  outcome?: string | null
  reply?: string | null
  rationale?: string | null
  complainant?: string | null
  independent?: boolean | null
  independenceNote?: string | null
}

export type SettlingError = 'outcome' | 'reply' | 'rationale' | 'complainant' | 'independenceNote'

/** What closing this message still needs, field by field; empty when it can close. */
export function missingToClose(m: Settling): SettlingError[] {
  const missing: SettlingError[] = []
  if (!m.outcome) missing.push('outcome')
  if (!m.reply?.trim()) missing.push('reply')
  if (m.kind === 'complaint') {
    if (!m.complainant) missing.push('complainant')
    if (!m.rationale?.trim()) missing.push('rationale')
    if (m.independent === false && !m.independenceNote?.trim()) missing.push('independenceNote')
  }
  return missing
}

export type Note = { id?: string | null; text?: string | null; by?: unknown; at?: string | null }

/**
 * The notes after a save: every earlier note kept as it was (whatever the form sent), then the
 * new ones, trimmed, empty ones dropped, signed and dated here.
 */
export function appendNotes(
  before: readonly Note[] | null | undefined,
  after: readonly Note[] | null | undefined,
  by: number | null,
  now: Date,
): Note[] {
  const kept = [...(before ?? [])]
  const known = new Set(kept.map((n) => n.id).filter(Boolean))
  const added = (after ?? [])
    .filter((n) => !n.id || !known.has(n.id))
    .map((n) => ({ text: n.text?.trim() ?? '' }))
    .filter((n) => n.text)
    .map((n) => ({ ...n, by, at: now.toISOString() }))
  return [...kept, ...added]
}

/*
 * The editorial decision log (P2-25; Doc 2 §15.5, §14.2, §6.3.6): an append-only record of
 * the decisions that depart from the usual path or settle a dispute, each with who decided,
 * when and why.
 *
 * - Recorded by staff: exceptions to the policy (the Super Admin, with the accrediting
 *   body's approval, §15.5), complaint outcomes (§14.2) and follow-ups to an earlier entry
 *   (the complainant told, an escalation to leadership, an exception settled in the next
 *   release of the policy).
 * - Recorded by the server: review-minimum exceptions granted on an article and withdrawn
 *   (P2-18), and withdrawals (P2-20).
 * - Nothing in it is changed or removed; a correction is a follow-up entry.
 */

export const DECISION_KINDS = [
  'policyException',
  'complaint',
  'followUp',
  'reviewException',
  'reviewExceptionRevoked',
  'withdrawal',
] as const
export type DecisionKind = (typeof DECISION_KINDS)[number]

/** Kinds only the server records, from the decision taken elsewhere. */
export const SERVER_KINDS: readonly DecisionKind[] = [
  'reviewException',
  'reviewExceptionRevoked',
  'withdrawal',
]

/** Kinds staff record by hand, and who may: the Super Admin all, editors these. */
export const STAFF_KINDS: readonly DecisionKind[] = ['policyException', 'complaint', 'followUp']
export const EDITOR_KINDS: readonly DecisionKind[] = ['complaint', 'followUp']

export const COMPLAINANTS = ['reader', 'author', 'reviewer', 'other'] as const
export type Complainant = (typeof COMPLAINANTS)[number]

export const OUTCOMES = ['upheld', 'partlyUpheld', 'rejected'] as const
export type Outcome = (typeof OUTCOMES)[number]

export const isDecisionKind = (value: unknown): value is DecisionKind =>
  typeof value === 'string' && (DECISION_KINDS as readonly string[]).includes(value)

/** Whether a role may record this kind by hand. */
export function mayRecord(role: string | null | undefined, kind: DecisionKind): boolean {
  if (role === 'superAdmin') return STAFF_KINDS.includes(kind)
  if (role === 'editor') return EDITOR_KINDS.includes(kind)
  return false
}

/** A review exception as the article holds it, reduced to what the log compares. */
export type ExceptionState = { granted: boolean; reason: string | null }

export const exceptionState = (
  ex: { granted?: boolean | null; reason?: string | null } | null | undefined,
): ExceptionState => ({
  granted: Boolean(ex?.granted),
  reason: ex?.granted ? ex.reason?.trim() || null : null,
})

/**
 * The entry a saved exception calls for, given the last one logged for the article: a grant
 * when it is new or its reason changed, a revocation when one logged as granted is gone.
 */
export function exceptionEntry(
  last: ExceptionState | null,
  now: ExceptionState,
): 'reviewException' | 'reviewExceptionRevoked' | null {
  if (now.granted) {
    return last?.granted && last.reason === now.reason ? null : 'reviewException'
  }
  return last?.granted ? 'reviewExceptionRevoked' : null
}

/** A decision is dated on or before today (allowing for clock drift of a day). */
export function decidedInPast(decidedAt: string | Date, now = new Date()): boolean {
  const at = new Date(decidedAt).getTime()
  return Number.isFinite(at) && at <= now.getTime() + 24 * 60 * 60 * 1000
}

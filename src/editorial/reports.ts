/*
 * Review reports (P2-23; Doc 2 §6.3, Appendices B–C). A reviewer's written report on an
 * article: four ratings with reasons, detailed notes (or a file), a recommendation with its
 * reasons, and the reviewer's conflict-of-interest declaration. Reports are confidential:
 * the editors in scope and the Super Admin read them, never the article's authors (§6.3.2),
 * and they are kept for the period the leadership sets (§6.3.6).
 */

/** Appendix B: what the reviewer rates. */
export const CRITERIA = ['accuracy', 'sourcing', 'coverage', 'terminology'] as const
export type Criterion = (typeof CRITERIA)[number]

export const RATINGS = ['excellent', 'good', 'needsRevision', 'unacceptable'] as const
export type Rating = (typeof RATINGS)[number]

/** §6.3.3: accept, accept with changes, re-review after substantial changes, reject. */
export const RECOMMENDATIONS = ['accept', 'minor', 'reReview', 'reject'] as const
export type Recommendation = (typeof RECOMMENDATIONS)[number]

/** Appendix C: financial, institutional or personal, and other interests. */
export const COI_QUESTIONS = ['financial', 'relations', 'other'] as const
export type CoiQuestion = (typeof COI_QUESTIONS)[number]

export const YES_NO = ['no', 'yes'] as const

/** Who the report is from: the signed-in reviewer, or an external person it is entered for. */
export const REPORT_SOURCES = ['self', 'external'] as const
export type ReportSource = (typeof REPORT_SOURCES)[number]

export type CoiDeclaration = Partial<Record<CoiQuestion, string | null>> &
  Partial<Record<`${CoiQuestion}Details`, string | null>> & { attested?: boolean | null }

const filled = (value: string | null | undefined) => Boolean(value?.trim())

/** The questions answered «yes» without details. */
export const coiGaps = (coi: CoiDeclaration | null | undefined): CoiQuestion[] =>
  COI_QUESTIONS.filter((q) => coi?.[q] === 'yes' && !filled(coi[`${q}Details`]))

/** Whether the reviewer declared any interest. */
export const declaresConflict = (coi: CoiDeclaration | null | undefined): boolean =>
  COI_QUESTIONS.some((q) => coi?.[q] === 'yes')

/** Years of retention, when set to a usable number (blank keeps reports indefinitely). */
export function retentionYears(value: unknown): number | null {
  return typeof value === 'number' && Number.isInteger(value) && value >= 1 && value <= 100
    ? value
    : null
}

/** Reports submitted before this moment have outlived their retention period. */
export function retentionCutoff(now: Date, years: number): Date {
  const cutoff = new Date(now)
  cutoff.setUTCFullYear(cutoff.getUTCFullYear() - years)
  return cutoff
}

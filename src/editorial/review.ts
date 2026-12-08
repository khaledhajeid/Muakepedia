import type { ArticleLevel } from './standards'

/*
 * Editorial stages and recorded reviews (P2-18; Doc 2 §6.2, §6.4, §15).
 *
 * The stage is the article's declared state (table 8), beside Payload's `_status`. Before
 * the first publication it moves through draft → editing → peerReview → approved; a publish
 * makes it `published`; a published article an editor reopens for review or a substantial
 * correction is `underRevision` (readers see it); `withdrawn` belongs to the withdrawal
 * procedure (P2-20) and is never set by hand.
 *
 * The review badge says only what was recorded (§15 «قاعدة الصدق في الوصف»): never
 * «تحكيم خارجي» without a recorded external review.
 */

export const STAGES = [
  'draft',
  'editing',
  'peerReview',
  'approved',
  'published',
  'underRevision',
  'withdrawn',
] as const
export type Stage = (typeof STAGES)[number]

/** Stages an editor may choose before the article's first publication. */
export const PRE_PUBLICATION: Stage[] = ['draft', 'editing', 'peerReview', 'approved']
/** Stages an editor may choose for a draft over a published article. */
export const POST_PUBLICATION: Stage[] = ['published', 'underRevision']

/**
 * Kinds of review a record can hold (Doc 2 table 7): the scientific editor's review, an
 * internal review independent of the author, an internal specialist's review, an external
 * expert's peer review, and a terminology check.
 */
export const REVIEW_KINDS = [
  'editorial',
  'internal',
  'specialist',
  'external',
  'terminology',
] as const
export type ReviewKind = (typeof REVIEW_KINDS)[number]

/** What the article page may declare, from the most to the least demanding. */
export const REVIEW_LEVELS = ['external', 'specialist', 'terminology', 'editorial', 'none'] as const
export type ReviewLevel = (typeof REVIEW_LEVELS)[number]

export type ReviewRecord = {
  kind?: string | null
  reviewer?: number | { id: number } | null
  reviewerName?: string | null
}

const kindsOf = (reviews: ReviewRecord[]) => new Set(reviews.map((r) => r.kind))

/** Who did a review, to tell two reviewers apart: the account, or the name as written. */
export const reviewerKey = (r: ReviewRecord): string | null => {
  const id = typeof r.reviewer === 'object' && r.reviewer ? r.reviewer.id : r.reviewer
  if (id != null) return `user:${id}`
  const name = r.reviewerName?.trim().replace(/\s+/g, ' ')
  return name ? `name:${name}` : null
}

/** Terminology checks by at least two different people (level D's double check). */
const doubleTerminology = (reviews: ReviewRecord[]) =>
  new Set(
    reviews
      .filter((r) => r.kind === 'terminology')
      .map(reviewerKey)
      .filter((k) => k != null),
  ).size >= 2

/** The review the article page declares: the most demanding one recorded. */
export function reviewLevelOf(reviews: ReviewRecord[] | null | undefined): ReviewLevel {
  const list = reviews ?? []
  const kinds = kindsOf(list)
  if (kinds.has('external')) return 'external'
  if (kinds.has('specialist')) return 'specialist'
  if (doubleTerminology(list)) return 'terminology'
  if (kinds.has('editorial') || kinds.has('internal')) return 'editorial'
  return 'none'
}

/**
 * The minimum review before publication (Doc 2 table 7):
 * A scientific editing + an external specialist's peer review;
 * B scientific editing + a specialist's review, internal or external;
 * C scientific editing + an internal review independent of the author (or more);
 * D a double terminology check, by two different people.
 */
export function meetsReviewGate(level: ArticleLevel, reviews: ReviewRecord[] | null | undefined) {
  const list = reviews ?? []
  const kinds = kindsOf(list)
  const any = (...k: ReviewKind[]) => k.some((x) => kinds.has(x))
  switch (level) {
    case 'A':
      return kinds.has('editorial') && kinds.has('external')
    case 'B':
      return kinds.has('editorial') && any('specialist', 'external')
    case 'C':
      return kinds.has('editorial') && any('internal', 'specialist', 'external')
    case 'D':
      return doubleTerminology(list)
  }
}

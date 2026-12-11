import { type ReviewKind, type ReviewRecord, reviewerKey } from './review'

/*
 * Credits and disclosures on an article (P2-22; Doc 2 §8.2–8.5, §10).
 *
 * - The scientific editor is named on the page; reviewers only with their consent.
 * - Conflict of interest (§8.4): declared or none; when declared, a short statement is public.
 * - AI tools (§8.2): none, assisted, or substantial. The tool and its purpose stay internal;
 *   a substantial use is also stated on the page.
 * - Acknowledgements for contributors who are not authors (§8.3), and the site's licence
 *   (CC BY-SA 4.0, docs/PLAN.md), the same on every page.
 *
 * Nobody approves their own work (§3.1): see `src/editorial/authorship.ts`.
 */

export const COI_ANSWERS = ['none', 'declared'] as const
export type CoiAnswer = (typeof COI_ANSWERS)[number]

export const AI_USES = ['none', 'assisted', 'substantial'] as const
export type AiUse = (typeof AI_USES)[number]

export type Disclosures = {
  coi?: string | null
  coiStatement?: string | null
  aiUse?: string | null
  aiTools?: string | null
  aiPurpose?: string | null
  aiStatement?: string | null
}

/** What a disclosure still lacks before publication (checklist item 11). */
export const DISCLOSURE_GAPS = ['coi', 'coiStatement', 'aiUse', 'aiDetails', 'aiStatement'] as const
export type DisclosureGap = (typeof DISCLOSURE_GAPS)[number]

const filled = (value: string | null | undefined) => Boolean(value?.trim())

/** Both questions answered, with the statements and details each answer needs. */
export function disclosureGaps(d: Disclosures | null | undefined): DisclosureGap[] {
  const gaps: DisclosureGap[] = []
  if (!COI_ANSWERS.includes(d?.coi as CoiAnswer)) gaps.push('coi')
  else if (d?.coi === 'declared' && !filled(d.coiStatement)) gaps.push('coiStatement')
  if (!AI_USES.includes(d?.aiUse as AiUse)) gaps.push('aiUse')
  else if (d?.aiUse !== 'none') {
    if (!filled(d?.aiTools) || !filled(d?.aiPurpose)) gaps.push('aiDetails')
    if (d?.aiUse === 'substantial' && !filled(d.aiStatement)) gaps.push('aiStatement')
  }
  return gaps
}

export type CreditedReviewer = { name: string; kind: ReviewKind }

/** The most demanding first, for a reviewer with more than one record. */
const KIND_ORDER: ReviewKind[] = ['external', 'specialist', 'internal', 'terminology', 'editorial']

/**
 * The reviewers the page may name: records whose reviewer consented, once per person, under
 * their most demanding review. `nameOf` gives a team account's name.
 */
export function creditedReviewers(
  reviews: (ReviewRecord & { credited?: boolean | null })[],
  nameOf: (userId: number) => string | null | undefined,
): CreditedReviewer[] {
  const byPerson = new Map<string, CreditedReviewer>()
  for (const r of reviews) {
    if (r.credited !== true) continue
    const key = reviewerKey(r)
    if (!key) continue
    const id = typeof r.reviewer === 'object' && r.reviewer ? r.reviewer.id : r.reviewer
    const name = (id != null ? nameOf(id) : r.reviewerName)?.trim()
    const kind = r.kind as ReviewKind
    if (!name || !KIND_ORDER.includes(kind)) continue
    const seen = byPerson.get(key)
    if (!seen || KIND_ORDER.indexOf(kind) < KIND_ORDER.indexOf(seen.kind)) {
      byPerson.set(key, { name, kind })
    }
  }
  return [...byPerson.values()]
}

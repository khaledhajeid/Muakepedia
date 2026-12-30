/*
 * The rules of the quarterly sample (P5-07a; Doc 2 §13.2): after publication, a random sample
 * of articles and terminology records is checked for complete metadata, sources, working links
 * and consistent terminology, and the results go to the approving body, which adjusts the
 * procedures to the errors that recur.
 */

/** What each sampled item is judged on, as §13.2 lists it. */
export const SAMPLE_CHECKS = ['metadata', 'sources', 'links', 'terminology'] as const
export type SampleCheck = (typeof SAMPLE_CHECKS)[number]

export const SAMPLE_RESULTS = ['ok', 'issue', 'notApplicable'] as const
export type SampleResult = (typeof SAMPLE_RESULTS)[number]

/** What the server itself noticed on the day of the draw, for the person checking to look into. */
export const ARTICLE_FINDINGS = [
  'level',
  'code',
  'minReferences',
  'terms',
  'review',
  'disclosures',
  'media',
  'links',
  'metadata',
  'brokenLinks',
  'reviewOverdue',
] as const
export const TERM_FINDINGS = ['sources', 'definition', 'secondCheck', 'brokenLinks'] as const

/** Sizes used until the Super Admin sets others (Editorial standards). The documents give none. */
export const DEFAULT_SAMPLE = { articles: 10, terms: 20 }

export type SampleRow = Partial<Record<SampleCheck, SampleResult | null>> & { note?: string | null }

export const isChecked = (row: SampleRow) => SAMPLE_CHECKS.every((c) => row[c] != null)

/** Rows that keep a report from being closed: unfinished, or an error without a word on it. */
export const unfinished = (rows: readonly SampleRow[]): number =>
  rows.filter(
    (r) => !isChecked(r) || (SAMPLE_CHECKS.some((c) => r[c] === 'issue') && !r.note?.trim()),
  ).length

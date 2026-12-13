/*
 * The term base (P2-26; Doc 1 §8, Doc 2 §7, §15.3): concept-oriented, after ISO 704 and TBX.
 * A concept (MAC-) is the record: its definition and the definition's source, its field, scope
 * note and links to other concepts and to articles. Its terms (MAT-) are records of their own
 * (as SKOS-XL labels are): the Arabic forms, the original-language forms and abbreviations,
 * each preferred, alternate or proposed, with a category (what kind of term it is) and an
 * editorial status (how well it is documented), which are independent axes (Doc 1 §8.4).
 *
 * The rules of accuracy (Doc 1 §8.5, Doc 2 §7.2):
 * - "new" only with the search protocol that found nothing (databases, queries, date), and in
 *   which sense: new in the original language, in Arabic, in a usage, or revived;
 * - a coiner is named only with a source that shows it;
 * - a proposed Arabic equivalent is marked as such, never presented as the standard one;
 * - each sense of a term is its own concept;
 * - earlier definitions and equivalents are kept, dated, with their source (`concept-history`).
 *
 * Editorial statuses (Doc 2 table 9): documented (a definition from a verifiable source,
 * documented equivalents, reviewed by the terminology officer and a second checker), under
 * verification (recorded with a first source), proposed, disputed (sources disagree; the
 * positions are shown with their sources).
 */

export const CONCEPT_STATUSES = ['draft', 'active', 'deprecated', 'merged', 'split'] as const
export type ConceptStatus = (typeof CONCEPT_STATUSES)[number]

/** Concepts readers see: a draft is the team's until it is made active. */
export const PUBLIC_CONCEPT_STATUSES: readonly ConceptStatus[] = [
  'active',
  'deprecated',
  'merged',
  'split',
]

/** Statuses a concept moves to from each, besides staying put. Merged and split are final. */
const TRANSITIONS: Record<ConceptStatus, readonly ConceptStatus[]> = {
  // A draft is published or deleted; it is never retired before readers saw it.
  draft: ['active'],
  active: ['deprecated', 'merged', 'split'],
  deprecated: ['active'],
  merged: [],
  split: [],
}

export const canMoveConcept = (from: ConceptStatus, to: ConceptStatus): boolean =>
  from === to || TRANSITIONS[from].includes(to)

export const RETIRED_STATUSES: readonly ConceptStatus[] = ['deprecated', 'merged', 'split']

export const TERM_FORMS = ['arabic', 'original', 'abbreviation'] as const
export type TermForm = (typeof TERM_FORMS)[number]

export const TERM_USAGES = ['preferred', 'alternate', 'proposed'] as const
export type TermUsage = (typeof TERM_USAGES)[number]

/** Doc 1 table 10. */
export const TERM_CATEGORIES = ['stable', 'renewing', 'unstable', 'new'] as const
export type TermCategory = (typeof TERM_CATEGORIES)[number]

/** Doc 2 table 9. */
export const TERM_STATUSES = ['documented', 'verifying', 'proposed', 'disputed'] as const
export type TermStatus = (typeof TERM_STATUSES)[number]

/** Doc 1 §8.5 rule 1: in which sense a term is claimed to be new. */
export const NOVELTY_SENSES = ['original', 'arabic', 'usage', 'revived'] as const
export type NoveltySense = (typeof NOVELTY_SENSES)[number]

/** Doc 1 §8.7: the changes the history keeps. */
export const HISTORY_KINDS = [
  'definition',
  'equivalent',
  'merge',
  'split',
  'deprecation',
  'reinstatement',
] as const
export type HistoryKind = (typeof HISTORY_KINDS)[number]

const ARABIC_LETTER = /[ء-يٱ-ۓ]/
/** A BCP 47 language tag as the term base uses it: `en`, `fr`, `la`, `en-GB`, `zh-Hans`. */
const LANG_TAG = /^[a-z]{2,3}(?:-[A-Za-z]{2,4})?$/

const filled = (value: string | null | undefined) => Boolean(value?.trim())

/** The language a term is in: Arabic forms are `ar`, the others carry their own tag. */
export const termLang = (form: TermForm, lang: string | null | undefined): string =>
  form === 'arabic' ? 'ar' : (lang?.trim() ?? '')

/** Where a concept may hold only one preferred term: per form and language. */
export const preferredSlot = (form: TermForm, lang: string | null | undefined): string =>
  `${form}:${termLang(form, lang)}`

/* Concepts ------------------------------------------------------------------------------- */

export type ConceptFacts = {
  definition?: string | null
  definitionSource?: unknown
  teamAuthored?: boolean | null
  field?: unknown
  /** The concept has a preferred Arabic term. */
  preferredArabic: boolean
}

export const CONCEPT_GAPS = ['definition', 'definitionSource', 'field', 'preferredTerm'] as const
export type ConceptGap = (typeof CONCEPT_GAPS)[number]

/**
 * What a concept lacks to be made active (published): a definition with its source, or marked
 * as the team's own wording (Doc 2 §7.2 rule 2); its field; a preferred Arabic term.
 */
export function conceptGaps(c: ConceptFacts): ConceptGap[] {
  const gaps: ConceptGap[] = []
  if (!filled(c.definition)) gaps.push('definition')
  if (c.definitionSource == null && !c.teamAuthored) gaps.push('definitionSource')
  if (c.field == null) gaps.push('field')
  if (!c.preferredArabic) gaps.push('preferredTerm')
  return gaps
}

/** A definition taken from a source readers can check, as «موثّق» requires. */
export const verifiableDefinition = (
  c: Pick<ConceptFacts, 'definition' | 'definitionSource' | 'teamAuthored'>,
) => filled(c.definition) && c.definitionSource != null && !c.teamAuthored

/* Terms ---------------------------------------------------------------------------------- */

export type TermFacts = {
  text?: string | null
  form?: TermForm | null
  lang?: string | null
  usage?: TermUsage | null
  status?: TermStatus | null
  sources: number
  coiner?: string | null
  coinerSource?: unknown
  novelty?: {
    claimed?: boolean | null
    sense?: NoveltySense | null
    databases?: string | null
    queries?: string | null
    searchedAt?: string | null
  } | null
  disputeNote?: string | null
}

export const TERM_ERRORS = [
  'arabicText',
  'lang',
  'coinerSource',
  'noveltySense',
  'noveltyDatabases',
  'noveltyQueries',
  'noveltySearchedAt',
  'verifyingSource',
  'disputedSources',
  'disputeNote',
  'documentedSource',
  'documentedProposed',
] as const
export type TermError = (typeof TERM_ERRORS)[number]

/** Field each error is reported on. */
export const TERM_ERROR_PATHS: Record<TermError, string> = {
  arabicText: 'text',
  lang: 'lang',
  coinerSource: 'coinerSource',
  noveltySense: 'novelty.sense',
  noveltyDatabases: 'novelty.databases',
  noveltyQueries: 'novelty.queries',
  noveltySearchedAt: 'novelty.searchedAt',
  verifyingSource: 'sources',
  disputedSources: 'sources',
  disputeNote: 'disputeNote',
  documentedSource: 'sources',
  documentedProposed: 'usage',
}

/** The term's own rules (Doc 1 §8.5, Doc 2 §7): what is wrong with it as it would be saved. */
export function termErrors(t: TermFacts): TermError[] {
  const errors: TermError[] = []
  const form = t.form ?? 'arabic'
  if (form === 'arabic' && !ARABIC_LETTER.test(t.text ?? '')) errors.push('arabicText')
  if (form !== 'arabic' && !LANG_TAG.test(t.lang?.trim() ?? '')) errors.push('lang')
  if (filled(t.coiner) && t.coinerSource == null) errors.push('coinerSource')
  if (t.novelty?.claimed) {
    if (!t.novelty.sense) errors.push('noveltySense')
    if (!filled(t.novelty.databases)) errors.push('noveltyDatabases')
    if (!filled(t.novelty.queries)) errors.push('noveltyQueries')
    if (!t.novelty.searchedAt) errors.push('noveltySearchedAt')
  }
  switch (t.status) {
    case 'verifying':
      if (t.sources < 1) errors.push('verifyingSource')
      break
    case 'disputed':
      // The positions are shown with their sources: at least two of them.
      if (t.sources < 2) errors.push('disputedSources')
      if (!filled(t.disputeNote)) errors.push('disputeNote')
      break
    case 'documented':
      if (t.sources < 1) errors.push('documentedSource')
      if (t.usage === 'proposed') errors.push('documentedProposed')
      break
  }
  return errors
}

/**
 * A change that undoes a term's documentation: what the officer and the second checker
 * looked at (its wording, form, language, concept or sources). Its usage is the concept's
 * choice among its terms and may change without a new check, except to «proposed», which a
 * documented term can't be (`documentedProposed`).
 */
export function substantiveChange(
  prev: Partial<Record<'text' | 'form' | 'lang' | 'concept', unknown>> & {
    sources?: unknown[] | null
  },
  next: typeof prev,
): boolean {
  const same = (a: unknown, b: unknown) => (a ?? null) === (b ?? null)
  const ids = (v: unknown[] | null | undefined) =>
    [...(v ?? [])]
      .map((x) => String(x))
      .sort()
      .join(',')
  return (
    !same(prev.text, next.text) ||
    !same(prev.form, next.form) ||
    !same(prev.lang, next.lang) ||
    !same(prev.concept, next.concept) ||
    ids(prev.sources) !== ids(next.sources)
  )
}

/* Article level D ------------------------------------------------------------------------ */

/**
 * Doc 2 §5 (level D): one reference, plus one for each Arabic equivalent of the concepts the
 * article documents (the concepts that list it). Other levels keep their standard.
 */
export function withEquivalents<T extends { minReferences: number }>(
  level: string | null | undefined,
  standard: T,
  arabicEquivalents: number,
): T {
  if (level !== 'D') return standard
  return { ...standard, minReferences: standard.minReferences + Math.max(0, arabicEquivalents) }
}

/** Terms of published concepts with at least one source, of all of them (Doc 1 table 17). */
export function termSourcesOf(rows: { sources?: unknown[] | null }[]): { met: number; of: number } {
  return { met: rows.filter((r) => (r.sources ?? []).length > 0).length, of: rows.length }
}

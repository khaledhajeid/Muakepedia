/*
 * Research dossiers (P2-27; Doc 1 §6–7, Doc 2 §4): the dossier (MAD-) is the unit of
 * production, not the article. Each is a document of seven sections (Doc 1 table 5) and goes
 * through a lifecycle (Doc 1 §6.3) whose two «approved» states are gates crossed only by a
 * recorded decision of scientific leadership (the Super Admin): selection, after independent
 * assessments against the selection model (Doc 1 table 6, §7.2), and production, once the
 * dossier is built. Decisions, negative ones included, are kept (Doc 1 §7.3).
 *
 * Numbers the documents mark as proposals (the criteria's weights, the threshold, the lowest
 * criterion score, the number of assessors) are settings of the `EditorialStandards` global.
 */

export const DOSSIER_STATUSES = [
  'proposed',
  'approvedForSelection',
  'building',
  'approvedForProduction',
  'inProduction',
  'complete',
  'updating',
  'rejected',
] as const
export type DossierStatus = (typeof DOSSIER_STATUSES)[number]

/** Statuses a dossier moves to from each, besides staying put. */
const TRANSITIONS: Record<DossierStatus, readonly DossierStatus[]> = {
  proposed: ['approvedForSelection', 'rejected'],
  approvedForSelection: ['building'],
  building: ['approvedForProduction'],
  approvedForProduction: ['inProduction'],
  inProduction: ['complete'],
  complete: ['updating'],
  updating: ['complete'],
  // A rejected proposal stays on record; a topic raised again is a new proposal.
  rejected: [],
}

export const canMoveDossier = (from: DossierStatus, to: DossierStatus): boolean =>
  from === to || TRANSITIONS[from].includes(to)

/** Reached only through a leadership decision (`dossier-decisions`), never by editing. */
export const GATED_STATUSES: readonly DossierStatus[] = [
  'approvedForSelection',
  'approvedForProduction',
  'rejected',
]

/**
 * Dossiers past the production gate: articles are produced in them (Doc 1 §6.1), so an
 * article's primary dossier is one of these when it is published (checklist item 1).
 */
export const PRODUCTION_STATUSES: readonly DossierStatus[] = [
  'approvedForProduction',
  'inProduction',
  'complete',
  'updating',
]

/** Dossiers readers see (Doc 2 §4.5): their scope, rationale and exclusions are announced. */
export const PUBLIC_DOSSIER_STATUSES = PRODUCTION_STATUSES

/** Doc 1 table 5, in order. The scope section holds what is included and what is excluded. */
export const DOSSIER_SECTIONS = [
  'rationale',
  'scope',
  'scientificMap',
  'researchQuestions',
  'terminologyMap',
  'encyclopedicPlan',
  'productionPlan',
] as const
export type DossierSection = (typeof DOSSIER_SECTIONS)[number]

/** The fields a dossier fills; `exclusions` belongs to the scope section. */
export type DossierText = Partial<
  Record<DossierSection | 'exclusions', string | null | undefined>
> & {
  field?: number | null
}

const filled = (value: string | null | undefined) => Boolean(value?.trim())

/** Sections still empty, in table order: the production gate needs none. */
export function sectionGaps(d: DossierText): (DossierSection | 'exclusions' | 'field')[] {
  const gaps: (DossierSection | 'exclusions' | 'field')[] = []
  for (const section of DOSSIER_SECTIONS) {
    if (!filled(d[section])) gaps.push(section)
    if (section === 'scope' && !filled(d.exclusions)) gaps.push('exclusions')
  }
  if (d.field == null) gaps.push('field')
  return gaps
}

/** Doc 1 table 6, in order. */
export const CRITERIA = [
  'significance',
  'arabicNeed',
  'currency',
  'terminology',
  'feasibility',
  'outreach',
] as const
export type Criterion = (typeof CRITERIA)[number]

export type SelectionSettings = {
  /** Each criterion's weight; they add up to 100. */
  weights: Record<Criterion, number>
  /** Lowest weighted score (out of 100) for selection. */
  threshold: number
  /** Lowest mean score (1–5) any criterion may have. */
  minCriterion: number
  /** Fewest independent assessments before a decision. */
  minAssessors: number
}

/** Doc 1 table 6 and §7.2: proposed values, calibrated after the first dossiers. */
export const DEFAULT_SELECTION: SelectionSettings = {
  weights: {
    significance: 20,
    arabicNeed: 20,
    currency: 15,
    terminology: 20,
    feasibility: 15,
    outreach: 10,
  },
  threshold: 65,
  minCriterion: 2,
  minAssessors: 2,
}

export const SCORE_MIN = 1
export const SCORE_MAX = 5

export type Scores = Partial<Record<Criterion, number | null | undefined>>

export const isScore = (n: unknown): n is number =>
  typeof n === 'number' && Number.isInteger(n) && n >= SCORE_MIN && n <= SCORE_MAX

const round1 = (n: number) => Math.round(n * 10) / 10

/**
 * Doc 1 §7.2 step 2: each score as a share of 5 times its criterion's weight, summed, out of
 * 100. Weights that don't add up to 100 are scaled to; a criterion not scored counts as 0.
 */
export function weightedScore(scores: Scores, weights: Record<Criterion, number>): number {
  const total = CRITERIA.reduce((sum, c) => sum + Math.max(0, weights[c] ?? 0), 0)
  if (total <= 0) return 0
  const raw = CRITERIA.reduce(
    (sum, c) => sum + ((isScore(scores[c]) ? scores[c]! : 0) / SCORE_MAX) * (weights[c] ?? 0),
    0,
  )
  return round1((raw / total) * 100)
}

export type Standing = {
  /** Assessments counted. */
  count: number
  /** Mean weighted score of the assessments, out of 100; null with none. */
  score: number | null
  /** Each criterion's mean score (1–5). */
  means: Partial<Record<Criterion, number>>
  /** The criterion with the lowest mean, and that mean. */
  lowest: { criterion: Criterion; mean: number } | null
  enoughAssessors: boolean
  meetsThreshold: boolean
  meetsCriteria: boolean
  /** All three: selection may be approved. */
  meets: boolean
}

/**
 * Where a proposal stands against the selection model (Doc 1 §7.2 step 3): enough
 * independent assessments, a mean weighted score at the threshold or above, and no
 * criterion's mean score below the lowest allowed.
 */
export function standingOf(assessments: Scores[], settings: SelectionSettings): Standing {
  const count = assessments.length
  const means: Partial<Record<Criterion, number>> = {}
  let lowest: Standing['lowest'] = null
  if (count) {
    for (const c of CRITERIA) {
      const mean = round1(assessments.reduce((s, a) => s + (isScore(a[c]) ? a[c]! : 0), 0) / count)
      means[c] = mean
      if (!lowest || mean < lowest.mean) lowest = { criterion: c, mean }
    }
  }
  const score = count
    ? round1(assessments.reduce((s, a) => s + weightedScore(a, settings.weights), 0) / count)
    : null
  const enoughAssessors = count >= Math.max(1, settings.minAssessors)
  const meetsThreshold = score != null && score >= settings.threshold
  const meetsCriteria = lowest != null && lowest.mean >= settings.minCriterion
  return {
    count,
    score,
    means,
    lowest,
    enoughAssessors,
    meetsThreshold,
    meetsCriteria,
    meets: enoughAssessors && meetsThreshold && meetsCriteria,
  }
}

export const DECISION_GATES = ['selection', 'production'] as const
export type DecisionGate = (typeof DECISION_GATES)[number]

/** Doc 2 §4.3: accept, reject or defer. */
export const DECISION_OUTCOMES = ['approve', 'reject', 'defer'] as const
export type DecisionOutcome = (typeof DECISION_OUTCOMES)[number]

/** The status a dossier must have for each gate's decision. */
export const GATE_FROM: Record<DecisionGate, DossierStatus> = {
  selection: 'proposed',
  production: 'building',
}

/**
 * Where a decision takes the dossier. A rejected selection closes the proposal; a production
 * decision other than approval leaves the dossier being built; a deferral changes nothing.
 */
export function statusAfter(gate: DecisionGate, outcome: DecisionOutcome): DossierStatus | null {
  if (outcome === 'approve')
    return gate === 'selection' ? 'approvedForSelection' : 'approvedForProduction'
  if (outcome === 'reject' && gate === 'selection') return 'rejected'
  return null
}

/** `1.0` at completion, then a minor step after each update (Doc 1 §6.3: «مكتمل (إصدار 1.0)»). */
export function nextDossierVersion(current: string | null | undefined): string {
  const m = /^(\d+)\.(\d+)$/.exec(current ?? '')
  return m ? `${m[1]}.${Number(m[2]) + 1}` : '1.0'
}

/** An article's primary dossier allows publishing (checklist item 1). */
export const inProduction = (status: string | null | undefined): boolean =>
  PRODUCTION_STATUSES.includes(status as DossierStatus)

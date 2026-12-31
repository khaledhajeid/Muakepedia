import {
  CRITERIA,
  type Criterion,
  DEFAULT_SELECTION,
  type SelectionSettings,
} from '@/dossiers/rules'
import { ar } from '@/i18n/ar'
import type { SourceTier } from '@/lib/csl'

import { DEFAULT_SAMPLE } from './sampleChecks'

/*
 * The editorial standards per article level (P2-17): the numbers the documents set as
 * proposals to calibrate after the pilot dossier. The Super Admin edits them in the
 * `EditorialStandards` global (src/globals/EditorialStandards.ts); the defaults below are
 * the documents' own values, used until the global is first saved.
 */

/** The global's slug (src/globals/EditorialStandards.ts). */
export const STANDARDS_SLUG = 'editorial-standards' as const

/** Doc 1 §9.2, table 11: A تأصيلي رئيسي · B تخصصي · C فرعي · D مصطلحي/مرجعي. */
export const ARTICLE_LEVELS = ['A', 'B', 'C', 'D'] as const
export type ArticleLevel = (typeof ARTICLE_LEVELS)[number]

/**
 * How many of an article's references must come from the first source tier (Doc 2 §5.3,
 * table 5). `topTwo`: every reference from the first or second tier (level D).
 */
export const TIER_RULES = ['majority', 'half', 'one', 'topTwo'] as const
export type TierRule = (typeof TIER_RULES)[number]

export type LevelStandard = {
  /** Fewest references a published article of this level cites. */
  minReferences: number
  tierRule: TierRule
  /** Months between periodic reviews (Doc 2 §9.2, table 10); null: on a trigger only. */
  reviewMonths: number | null
  /** An annual review of a sample of the level's articles (level D). */
  annualSample: boolean
  /** Minimum sections (Doc 2 §11.1, table 12), the new article's outline. */
  sections: string[]
  /** Planning weight of a published item (Doc 1 §13.2, table 14), not a quality measure. */
  weight: number
}

export type Standards = {
  levels: Record<ArticleLevel, LevelStandard>
  /** The production goal (Doc 1 §13.2, table 17). */
  target: { items: number; by: string }
  /**
   * Fewest links an article has to others (P2-24; Doc 1 table 17, set after the pilot);
   * null: no minimum beyond an upper or lower article.
   */
  minRelations: number | null
  /** The dossier selection model (P2-27; Doc 1 table 6, §7.2). */
  selection: SelectionSettings
  /** Items drawn for each quarter's audit after publication (P5-07a; Doc 2 §13.2). */
  sample: { articles: number; terms: number }
}

/*
 * The references and notes close every article page on their own, so table 12's «مراجع»
 * is not a section of the body.
 */
export const DEFAULT_STANDARDS: Standards = {
  levels: {
    A: {
      minReferences: 10,
      tierRule: 'majority',
      reviewMonths: 12,
      annualSample: false,
      sections: [...ar.standards.defaultSections.A],
      weight: 5,
    },
    B: {
      minReferences: 6,
      tierRule: 'half',
      reviewMonths: 12,
      annualSample: false,
      sections: [...ar.standards.defaultSections.B],
      weight: 3,
    },
    C: {
      minReferences: 3,
      tierRule: 'one',
      reviewMonths: 18,
      annualSample: false,
      sections: [...ar.standards.defaultSections.C],
      weight: 2,
    },
    D: {
      minReferences: 1,
      tierRule: 'topTwo',
      reviewMonths: null,
      annualSample: true,
      sections: [...ar.standards.defaultSections.D],
      weight: 1,
    },
  },
  target: { items: 1000, by: '2027-06-30' },
  minRelations: null,
  selection: DEFAULT_SELECTION,
  sample: DEFAULT_SAMPLE,
}

/** How far ahead the review list looks for articles coming due. */
export const REVIEW_LOOKAHEAD_DAYS = 30

export const isArticleLevel = (value: unknown): value is ArticleLevel =>
  ARTICLE_LEVELS.includes(value as ArticleLevel)

/** Global tab names: Payload stores field names lowercased. */
export const levelKey = (level: ArticleLevel) => level.toLowerCase() as Lowercase<ArticleLevel>

type StoredLevel = {
  minReferences?: number | null
  tierRule?: string | null
  reviewMonths?: number | null
  annualSample?: boolean | null
  sections?: { title?: string | null }[] | null
  weight?: number | null
}

export type StoredStandards = Partial<Record<Lowercase<ArticleLevel>, StoredLevel | null>> & {
  targetItems?: number | null
  targetDate?: string | null
  minRelations?: number | null
  selectionWeights?: Partial<Record<Criterion, number | null>> | null
  selectionThreshold?: number | null
  selectionMinCriterion?: number | null
  selectionMinAssessors?: number | null
  sampleArticles?: number | null
  sampleTerms?: number | null
  updatedAt?: string | null
}

/** The selection model as saved, each value falling back to the documents' own. */
export function selectionFrom(stored: StoredStandards | null | undefined): SelectionSettings {
  const d = DEFAULT_SELECTION
  if (!stored?.updatedAt) return d
  const weights = { ...d.weights }
  for (const c of CRITERIA) {
    const w = stored.selectionWeights?.[c]
    if (typeof w === 'number') weights[c] = w
  }
  return {
    weights,
    threshold: stored.selectionThreshold ?? d.threshold,
    minCriterion: stored.selectionMinCriterion ?? d.minCriterion,
    minAssessors: stored.selectionMinAssessors ?? d.minAssessors,
  }
}

/**
 * The standards in force: the global as the Super Admin saved it, or the documents' values
 * while it has never been saved (a global with no row reads back empty).
 */
export function standardsFrom(stored: StoredStandards | null | undefined): Standards {
  if (!stored?.updatedAt) return DEFAULT_STANDARDS
  const levels = {} as Record<ArticleLevel, LevelStandard>
  for (const level of ARTICLE_LEVELS) {
    const s = stored[levelKey(level)] ?? {}
    const d = DEFAULT_STANDARDS.levels[level]
    levels[level] = {
      minReferences: s.minReferences ?? d.minReferences,
      tierRule: TIER_RULES.includes(s.tierRule as TierRule) ? (s.tierRule as TierRule) : d.tierRule,
      reviewMonths: s.reviewMonths ?? null,
      annualSample: Boolean(s.annualSample),
      sections: (s.sections ?? []).map((r) => (r.title ?? '').trim()).filter(Boolean),
      weight: s.weight ?? d.weight,
    }
  }
  return {
    levels,
    target: {
      items: stored.targetItems ?? DEFAULT_STANDARDS.target.items,
      by: stored.targetDate?.slice(0, 10) ?? DEFAULT_STANDARDS.target.by,
    },
    minRelations: stored.minRelations ?? null,
    selection: selectionFrom(stored),
    sample: {
      articles: stored.sampleArticles ?? DEFAULT_SAMPLE.articles,
      terms: stored.sampleTerms ?? DEFAULT_SAMPLE.terms,
    },
  }
}

export type ReferenceCheck = {
  /** At least the level's number of references. */
  count: boolean
  /** The level's tier rule holds. */
  tiers: boolean
}

/**
 * Whether an article's references meet its level (Doc 2 table 5). A reference with no tier
 * recorded counts as below the first tier.
 */
export function checkReferences(
  standard: Pick<LevelStandard, 'minReferences' | 'tierRule'>,
  tiers: (SourceTier | null | undefined)[],
): ReferenceCheck {
  const n = tiers.length
  const first = tiers.filter((t) => t === '1').length
  const ok = {
    majority: first * 2 > n,
    half: first * 2 >= n && n > 0,
    one: first >= 1,
    topTwo: n > 0 && tiers.every((t) => t === '1' || t === '2'),
  }[standard.tierRule]
  return { count: n >= standard.minReferences, tiers: ok }
}

/**
 * The next periodic review of an article reviewed (or published) on `from`, by its level's
 * interval; null for a level reviewed on a trigger only. Calendar months, in UTC; a day
 * missing from the target month (31 → 30 April) falls on that month's last day.
 */
export function reviewDueFrom(standard: Pick<LevelStandard, 'reviewMonths'>, from: Date) {
  if (!standard.reviewMonths) return null
  const y = from.getUTCFullYear()
  const m = from.getUTCMonth() + standard.reviewMonths
  const last = new Date(Date.UTC(y, m + 1, 0)).getUTCDate()
  return new Date(Date.UTC(y, m, Math.min(from.getUTCDate(), last))).toISOString()
}

/** The level's minimum sections as a body: an H2 and an empty paragraph each, right to left. */
export function sectionTemplate(sections: string[]) {
  const paragraph = (children: object[]) => ({
    type: 'paragraph',
    version: 1,
    direction: 'rtl',
    format: '',
    indent: 0,
    textFormat: 0,
    textStyle: '',
    children,
  })
  return {
    root: {
      type: 'root',
      version: 1,
      direction: 'rtl',
      format: '',
      indent: 0,
      children: sections.flatMap((title) => [
        {
          type: 'heading',
          tag: 'h2',
          version: 1,
          direction: 'rtl',
          format: '',
          indent: 0,
          children: [
            {
              type: 'text',
              text: title,
              version: 1,
              detail: 0,
              format: 0,
              mode: 'normal',
              style: '',
            },
          ],
        },
        paragraph([]),
      ]),
    },
  }
}

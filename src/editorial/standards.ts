/*
 * Editorial numbers the dashboard measures against, from the two founding documents. The
 * documents call several of them proposals to calibrate after the pilot dossier, so they
 * move to the `EditorialStandards` global (P2-17); until then they live here, in one place.
 */

export const ARTICLE_LEVELS = ['A', 'B', 'C', 'D'] as const
export type ArticleLevel = (typeof ARTICLE_LEVELS)[number]

/**
 * Planning weight of a published item by level (Doc 1 §13.2, table 14): a unit of planned
 * work, not a measure of the article's quality.
 */
export const LEVEL_WEIGHTS: Record<ArticleLevel, number> = { A: 5, B: 3, C: 2, D: 1 }

/**
 * Fewest references a published article of each level should cite (Doc 1, Doc 2 §5). Only
 * the count for now; the tier rule (how many must be primary sources) comes with P2-17.
 */
export const MIN_REFERENCES: Record<ArticleLevel, number> = { A: 10, B: 6, C: 3, D: 1 }

/** The production goal (Doc 1 §13.2, table 17): a thousand items by mid-2027. */
export const PRODUCTION_TARGET = { items: 1000, by: '2027-06-30' } as const

/** How far ahead the review list looks for articles coming due. */
export const REVIEW_LOOKAHEAD_DAYS = 30

export const isArticleLevel = (value: unknown): value is ArticleLevel =>
  ARTICLE_LEVELS.includes(value as ArticleLevel)

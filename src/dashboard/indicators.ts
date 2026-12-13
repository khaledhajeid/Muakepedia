import {
  ARTICLE_LEVELS,
  type ArticleLevel,
  checkReferences,
  isArticleLevel,
  type Standards,
} from '@/editorial/standards'
import { countRelations, meetsRelations, ownRows, type RelationRow } from '@/editorial/relations'
import type { SourceTier } from '@/lib/csl'
import type { Article } from '@/payload-types'
import { withEquivalents } from '@/terminology/rules'

/*
 * The production and quality figures (Doc 1 §13.2 and table 17), computed from the live
 * articles' level, references and publication date against the editorial standards in
 * force (EditorialStandards).
 */

export type LiveRow = Pick<
  Article,
  'id' | 'level' | 'references' | 'publishedAt' | 'versionNumber' | 'relations'
>

type LevelCount = { level: ArticleLevel; weight: number; items: number; units: number }

export type Production = {
  levels: LevelCount[]
  /** Published articles with no level yet: counted as items, weighing nothing. */
  unlevelled: number
  items: number
  units: number
  /** Published since the first of the current month (UTC). */
  thisMonth: number
  target: Standards['target']
}

export type Quality = {
  /**
   * Published articles with a level: how many meet both its minimum count and its tier
   * rule, and how many fall short on each (an article may fall short on both).
   */
  references: { met: number; of: number; unlevelled: number; fewer: number; tiers: number }
  /** Published articles whose current version has a signed quality checklist (P2-21). */
  checklist: { met: number; of: number }
  /**
   * Published articles with an upper or lower published article and at least the
   * standards' minimum links to published articles (P2-24).
   */
  links: { met: number; of: number }
  /** Terms of published concepts with a verifiable source (P2-26). */
  terms: { met: number; of: number }
}

/** Links between published articles, counted for each from both ends. */
export function linksOf(rows: LiveRow[], min: number | null): { met: number; of: number } {
  const live = new Set(rows.map((r) => r.id))
  const all: RelationRow[] = rows
    .flatMap((r) => ownRows(r.id, r.relations))
    .filter((r) => live.has(r.to))
  const by = new Map<number, RelationRow[]>()
  for (const r of all) {
    for (const end of [r.from, r.to]) by.set(end, [...(by.get(end) ?? []), r])
  }
  return {
    met: rows.filter((r) => meetsRelations(countRelations(by.get(r.id) ?? [], r.id), min)).length,
    of: rows.length,
  }
}

/** How a signed checklist is looked up: the article and the version it was signed for. */
export const signedKey = (article: number | string, version: string | null | undefined) =>
  `${article}:${version ?? ''}`

export function productionOf(rows: LiveRow[], standards: Standards, now = new Date()): Production {
  const monthStart = Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), 1)
  const levels = ARTICLE_LEVELS.map((level) => {
    const weight = standards.levels[level].weight
    const items = rows.filter((r) => r.level === level).length
    return { level, weight, items, units: items * weight }
  })
  return {
    levels,
    unlevelled: rows.filter((r) => !isArticleLevel(r.level)).length,
    items: rows.length,
    units: levels.reduce((sum, l) => sum + l.units, 0),
    thisMonth: rows.filter((r) => r.publishedAt && Date.parse(r.publishedAt) >= monthStart).length,
    target: standards.target,
  }
}

const refId = (r: NonNullable<LiveRow['references']>[number]) =>
  typeof r === 'object' && r ? r.id : r

/**
 * `tiers`: each cited reference's source tier, by id. `signed`: the article versions with a
 * signed checklist (`signedKey`).
 */
export function qualityOf(
  rows: LiveRow[],
  standards: Standards,
  tiers: Map<number, SourceTier | null>,
  signed: Set<string> = new Set(),
  /** Arabic equivalents of the concepts each article documents (level D's minimum). */
  equivalents: Map<number, number> = new Map(),
  terms: { met: number; of: number } = { met: 0, of: 0 },
): Quality {
  const levelled = rows.filter((r) => isArticleLevel(r.level))
  let met = 0
  let fewer = 0
  let short = 0
  for (const row of levelled) {
    const cited = (row.references ?? []).map((r) => tiers.get(refId(r) as number) ?? null)
    const standard = withEquivalents(
      row.level,
      standards.levels[row.level as ArticleLevel],
      equivalents.get(row.id) ?? 0,
    )
    const check = checkReferences(standard, cited)
    if (check.count && check.tiers) met++
    if (!check.count) fewer++
    if (!check.tiers) short++
  }
  return {
    references: {
      met,
      of: levelled.length,
      unlevelled: rows.length - levelled.length,
      fewer,
      tiers: short,
    },
    checklist: {
      met: rows.filter((r) => signed.has(signedKey(r.id, r.versionNumber))).length,
      of: rows.length,
    },
    links: linksOf(rows, standards.minRelations),
    terms,
  }
}

import {
  ARTICLE_LEVELS,
  type ArticleLevel,
  isArticleLevel,
  LEVEL_WEIGHTS,
  MIN_REFERENCES,
} from '@/editorial/standards'
import type { Article } from '@/payload-types'

/*
 * The production and quality figures (Doc 1 §13.2 and table 17), computed from the live
 * articles' level, references and publication date.
 */

export type LiveRow = Pick<Article, 'level' | 'references' | 'publishedAt'>

type LevelCount = { level: ArticleLevel; items: number; units: number }

export type Production = {
  levels: LevelCount[]
  /** Published articles with no level yet: counted as items, weighing nothing. */
  unlevelled: number
  items: number
  units: number
  /** Published since the first of the current month (UTC). */
  thisMonth: number
}

export type Quality = {
  /** Published articles with a level meeting that level's minimum reference count. */
  references: { met: number; of: number; unlevelled: number }
}

export function productionOf(rows: LiveRow[], now = new Date()): Production {
  const monthStart = Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), 1)
  const levels = ARTICLE_LEVELS.map((level) => {
    const items = rows.filter((r) => r.level === level).length
    return { level, items, units: items * LEVEL_WEIGHTS[level] }
  })
  return {
    levels,
    unlevelled: rows.filter((r) => !isArticleLevel(r.level)).length,
    items: rows.length,
    units: levels.reduce((sum, l) => sum + l.units, 0),
    thisMonth: rows.filter((r) => r.publishedAt && Date.parse(r.publishedAt) >= monthStart).length,
  }
}

export function qualityOf(rows: LiveRow[]): Quality {
  const levelled = rows.filter((r) => isArticleLevel(r.level))
  const met = levelled.filter(
    (r) => (r.references?.length ?? 0) >= MIN_REFERENCES[r.level as ArticleLevel],
  ).length
  return {
    references: { met, of: levelled.length, unlevelled: rows.length - levelled.length },
  }
}

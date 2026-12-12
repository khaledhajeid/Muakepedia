/*
 * Article relations (P2-24; Doc 1 assumption 6, Doc 2 §10 and Appendix A item 13): typed
 * links between articles, upward (the broader article), downward (a narrower one) and
 * associative (related). An article records its links in its own `relations` field, so
 * they are drafted, reviewed, published and cited with its versions. Each link is read
 * from both ends: when published article B lists A as broader, A shows B as narrower.
 *
 * The checklist asks that an article's upper and lower articles be set: a published
 * article needs at least one upward or downward link, and at least the minimum number of
 * links the editorial standards set after the pilot (blank: no further minimum).
 */

export const RELATION_TYPES = ['broader', 'narrower', 'related'] as const
export type RelationType = (typeof RELATION_TYPES)[number]

export const isRelationType = (value: unknown): value is RelationType =>
  RELATION_TYPES.includes(value as RelationType)

/** The same link read from its other end. */
export const inverse = (type: RelationType): RelationType =>
  type === 'broader' ? 'narrower' : type === 'narrower' ? 'broader' : 'related'

export type RelationRow = { from: number; to: number; type: RelationType }

/** The link as `article` sees it: the other article and what it is to this one. */
export function relativeTo(
  row: RelationRow,
  article: number,
): { other: number; type: RelationType } | null {
  if (row.from === article) return { other: row.to, type: row.type }
  if (row.to === article) return { other: row.from, type: inverse(row.type) }
  return null
}

/**
 * A hierarchical link as child → parent (the narrower article and the broader one); null
 * for an associative link.
 */
export function asParentEdge(row: RelationRow): { child: number; parent: number } | null {
  if (row.type === 'broader') return { child: row.from, parent: row.to }
  if (row.type === 'narrower') return { child: row.to, parent: row.from }
  return null
}

export type RelationCounts = Record<RelationType, number> & { total: number }

/**
 * The article's links counted by type as it sees them, once per other article (its own
 * entry first: the same link recorded at both ends counts once).
 */
export function countRelations(rows: RelationRow[], article: number): RelationCounts {
  const counts: RelationCounts = { broader: 0, narrower: 0, related: 0, total: 0 }
  const seen = new Set<number>()
  const own = rows.filter((r) => r.from === article)
  for (const row of [...own, ...rows.filter((r) => r.from !== article)]) {
    const rel = relativeTo(row, article)
    if (!rel || rel.other === article || seen.has(rel.other)) continue
    seen.add(rel.other)
    counts[rel.type]++
    counts.total++
  }
  return counts
}

/** A `relations` entry as stored or submitted. */
export type RelationEntry = {
  article?: number | { id: number } | null
  type?: string | null
}

const idOf = (value: RelationEntry['article']): number | null =>
  value == null ? null : typeof value === 'object' ? value.id : value

/** An article's own entries as links from it (incomplete entries left out). */
export function ownRows(
  article: number,
  entries: RelationEntry[] | null | undefined,
): RelationRow[] {
  return (entries ?? []).flatMap((e) => {
    const to = idOf(e.article)
    return to != null && isRelationType(e.type) ? [{ from: article, to, type: e.type }] : []
  })
}

/** The articles listed more than once. */
export function duplicates(rows: RelationRow[]): number[] {
  const seen = new Set<number>()
  const dup = new Set<number>()
  for (const r of rows) (seen.has(r.to) ? dup : seen).add(r.to)
  return [...dup]
}

/**
 * Links from the article that contradict what the other article records about it: when B
 * lists A as broader, A may list B only as narrower. `theirs`: links from other articles.
 */
export function conflicts(own: RelationRow[], theirs: RelationRow[]): RelationRow[] {
  return own.filter((mine) =>
    theirs.some((r) => r.from === mine.to && r.to === mine.from && r.type !== inverse(mine.type)),
  )
}

/**
 * Whether the upward links put the article above itself. The links other than the
 * article's own form no circle already (each save checks), so a new circle runs through it.
 */
export function closesCircle(rows: RelationRow[], article: number): boolean {
  const parents = new Map<number, number[]>()
  for (const row of rows) {
    const edge = asParentEdge(row)
    if (!edge) continue
    parents.set(edge.child, [...(parents.get(edge.child) ?? []), edge.parent])
  }
  const seen = new Set<number>()
  const stack = [...(parents.get(article) ?? [])]
  while (stack.length) {
    const next = stack.pop()!
    if (next === article) return true
    if (seen.has(next)) continue
    seen.add(next)
    stack.push(...(parents.get(next) ?? []))
  }
  return false
}

/** An upward or downward link: the article has a place among the others. */
export const hasHierarchy = (counts: RelationCounts) => counts.broader + counts.narrower > 0

/** Item 13 and Doc 1 table 17: placed among the others, and at least the minimum links. */
export const meetsRelations = (counts: RelationCounts, min: number | null) =>
  hasHierarchy(counts) && counts.total >= (min ?? 0)

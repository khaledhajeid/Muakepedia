/*
 * Structural rules of the classification tree (docs/reference/classification-methodology.pdf):
 * §4.1 five levels, §4.2 hierarchical relation types, §9.2 code format, §10 card,
 * §12.4 no deletion of nodes with material, §13.3 statuses. Pure functions, so the
 * collection hooks and the unit tests share one definition.
 */

/** §9.2: the `MAK-` prefix followed by three capital Latin letters. */
export const NODE_CODE = /^MAK-[A-Z]{3}$/

export const LEVELS = ['L1', 'L2', 'L3', 'L4', 'L5'] as const
export type Level = (typeof LEVELS)[number]

export const RELATION_TYPES = ['genusSpecies', 'wholePart', 'instance'] as const
export type RelationType = (typeof RELATION_TYPES)[number]

export const STATUSES = ['proposed', 'underReview', 'approved', 'archived'] as const
export type Status = (typeof STATUSES)[number]

export const ACTIVATIONS = ['active', 'listed'] as const
export type Activation = (typeof ACTIVATIONS)[number]

/** §13.2 / Table 19: L1–L3 changes are major (leadership), L4–L5 minor (knowledge engineer). */
export const MINOR_LEVELS: readonly Level[] = ['L4', 'L5']

export const levelNumber = (level: Level): number => LEVELS.indexOf(level) + 1

/** Trimmed and upper-cased, so `mak-nur ` and `MAK-NUR` are the same code. */
export const normalizeCode = (code: unknown): unknown =>
  typeof code === 'string' ? code.trim().toUpperCase() : code

export type PlacementParent = { id: number; level: Level; status?: Status | null } | null

export type PlacementIssue =
  'rootHasParent' | 'parentRequired' | 'relationRequired' | 'levelMismatch' | 'parentArchived'

/**
 * Checks a node's place in the tree (graded hierarchy, rule 2): a domain (L1) has no
 * parent; every other node sits exactly one level below its parent, under a typed
 * relation, and never under an archived node.
 */
export function placementIssues(
  level: Level,
  parent: PlacementParent,
  relationType: RelationType | null | undefined,
): { field: 'parent' | 'parentRelationType'; issue: PlacementIssue }[] {
  if (level === 'L1') {
    return parent ? [{ field: 'parent', issue: 'rootHasParent' }] : []
  }
  const issues: { field: 'parent' | 'parentRelationType'; issue: PlacementIssue }[] = []
  if (!parent) issues.push({ field: 'parent', issue: 'parentRequired' })
  else if (levelNumber(parent.level) !== levelNumber(level) - 1)
    issues.push({ field: 'parent', issue: 'levelMismatch' })
  else if (parent.status === 'archived') issues.push({ field: 'parent', issue: 'parentArchived' })
  if (!relationType) issues.push({ field: 'parentRelationType', issue: 'relationRequired' })
  return issues
}

/*
 * Knowledge links (§4.4, Table 8): typed, sub-properties of skos:related; the hierarchy
 * itself stays in `parent` (skos:broader/narrower), so a link never restates it.
 */
export const LINK_TYPES = [
  'foundational',
  'methodological',
  'applied',
  'thematic',
  'regional',
  'associative',
] as const
export type LinkType = (typeof LINK_TYPES)[number]

/** Links that read the same both ways, or (foundational) cannot run both ways. */
export const NO_REVERSE_LINKS: readonly LinkType[] = ['thematic', 'associative', 'foundational']

export type LinkEnd = { id: number; path?: string | null; status?: Status | null }

export type LinkIssue = 'selfLink' | 'hierarchyLink' | 'archivedEnd'

/** Structural checks on a link between two existing nodes. */
export function linkIssues(from: LinkEnd, to: LinkEnd): LinkIssue[] {
  if (from.id === to.id) return ['selfLink']
  const issues: LinkIssue[] = []
  const within = (a: LinkEnd, b: LinkEnd) => Boolean(a.path?.includes(`/${b.id}/`))
  if (within(from, to) || within(to, from)) issues.push('hierarchyLink')
  if (from.status === 'archived' || to.status === 'archived') issues.push('archivedEnd')
  return issues
}

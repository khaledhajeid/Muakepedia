import { normalizeArabic } from '@/lib/arabicNormalize'

import { type Level, levelNumber, LINK_TYPES, type LinkType } from './rules'

/*
 * The public classification tree (P3-03): the approved nodes as readers see them, nested,
 * with each node's count of public articles in its subtree, and the in-tree filter. Pure, so
 * the page, its client filter and the unit tests share one definition.
 */

export type PublicNode = {
  id: number
  code: string
  nameAr: string
  nameEn: string
  level: Level
  parent: number | null
  synonyms: string[]
  /** Public articles whose primary node is this node or one below it. */
  count: number
}

export type TreeBranch = PublicNode & { children: TreeBranch[] }

/** A node's id from a relationship value, populated or not. */
export const idOf = (value: number | { id: number } | null | undefined): number | null =>
  value == null ? null : typeof value === 'object' ? value.id : value

/** Ids in a materialized path (`/3/17/42/` → [3, 17, 42]). */
export const pathIds = (path: string | null | undefined): number[] =>
  (path ?? '')
    .split('/')
    .filter(Boolean)
    .map(Number)
    .filter((n) => Number.isInteger(n))

/**
 * Article counts per node over the subtree: each article counts once at its primary node
 * and at every ancestor on that node's path.
 */
export function subtreeCounts(
  articleNodes: (number | null)[],
  paths: Map<number, string | null | undefined>,
): Map<number, number> {
  const counts = new Map<number, number>()
  for (const nodeId of articleNodes) {
    if (nodeId == null) continue
    const ids = pathIds(paths.get(nodeId))
    for (const id of ids.length ? ids : [nodeId]) counts.set(id, (counts.get(id) ?? 0) + 1)
  }
  return counts
}

/** Entry order: the seeded tree's is the methodology's own (domains as in its Table 9). */
const byEntry = (a: PublicNode, b: PublicNode) => a.id - b.id

/**
 * The nodes nested under their parents, domains first, siblings in entry order. A node whose
 * parent readers can't see (not approved) is left out with its subtree: the tree shows only
 * what hangs from a public domain.
 */
export function buildTree(nodes: PublicNode[]): TreeBranch[] {
  const branches = new Map(nodes.map((n) => [n.id, { ...n, children: [] as TreeBranch[] }]))
  const roots: TreeBranch[] = []
  for (const branch of [...branches.values()].sort(byEntry)) {
    if (branch.level === 'L1') roots.push(branch)
    else if (branch.parent != null) branches.get(branch.parent)?.children.push(branch)
  }
  return roots
}

/** Every node reachable from the domains, in reading order (depth first). */
export function flatten(tree: TreeBranch[]): TreeBranch[] {
  return tree.flatMap((b) => [b, ...flatten(b.children)])
}

/** The ancestors' names of a node, domain first, for a filter result's context. */
export function ancestry(node: PublicNode, byId: Map<number, PublicNode>): PublicNode[] {
  const out: PublicNode[] = []
  let parent = node.parent != null ? byId.get(node.parent) : undefined
  for (let guard = 0; parent && guard < 5; guard++) {
    out.unshift(parent)
    parent = parent.parent != null ? byId.get(parent.parent) : undefined
  }
  return out
}

/** The filter's text as compared: Arabic spelling variants folded, Latin lower-cased. */
export const filterKey = (value: string) => normalizeArabic(value)

/**
 * Nodes matching a filter: its words all found in the Arabic or English name, a synonym or
 * the code. Results keep the tree's reading order; shallower levels first would scatter it.
 */
export function matchNodes(nodes: PublicNode[], query: string): PublicNode[] {
  const words = filterKey(query).split(' ').filter(Boolean)
  if (!words.length) return []
  return nodes.filter((n) => {
    const hay = filterKey([n.nameAr, n.nameEn, n.code, ...n.synonyms].join(' '))
    return words.every((w) => hay.includes(w))
  })
}

export const depthOf = (node: Pick<PublicNode, 'level'>) => levelNumber(node.level) - 1

/** A knowledge link as read from one node's page. */
export type NodeLinkRow = {
  from: number
  to: number
  type: LinkType
  note?: string | null
}

/** Links that read the same from either end (Table 8); the others run one way. */
const SYMMETRIC: readonly LinkType[] = ['thematic', 'associative']

export type PageLink = { node: PublicNode; type: LinkType; note: string | null }

/**
 * A node's knowledge links, split by direction: those it makes (and symmetric ones, which
 * read the same from either end), and directional ones other nodes make to it. Links to a
 * node readers can't see are left out; each list follows the methodology's order of types,
 * then the tree's reading order.
 */
export function pageLinks(
  nodeId: number,
  rows: NodeLinkRow[],
  byId: Map<number, PublicNode>,
  order: Map<number, number>,
): { links: PageLink[]; linkedFrom: PageLink[] } {
  const links: PageLink[] = []
  const linkedFrom: PageLink[] = []
  for (const row of rows) {
    const outgoing = row.from === nodeId
    const other = byId.get(outgoing ? row.to : row.from)
    if (!other || other.id === nodeId) continue
    const link = { node: other, type: row.type, note: row.note?.trim() || null }
    if (outgoing || SYMMETRIC.includes(row.type)) links.push(link)
    else linkedFrom.push(link)
  }
  const sort = (a: PageLink, b: PageLink) =>
    LINK_TYPES.indexOf(a.type) - LINK_TYPES.indexOf(b.type) ||
    (order.get(a.node.id) ?? 0) - (order.get(b.node.id) ?? 0)
  return { links: links.sort(sort), linkedFrom: linkedFrom.sort(sort) }
}

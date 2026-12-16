import type { Payload } from 'payload'

import type { ClassificationNode } from '@/payload-types'
import {
  buildTree,
  flatten,
  idOf,
  type PublicNode,
  subtreeCounts,
  type TreeBranch,
} from '@/tree/public'

import { PUBLIC_ARTICLES } from './publicArticles'

export type PublicTree = {
  tree: TreeBranch[]
  /** The tree's nodes in reading order, for the filter. */
  nodes: PublicNode[]
  /** The release the nodes belong to (e.g. `0.1`), or null with no public node. */
  version: string | null
}

const visitor = { overrideAccess: false as const }

/**
 * The approved tree as a visitor reads it, with public article counts per subtree. Archived
 * nodes keep their own pages (P3-04) but leave the tree.
 */
export async function loadPublicTree(payload: Payload): Promise<PublicTree> {
  const { docs } = await payload.find({
    collection: 'classification-nodes',
    where: { status: { equals: 'approved' } },
    pagination: false,
    depth: 0,
    select: {
      code: true,
      nameAr: true,
      nameEn: true,
      level: true,
      parent: true,
      path: true,
      synonymsAr: true,
      treeVersion: true,
    },
    ...visitor,
  })
  const rows = docs as Pick<
    ClassificationNode,
    'id' | 'code' | 'nameAr' | 'nameEn' | 'level' | 'parent' | 'path' | 'synonymsAr' | 'treeVersion'
  >[]

  // Counts over every node an article may sit at, so a public article under a node readers
  // can't see still counts toward its public ancestors.
  const { docs: articles } = await payload.find({
    collection: 'articles',
    where: PUBLIC_ARTICLES,
    pagination: false,
    depth: 0,
    select: { primaryNode: true },
    ...visitor,
  })
  const primary = articles.map((a) => idOf(a.primaryNode as number | { id: number } | null))
  const paths = new Map(rows.map((n) => [n.id, n.path]))
  const missing = [...new Set(primary.filter((id): id is number => id != null && !paths.has(id)))]
  if (missing.length) {
    const { docs: others } = await payload.find({
      collection: 'classification-nodes',
      where: { id: { in: missing } },
      pagination: false,
      depth: 0,
      select: { path: true },
      ...visitor,
    })
    for (const n of others) paths.set(n.id, n.path)
  }
  const counts = subtreeCounts(primary, paths)

  const tree = buildTree(
    rows.map((n) => ({
      id: n.id,
      code: n.code,
      nameAr: n.nameAr,
      nameEn: n.nameEn,
      level: n.level,
      parent: idOf(n.parent as number | { id: number } | null),
      synonyms: (n.synonymsAr ?? []).map((s) => s.name).filter(Boolean),
      count: counts.get(n.id) ?? 0,
    })),
  )
  const versions = rows.map((n) => n.treeVersion).filter(Boolean)
  return {
    tree,
    nodes: flatten(tree).map(({ children: _children, ...node }) => node),
    version: versions.sort((a, b) => b.localeCompare(a, 'en', { numeric: true }))[0] ?? null,
  }
}

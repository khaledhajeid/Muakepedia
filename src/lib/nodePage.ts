import type { Payload, Where } from 'payload'

import type { ClassificationNode } from '@/payload-types'
import {
  ancestry,
  type NodeLinkRow,
  type PageLink,
  pageLinks,
  type PublicNode,
  type TreeBranch,
  flatten,
} from '@/tree/public'
import type { Level } from '@/tree/rules'

import { type ArticleTeaser, TEASER_SELECT, teaserOf, type TeaserRow } from './home'
import { PUBLIC_ARTICLES } from './publicArticles'
import { loadPublicTree } from './publicTree'

/*
 * A classification node's public page (P3-04), read as a visitor: its card (names,
 * definition, scope, what it includes and leaves out, sources), where it sits in the tree,
 * the branches below it, its knowledge links, and the articles placed at it or linked to it.
 */

export type NodeCard = {
  id: number
  code: string
  nameAr: string
  nameEn: string
  level: Level
  archived: boolean
  treeVersion: string | null
  definition: string | null
  definitionSource: string | null
  scope: string | null
  includes: string[]
  excludes: string[]
  synonyms: string[]
  alternatesEn: string[]
  sources: string[]
}

export type NodePage = {
  node: NodeCard
  /** Its ancestors, domain first. */
  trail: PublicNode[]
  /** Its approved branches, in entry order, each with its own article count. */
  children: PublicNode[]
  /** Public articles at this node or below it. */
  count: number
  links: PageLink[]
  linkedFrom: PageLink[]
  /** Public articles whose primary placement is this node, newest first. */
  articles: ArticleTeaser[]
  /** Public articles placed elsewhere that link to this node. */
  related: ArticleTeaser[]
}

const visitor = { overrideAccess: false as const }

/** Enough for any real node; a page listing more would want its own index (P3-14). */
const ARTICLE_LIMIT = 200

const texts = (items: { [key: string]: unknown }[] | null | undefined, key: string) =>
  (items ?? []).map((item) => String(item[key] ?? '').trim()).filter(Boolean)

const strip = (({ children: _children, ...node }: TreeBranch) => node) as (
  b: TreeBranch,
) => PublicNode

async function articlesWhere(payload: Payload, where: Where): Promise<ArticleTeaser[]> {
  const { docs } = await payload.find({
    collection: 'articles',
    where: { and: [PUBLIC_ARTICLES, where] },
    sort: '-publishedAt',
    limit: ARTICLE_LIMIT,
    depth: 0,
    select: TEASER_SELECT,
    ...visitor,
  })
  return (docs as TeaserRow[]).flatMap((r) => teaserOf(r) ?? [])
}

/** The page of a node readers can see (approved or archived), or null when they can't. */
export async function loadNodePage(payload: Payload, id: number): Promise<NodePage | null> {
  const row = (await payload
    .findByID({
      collection: 'classification-nodes',
      id,
      depth: 0,
      joins: false,
      select: {
        code: true,
        nameAr: true,
        nameEn: true,
        level: true,
        parent: true,
        status: true,
        treeVersion: true,
        definition: true,
        definitionSource: true,
        scope: true,
        includes: true,
        excludes: true,
        synonymsAr: true,
        alternatesEn: true,
        sources: true,
      },
      ...visitor,
    })
    .catch(() => null)) as ClassificationNode | null
  if (!row || (row.status !== 'approved' && row.status !== 'archived')) return null

  const { tree, nodes } = await loadPublicTree(payload)
  const byId = new Map(nodes.map((n) => [n.id, n]))
  const order = new Map(nodes.map((n, i) => [n.id, i]))
  const branch = flatten(tree).find((b) => b.id === id)
  const parent = typeof row.parent === 'object' ? (row.parent?.id ?? null) : (row.parent ?? null)
  const self: PublicNode = byId.get(id) ?? {
    id,
    code: row.code,
    nameAr: row.nameAr,
    nameEn: row.nameEn,
    level: row.level,
    parent,
    synonyms: [],
    count: 0,
  }

  const [{ docs: relations }, articles, related] = await Promise.all([
    payload.find({
      collection: 'node-relations',
      where: { or: [{ from: { equals: id } }, { to: { equals: id } }] },
      pagination: false,
      depth: 0,
      select: { from: true, to: true, type: true, note: true },
      ...visitor,
    }),
    articlesWhere(payload, { primaryNode: { equals: id } }),
    articlesWhere(payload, {
      and: [{ 'crossLinks.node': { equals: id } }, { primaryNode: { not_equals: id } }],
    }),
  ])
  const rows = relations.map((r) => ({
    from: typeof r.from === 'object' ? r.from.id : r.from,
    to: typeof r.to === 'object' ? r.to.id : r.to,
    type: r.type,
    note: r.note,
  })) as NodeLinkRow[]

  return {
    node: {
      id,
      code: row.code,
      nameAr: row.nameAr,
      nameEn: row.nameEn,
      level: row.level,
      archived: row.status === 'archived',
      treeVersion: row.treeVersion ?? null,
      definition: row.definition?.trim() || null,
      definitionSource: row.definitionSource?.trim() || null,
      scope: row.scope?.trim() || null,
      includes: texts(row.includes, 'item'),
      excludes: texts(row.excludes, 'item'),
      synonyms: texts(row.synonymsAr, 'name'),
      alternatesEn: texts(row.alternatesEn, 'name'),
      sources: texts(row.sources, 'citation'),
    },
    trail: ancestry(self, byId),
    children: (branch?.children ?? []).map(strip),
    // An archived node has left the tree: its count is the articles still placed at it.
    count: byId.has(id) ? self.count : articles.length,
    ...pageLinks(id, rows, byId, order),
    articles,
    related,
  }
}

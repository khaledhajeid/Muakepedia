import type { Payload, PayloadRequest, Where } from 'payload'

import { relationId } from '@/access/roles'
import { publishedRows } from '@/editorial/loadRelations'
import { ownRows, relativeTo, type RelationRow, type RelationType } from '@/editorial/relations'
import { isNotice } from '@/editorial/versions'
import { PUBLIC_ARTICLES } from '@/lib/publicArticles'
import { publicPaths } from '@/lib/publicPaths'
import { PUBLIC_DOSSIER_STATUSES } from '@/dossiers/rules'
import type { Article } from '@/payload-types'

/*
 * What closes an article's page after its references (P3-10; Doc 2 §10): where it sits among
 * the other entries — its upper, lower and related articles, its knowledge links to the tree
 * by type, its dossiers and the terms it uses — then who answers for it and what it declares,
 * and its versions with their corrections. Everything is read as readers would see it, also
 * on a staff preview: published articles, approved nodes, dossiers past the production gate,
 * published concepts.
 */

export type ApparatusLink = { href: string; title: string; code: string | null; note?: string }

export const CROSS_LINK_TYPES = [
  'foundational',
  'methodological',
  'applied',
  'thematic',
  'regional',
  'associative',
] as const
export type CrossLinkType = (typeof CROSS_LINK_TYPES)[number]

export type ArticleLinks = {
  relations: Record<RelationType, ApparatusLink[]>
  crossLinks: { type: CrossLinkType; links: ApparatusLink[] }[]
  dossier: ApparatusLink | null
  relatedDossiers: ApparatusLink[]
  terms: ApparatusLink[]
}

export const hasLinks = (links: ArticleLinks): boolean =>
  Object.values(links.relations).some((l) => l.length > 0) ||
  links.crossLinks.length > 0 ||
  links.dossier != null ||
  links.relatedDossiers.length > 0 ||
  links.terms.length > 0

type ChangelogEntry = NonNullable<Article['changelog']>[number]

/** The correction notice a version carries at its head: its own, when it is a notice. */
export function correctionNotice(
  changelog: Article['changelog'],
  version: string | null | undefined,
): ChangelogEntry | null {
  if (!version) return null
  const entry = (changelog ?? []).find((e) => e.version === version)
  return entry && isNotice(entry.kind) ? entry : null
}

/** Versions newest first, as the history lists them. */
export const versionHistory = (changelog: Article['changelog']): ChangelogEntry[] =>
  [...(changelog ?? [])].reverse()

/**
 * The article's links as it sees them, its own first: one entry per other article (the
 * same link recorded at both ends shows once, with this article's note).
 */
export function relationGroups(
  article: number,
  own: Article['relations'],
  incoming: RelationRow[],
  visible: Map<number, { href: string; title: string; code: string | null }>,
): Record<RelationType, ApparatusLink[]> {
  const groups: Record<RelationType, ApparatusLink[]> = { broader: [], narrower: [], related: [] }
  const notes = new Map<number, string>()
  for (const e of own ?? []) {
    const id = relationId(e.article)
    if (id != null && e.note?.trim()) notes.set(id, e.note.trim())
  }
  const seen = new Set<number>()
  for (const row of [...ownRows(article, own), ...incoming]) {
    const rel = relativeTo(row, article)
    if (!rel || rel.other === article || seen.has(rel.other)) continue
    const link = visible.get(rel.other)
    if (!link) continue
    seen.add(rel.other)
    const note = notes.get(rel.other)
    groups[rel.type].push(note ? { ...link, note } : link)
  }
  return groups
}

const unique = (ids: (number | null | undefined)[]): number[] => [
  ...new Set(ids.filter((id): id is number => id != null)),
]

/**
 * Loads the article's links. `conceptIds` are the concepts its body links to; the concepts
 * that list the article among theirs are added (that list is staff-only on the concept, so
 * it is matched as the server, and only the published concepts' names are read).
 */
export async function loadArticleLinks(
  payload: Payload,
  article: Pick<Article, 'id' | 'relations' | 'crossLinks' | 'primaryDossier' | 'relatedDossiers'>,
  req: PayloadRequest,
  conceptIds: number[] = [],
): Promise<ArticleLinks> {
  const common = { overrideAccess: false, depth: 0, pagination: false, req } as const
  const incoming = await publishedRows(req, [article.id])
  const otherIds = unique(
    [...ownRows(article.id, article.relations), ...incoming].map(
      (r) => relativeTo(r, article.id)?.other,
    ),
  ).filter((id) => id !== article.id)
  const crossLinks = (article.crossLinks ?? []).flatMap((c) => {
    const node = relationId(c.node)
    return node == null ? [] : [{ node, type: c.type, note: c.note?.trim() || undefined }]
  })
  const primaryDossier = relationId(article.primaryDossier ?? null)
  const dossierIds = unique([
    primaryDossier,
    ...(article.relatedDossiers ?? []).map((d) => relationId(d)),
  ])

  const listing = await payload.find({
    collection: 'concepts',
    where: { articles: { in: [article.id] } },
    pagination: false,
    depth: 0,
    overrideAccess: true,
    req,
    select: { code: true },
  })
  const allConcepts = unique([...conceptIds, ...listing.docs.map((c) => c.id)])

  const and = (...where: Where[]): Where => ({ and: where })
  const [articles, nodes, dossiers, concepts] = await Promise.all([
    otherIds.length
      ? payload.find({
          ...common,
          collection: 'articles',
          where: and({ id: { in: otherIds } }, PUBLIC_ARTICLES),
          select: { slug: true, titleAr: true, code: true },
        })
      : null,
    crossLinks.length
      ? payload.find({
          ...common,
          collection: 'classification-nodes',
          where: and(
            { id: { in: unique(crossLinks.map((c) => c.node)) } },
            { status: { equals: 'approved' } },
          ),
          select: { code: true, nameAr: true },
        })
      : null,
    dossierIds.length
      ? payload.find({
          ...common,
          collection: 'dossiers',
          where: and({ id: { in: dossierIds } }, { status: { in: [...PUBLIC_DOSSIER_STATUSES] } }),
          select: { code: true, titleAr: true },
        })
      : null,
    allConcepts.length
      ? payload.find({
          ...common,
          collection: 'concepts',
          where: and({ id: { in: allConcepts } }, { status: { in: ['active', 'deprecated'] } }),
          sort: 'nameAr',
          select: { code: true, nameAr: true },
        })
      : null,
  ])

  const visible = new Map(
    (articles?.docs ?? [])
      .filter((a) => a.slug)
      .map((a) => [
        a.id,
        { href: publicPaths.article(a.slug!), title: a.titleAr, code: a.code ?? null },
      ]),
  )
  const nodeById = new Map((nodes?.docs ?? []).map((n) => [n.id, n]))
  const byType = new Map<CrossLinkType, ApparatusLink[]>()
  const seenNodes = new Set<string>()
  for (const c of crossLinks) {
    const node = nodeById.get(c.node)
    if (!node?.code || seenNodes.has(`${c.type}-${node.id}`)) continue
    seenNodes.add(`${c.type}-${node.id}`)
    const link: ApparatusLink = {
      href: publicPaths.node(node.code),
      title: node.nameAr,
      code: node.code,
      ...(c.note ? { note: c.note } : {}),
    }
    byType.set(c.type, [...(byType.get(c.type) ?? []), link])
  }
  const dossierById = new Map(
    (dossiers?.docs ?? [])
      .filter((d) => d.code)
      .map((d) => [
        d.id,
        { href: publicPaths.dossier(d.code!), title: d.titleAr, code: d.code! } as ApparatusLink,
      ]),
  )

  return {
    relations: relationGroups(article.id, article.relations, incoming, visible),
    crossLinks: CROSS_LINK_TYPES.flatMap((type) => {
      const links = byType.get(type)
      return links?.length ? [{ type, links }] : []
    }),
    dossier: primaryDossier == null ? null : (dossierById.get(primaryDossier) ?? null),
    relatedDossiers: dossierIds
      .filter((id) => id !== primaryDossier)
      .flatMap((id) => dossierById.get(id) ?? []),
    terms: (concepts?.docs ?? [])
      .filter((c) => c.code)
      .map((c) => ({ href: publicPaths.concept(c.code!), title: c.nameAr, code: c.code! })),
  }
}

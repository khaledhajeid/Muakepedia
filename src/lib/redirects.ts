import type { Payload } from 'payload'

import { relationId } from '@/access/roles'
import { normalizeCode } from '@/tree/rules'

import { decodeSegment, normalizePath, publicPaths } from './publicPaths'

/*
 * Where an old or moved address leads (docs/PLAN.md §2, §5: codes and old links never
 * break; "delete" is archive + 301 or tombstone). Pages call these when they render:
 *
 * - An article's current slug renders it. An old slug (a `redirects` row written when the
 *   published slug changed) and its code link (`/a/MAA-…`) redirect to the current slug.
 * - A merged article (archived with `mergedInto`) redirects to the article it was merged
 *   into; an archived one without a target is gone (410, the tombstone page).
 * - A node's code renders its card, archived ones included; a merged node redirects to
 *   the node it was merged into.
 * - Any other path may have a hand-made `redirects` row (Super Admin).
 *
 * Targets are followed to their current address at request time, so renaming a target
 * never leaves a chain of redirects to fix. Chains through merges are followed a few steps
 * and loops end as not found.
 *
 * These read with access overridden and return only public addresses: an unpublished
 * article or unapproved node is never revealed, not even as a redirect target.
 */

export type Resolution =
  | { kind: 'article'; id: number }
  | { kind: 'node'; id: number }
  | { kind: 'redirect'; to: string }
  | { kind: 'gone' }
  | { kind: 'notFound' }

const MAX_HOPS = 5

const NOT_FOUND: Resolution = { kind: 'notFound' }
const GONE: Resolution = { kind: 'gone' }

type ArticleRow = {
  id: number
  slug?: string | null
  _status?: string | null
  archived?: boolean | null
  mergedInto?: unknown
}
type NodeRow = { id: number; code: string; status?: string | null; mergedInto?: unknown }

const ARTICLE_SELECT = { slug: true, _status: true, archived: true, mergedInto: true } as const
const NODE_SELECT = { code: true, status: true, mergedInto: true } as const

async function findArticle(payload: Payload, where: object): Promise<ArticleRow | null> {
  const { docs } = await payload.find({
    collection: 'articles',
    where: where as never,
    limit: 1,
    depth: 0,
    pagination: false,
    overrideAccess: true,
    select: ARTICLE_SELECT,
  })
  return (docs[0] as ArticleRow | undefined) ?? null
}

async function findNode(payload: Payload, where: object): Promise<NodeRow | null> {
  const { docs } = await payload.find({
    collection: 'classification-nodes',
    where: where as never,
    limit: 1,
    depth: 0,
    pagination: false,
    overrideAccess: true,
    select: NODE_SELECT,
  })
  return (docs[0] as NodeRow | undefined) ?? null
}

/** The live address an article leads to: its own, its merge target's, or none. */
async function articleDestination(
  payload: Payload,
  row: ArticleRow | null,
  hops = 0,
): Promise<Resolution> {
  if (!row || row._status !== 'published') return row ? NOT_FOUND : GONE
  if (!row.archived)
    return row.slug ? { kind: 'redirect', to: publicPaths.article(row.slug) } : NOT_FOUND
  const target = relationId(row.mergedInto as number | null)
  if (target == null || hops >= MAX_HOPS) return GONE
  return articleDestination(
    payload,
    await findArticle(payload, { id: { equals: target } }),
    hops + 1,
  )
}

/** The live address a node leads to: its own card (archived included) or its merge target's. */
async function nodeDestination(
  payload: Payload,
  row: NodeRow | null,
  hops = 0,
): Promise<Resolution> {
  if (!row) return GONE
  if (row.status === 'approved') return { kind: 'redirect', to: publicPaths.node(row.code) }
  if (row.status !== 'archived') return NOT_FOUND
  const target = relationId(row.mergedInto as number | null)
  if (target == null || hops >= MAX_HOPS)
    return { kind: 'redirect', to: publicPaths.node(row.code) }
  return nodeDestination(payload, await findNode(payload, { id: { equals: target } }), hops + 1)
}

type RedirectRow = {
  from: string
  targetType?: string | null
  toArticle?: unknown
  toNode?: unknown
  toPath?: string | null
}

async function findRedirect(payload: Payload, from: string): Promise<RedirectRow | null> {
  const { docs } = await payload.find({
    collection: 'redirects',
    where: { from: { equals: from } },
    limit: 1,
    depth: 0,
    pagination: false,
    overrideAccess: true,
  })
  return (docs[0] as RedirectRow | undefined) ?? null
}

/** Follows a redirect row (and rows chained by path) to a live address. */
async function redirectDestination(payload: Payload, path: string): Promise<Resolution | null> {
  const seen = new Set<string>()
  let current = path
  for (let hop = 0; hop <= MAX_HOPS; hop++) {
    if (seen.has(current)) return NOT_FOUND
    seen.add(current)
    const row = await findRedirect(payload, current)
    if (!row) return hop === 0 ? null : { kind: 'redirect', to: current }
    if (row.targetType === 'article') {
      const id = relationId(row.toArticle as number | null)
      return articleDestination(
        payload,
        id == null ? null : await findArticle(payload, { id: { equals: id } }),
      )
    }
    if (row.targetType === 'node') {
      const id = relationId(row.toNode as number | null)
      return nodeDestination(
        payload,
        id == null ? null : await findNode(payload, { id: { equals: id } }),
      )
    }
    // Re-checked on read: a row written outside the collection's hook stays on this site.
    const next = row.toPath ? normalizePath(row.toPath) : null
    if (!next) return GONE
    current = next
  }
  return NOT_FOUND
}

/** Drops a redirect that would send the visitor back to where they are. */
const away = (from: string, result: Resolution): Resolution =>
  result.kind === 'redirect' && result.to === from ? NOT_FOUND : result

/** `/مقالة/[slug]`: render the article, or where its old address leads. */
export async function resolveArticleSlug(payload: Payload, rawSlug: string): Promise<Resolution> {
  const slug = decodeSegment(rawSlug)
  if (!slug) return NOT_FOUND
  const path = publicPaths.article(slug)
  const row = await findArticle(payload, { slug: { equals: slug } })
  if (row?._status === 'published') {
    if (!row.archived) return { kind: 'article', id: row.id }
    return away(path, await articleDestination(payload, row))
  }
  return away(path, (await redirectDestination(payload, path)) ?? NOT_FOUND)
}

/** `/a/MAA-…`: the article's current address (codes are never reused). */
export async function resolveArticleCode(payload: Payload, rawCode: string): Promise<Resolution> {
  const code = decodeSegment(rawCode)?.toUpperCase()
  if (!code) return NOT_FOUND
  const row = await findArticle(payload, { code: { equals: code } })
  return row ? articleDestination(payload, row) : NOT_FOUND
}

/** `/التصنيف/[code]`: render the node's card, or redirect a merged node to its successor. */
export async function resolveNodeCode(payload: Payload, rawCode: string): Promise<Resolution> {
  const code = decodeSegment(rawCode)
  if (!code) return NOT_FOUND
  const row = await findNode(payload, { code: { equals: normalizeCode(code) } })
  if (!row) return NOT_FOUND
  if (row.status === 'approved') return { kind: 'node', id: row.id }
  if (row.status !== 'archived') return NOT_FOUND
  if (relationId(row.mergedInto as number | null) == null) return { kind: 'node', id: row.id }
  return away(publicPaths.node(row.code), await nodeDestination(payload, row))
}

/** Any other path that would 404: a hand-made redirect, if one exists. */
export async function resolvePath(payload: Payload, rawPath: string): Promise<Resolution> {
  const path = normalizePath(rawPath)
  if (!path) return NOT_FOUND
  return away(path, (await redirectDestination(payload, path)) ?? NOT_FOUND)
}

import type { Payload, Where } from 'payload'
import { cache } from 'react'

import { relationId } from '@/access/roles'
import { ARTICLE_CODE } from '@/lib/articleCode'
import { decodeSegment, publicPaths } from '@/lib/publicPaths'

export type Tombstone = {
  titleAr: string
  code: string | null
  /** Where it sat in the tree, when that node is still public. */
  node: { code: string; nameAr: string } | null
}

/**
 * What an archived article's addresses show (P3-19; docs/PLAN.md §5: "delete" is archive +
 * redirect or tombstone): its title and code, so the reader knows what the link pointed at,
 * and the node it sat under, as a way on. Only for an article that was public (its live row
 * published) and is archived; never anything of a draft. The caller has already resolved the
 * address as gone (no live article it was merged into).
 */
async function tombstoneFor(payload: Payload, where: Where): Promise<Tombstone | null> {
  const { docs } = await payload.find({
    collection: 'articles',
    where: { and: [where, { _status: { equals: 'published' } }, { archived: { equals: true } }] },
    limit: 1,
    depth: 0,
    pagination: false,
    overrideAccess: true,
    select: { titleAr: true, code: true, primaryNode: true },
  })
  const article = docs[0]
  if (!article) return null
  const nodeId = relationId(article.primaryNode ?? null)
  const nodes =
    nodeId == null
      ? []
      : (
          await payload.find({
            collection: 'classification-nodes',
            where: { and: [{ id: { equals: nodeId } }, { status: { equals: 'approved' } }] },
            limit: 1,
            depth: 0,
            pagination: false,
            overrideAccess: true,
            select: { code: true, nameAr: true },
          })
        ).docs
  const node = nodes[0]
  return {
    titleAr: article.titleAr,
    code: article.code ?? null,
    node: node ? { code: node.code, nameAr: node.nameAr } : null,
  }
}

/**
 * The tombstone for `/مقالة/[slug]`, by its current slug or an old one (the redirect row a
 * slug change left). Once per request: the metadata and the page both ask.
 */
export const loadTombstoneBySlug = cache(async (payload: Payload, rawSlug: string) => {
  const slug = decodeSegment(rawSlug)
  if (!slug) return null
  const own = await tombstoneFor(payload, { slug: { equals: slug } })
  if (own) return own
  const { docs } = await payload.find({
    collection: 'redirects',
    where: {
      and: [{ from: { equals: publicPaths.article(slug) } }, { targetType: { equals: 'article' } }],
    },
    limit: 1,
    depth: 0,
    pagination: false,
    overrideAccess: true,
    select: { toArticle: true },
  })
  const id = relationId((docs[0]?.toArticle as number | null | undefined) ?? null)
  return id == null ? null : tombstoneFor(payload, { id: { equals: id } })
})

/** The tombstone for `/a/MAA-…` and its versions. */
export const loadTombstoneByCode = cache(async (payload: Payload, rawCode: string) => {
  const code = decodeSegment(rawCode)?.toUpperCase()
  return code && ARTICLE_CODE.test(code) ? tombstoneFor(payload, { code: { equals: code } }) : null
})

/**
 * The tombstone for the address a not-found file is answering (`x-pathname`, set by the
 * proxy): `/مقالة/[slug]`, `/a/[code]` or `/a/[code]/v/[version]`. Null for any other path,
 * and for an article that isn't archived.
 */
export async function loadTombstoneForPath(
  payload: Payload,
  pathname: string | null,
): Promise<Tombstone | null> {
  const segments = (pathname ?? '').split('/')
  if (segments[0] !== '' || !segments[2]) return null
  if (segments.length === 3 && decodeSegment(segments[1]) === 'مقالة')
    return loadTombstoneBySlug(payload, segments[2])
  if (
    segments[1] === 'a' &&
    (segments.length === 3 || (segments.length === 5 && segments[3] === 'v'))
  )
    return loadTombstoneByCode(payload, segments[2])
  return null
}

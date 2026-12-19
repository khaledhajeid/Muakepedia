import {
  createLocalReq,
  type DataFromCollectionSlug,
  type Payload,
  type PayloadRequest,
  type SelectType,
} from 'payload'

import { relationId } from '@/access/roles'
import { PUBLIC_ARTICLES } from '@/lib/publicArticles'
import type { Article, ClassificationNode, Concept, Term } from '@/payload-types'
import { idOf, pathIds } from '@/tree/public'

import { articleDocument, conceptDocument, nodeDocument, type SearchDocument } from './documents'
import { synonymMatcher, type SynonymMatcher } from './synonyms'

/*
 * Reads every entry the way an anonymous visitor does (access rules applied, no draft), so the
 * index holds exactly what the site shows: an unpublished, archived or withdrawn article, a
 * draft or merged concept, a node not yet approved reads as nothing and leaves the index.
 */

/**
 * A visitor's request. Given the saving request, it reads inside that request's transaction
 * (the sync runs before the commit when it can't wait for the response: scripts, tests).
 */
export async function visitorReq(payload: Payload, within?: PayloadRequest) {
  const req = await createLocalReq({ context: { searchSync: false } }, payload)
  if (within?.transactionID) req.transactionID = within.transactionID
  return req
}

const visitor = (req: PayloadRequest) =>
  ({ req, overrideAccess: false, depth: 0, pagination: false }) as const

/**
 * One entry as a visitor reads it, or null. Never `findByID`: a miss throws there, and a
 * failed operation rolls back the transaction it joined, which is the save's own when the
 * sync runs inline.
 */
async function one<S extends 'articles' | 'concepts' | 'classification-nodes'>(
  payload: Payload,
  req: PayloadRequest,
  collection: S,
  id: number,
  select?: SelectType,
) {
  const { docs } = await payload.find({
    ...visitor(req),
    collection,
    where: { id: { equals: id } },
    limit: 1,
    ...(select ? { select } : {}),
  })
  return (docs[0] ?? null) as DataFromCollectionSlug<S> | null
}

type NodeRow = Pick<
  ClassificationNode,
  'id' | 'code' | 'path' | 'status' | 'nameAr' | 'nameEn' | 'synonymsAr' | 'alternatesEn'
>
type Placement = { codes: string[] }

/** What every document needs: placements and the synonyms, read once per sync. */
export type IndexContext = {
  payload: Payload
  req: PayloadRequest
  place: (nodeId: number | null) => Placement
  synonyms: SynonymMatcher
}

async function termsOf(payload: Payload, req: PayloadRequest, conceptIds: number[]) {
  const by = new Map<number, Term[]>()
  if (!conceptIds.length) return by
  const { docs } = await payload.find({
    ...visitor(req),
    collection: 'terms',
    where: { concept: { in: conceptIds } },
    select: { concept: true, text: true, form: true, usage: true },
  })
  for (const t of docs as Term[]) {
    const c = relationId(t.concept)
    if (c != null) by.set(c, [...(by.get(c) ?? []), t])
  }
  return by
}

/** A node's names; tolerates the partial or empty documents hooks receive. */
const nodeNames = (n: Partial<NodeRow>): string[] =>
  [
    n.nameAr,
    n.nameEn,
    ...(n.synonymsAr ?? []).map((s) => s?.name),
    ...(n.alternatesEn ?? []).map((s) => s?.name),
  ].filter((v): v is string => typeof v === 'string' && v.trim() !== '')

export async function indexContext(payload: Payload, req: PayloadRequest): Promise<IndexContext> {
  const [nodes, concepts] = await Promise.all([
    payload.find({
      ...visitor(req),
      collection: 'classification-nodes',
      select: {
        code: true,
        path: true,
        status: true,
        nameAr: true,
        nameEn: true,
        synonymsAr: true,
        alternatesEn: true,
      },
    }),
    payload.find({
      ...visitor(req),
      collection: 'concepts',
      where: { status: { not_equals: 'merged' } },
      select: { nameAr: true },
    }),
  ])
  const terms = await termsOf(
    payload,
    req,
    concepts.docs.map((c) => c.id),
  )
  const rows = nodes.docs as NodeRow[]
  const byId = new Map(rows.map((n) => [n.id, n]))

  const place = (nodeId: number | null): Placement => {
    const node = nodeId == null ? undefined : byId.get(nodeId)
    if (!node) return { codes: [] }
    const codes: string[] = []
    // A node readers can't see cuts the chain there.
    for (const id of [...pathIds(node.path).filter((n) => n !== node.id), node.id]) {
      const found = byId.get(id)
      if (!found) break
      codes.push(found.code)
    }
    return { codes }
  }

  const synonyms = synonymMatcher([
    ...(concepts.docs as Concept[]).map((c) => [
      c.nameAr,
      ...(terms.get(c.id) ?? []).map((t) => t.text),
    ]),
    ...rows.filter((n) => n.status === 'approved').map(nodeNames),
  ])
  return { payload, req, place, synonyms }
}

const ARTICLE_SELECT = {
  code: true,
  slug: true,
  titleAr: true,
  titleEn: true,
  summary: true,
  keywords: true,
  body: true,
  level: true,
  publishedAt: true,
  primaryNode: true,
  _status: true,
} as const

const toArticleDoc = (a: Article, ctx: IndexContext): SearchDocument | null =>
  a._status === 'published' && a.code && a.slug
    ? articleDocument(
        {
          id: a.id,
          code: a.code,
          slug: a.slug,
          titleAr: a.titleAr,
          titleEn: a.titleEn,
          summary: a.summary,
          keywords: a.keywords,
          body: a.body,
          level: a.level,
          publishedAt: a.publishedAt,
          placement: ctx.place(idOf(a.primaryNode as number | { id: number } | null)),
        },
        ctx.synonyms,
      )
    : null

const toConceptDoc = (c: Concept, terms: Term[], ctx: IndexContext): SearchDocument | null =>
  c.code && c.status !== 'merged'
    ? conceptDocument(
        {
          id: c.id,
          code: c.code,
          nameAr: c.nameAr,
          definition: c.definition,
          scopeNote: c.scopeNote,
          terms: terms.map((t) => ({ text: t.text, form: t.form, usage: t.usage })),
          placement: ctx.place(relationId(c.field ?? null)),
        },
        ctx.synonyms,
      )
    : null

const toNodeDoc = (n: ClassificationNode, ctx: IndexContext): SearchDocument | null =>
  n.status === 'approved'
    ? nodeDocument(
        {
          id: n.id,
          code: n.code,
          nameAr: n.nameAr,
          nameEn: n.nameEn,
          synonymsAr: (n.synonymsAr ?? []).map((s) => s.name),
          alternatesEn: (n.alternatesEn ?? []).map((s) => s.name),
          definition: n.definition,
          scope: n.scope,
          placement: ctx.place(n.id),
        },
        ctx.synonyms,
      )
    : null

/** One article's document, or null when readers can't read it. */
export async function articleDoc(ctx: IndexContext, id: number) {
  const a = await one(ctx.payload, ctx.req, 'articles', id, ARTICLE_SELECT)
  return a ? toArticleDoc(a, ctx) : null
}

export async function conceptDoc(ctx: IndexContext, id: number) {
  const c = await one(ctx.payload, ctx.req, 'concepts', id)
  if (!c) return null
  const terms = await termsOf(ctx.payload, ctx.req, [c.id])
  return toConceptDoc(c, terms.get(c.id) ?? [], ctx)
}

export async function nodeDoc(ctx: IndexContext, id: number) {
  const n = await one(ctx.payload, ctx.req, 'classification-nodes', id)
  return n ? toNodeDoc(n, ctx) : null
}

/** Ids of the public articles and concepts placed at any of these nodes. */
export async function placedAt(payload: Payload, req: PayloadRequest, nodeIds: number[]) {
  if (!nodeIds.length) return { articles: [], concepts: [] }
  const [articles, concepts] = await Promise.all([
    payload.find({
      ...visitor(req),
      collection: 'articles',
      where: { and: [PUBLIC_ARTICLES, { primaryNode: { in: nodeIds } }] },
      select: { code: true },
    }),
    payload.find({
      ...visitor(req),
      collection: 'concepts',
      where: { field: { in: nodeIds } },
      select: { code: true },
    }),
  ])
  return { articles: articles.docs.map((d) => d.id), concepts: concepts.docs.map((d) => d.id) }
}

/** Ids of a node and every node below it, whatever their status. */
export async function subtreeIds(payload: Payload, req: PayloadRequest, nodeId: number) {
  const { docs } = await payload.find({
    req,
    overrideAccess: true,
    depth: 0,
    pagination: false,
    collection: 'classification-nodes',
    where: { or: [{ id: { equals: nodeId } }, { path: { contains: `/${nodeId}/` } }] },
    select: { code: true },
  })
  return docs.map((d) => d.id)
}

/** Every name of a concept, public or not: the names whose mentions a change re-syncs. */
export async function conceptNames(payload: Payload, req: PayloadRequest, conceptId: number) {
  const [concept, terms] = await Promise.all([
    payload.find({
      req,
      overrideAccess: true,
      depth: 0,
      collection: 'concepts',
      where: { id: { equals: conceptId } },
      limit: 1,
      select: { nameAr: true },
    }),
    payload.find({
      req,
      overrideAccess: true,
      depth: 0,
      pagination: false,
      collection: 'terms',
      where: { concept: { equals: conceptId } },
      select: { text: true },
    }),
  ])
  return [concept.docs[0]?.nameAr, ...terms.docs.map((t) => t.text)].filter((n): n is string => !!n)
}

export { nodeNames }

const ARTICLE_BATCH = 100

/** Every document the index should hold, for a full rebuild. */
export async function loadAllDocuments(ctx: IndexContext) {
  const { payload, req } = ctx
  const docs: SearchDocument[] = []

  for (let page = 1; ; page++) {
    const res = await payload.find({
      req,
      overrideAccess: false,
      depth: 0,
      collection: 'articles',
      where: PUBLIC_ARTICLES,
      select: ARTICLE_SELECT,
      sort: 'id',
      limit: ARTICLE_BATCH,
      page,
    })
    for (const a of res.docs as Article[]) {
      const doc = toArticleDoc(a, ctx)
      if (doc) docs.push(doc)
    }
    if (!res.hasNextPage) break
  }

  const concepts = await payload.find({
    ...visitor(req),
    collection: 'concepts',
    where: { status: { not_equals: 'merged' } },
  })
  const terms = await termsOf(
    payload,
    req,
    concepts.docs.map((c) => c.id),
  )
  for (const c of concepts.docs) {
    const doc = toConceptDoc(c, terms.get(c.id) ?? [], ctx)
    if (doc) docs.push(doc)
  }

  const nodes = await payload.find({
    ...visitor(req),
    collection: 'classification-nodes',
    where: { status: { equals: 'approved' } },
  })
  for (const n of nodes.docs) {
    const doc = toNodeDoc(n, ctx)
    if (doc) docs.push(doc)
  }
  return docs
}

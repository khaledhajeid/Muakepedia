import { sql } from '@payloadcms/db-postgres'
import type {
  Access,
  CollectionAfterChangeHook,
  CollectionBeforeChangeHook,
  CollectionBeforeOperationHook,
  CollectionConfig,
  FieldAccess,
  PayloadRequest,
  Where,
} from 'payload'
import { Forbidden, ValidationError } from 'payload'

import { can, type MatrixUser } from '@/access/matrix'
import { activeUser, isSuperAdmin, relationId } from '@/access/roles'
import { scopeForRequest, scopeWhere } from '@/access/scope'
import { verifiedOrServer, verifiedStaff } from '@/access/tree'
import { ar } from '@/i18n/ar'
import { normalizeArabic } from '@/lib/arabicNormalize'
import { nextArticleCode } from '@/lib/articleCode'
import { toSlug, uniqueSlug } from '@/lib/slug'
import type { Article, ClassificationNode } from '@/payload-types'
import { LINK_TYPES } from '@/tree/rules'

/*
 * Articles (docs/PLAN.md §2, §5, §7): the encyclopedia's entries. Each has a stable code
 * (`MAA-000123`, never reused), an Arabic slug for `/مقالة/[slug]`, exactly one primary
 * placement in the classification tree and any number of typed knowledge links to other
 * nodes. Drafts, autosave, version history and scheduled publishing come from Payload's
 * versions; readers only ever see published, unarchived articles.
 *
 * Access (docs/PLAN.md §8, `can` in src/access/matrix.ts):
 * - Super Admin: everything, including hard delete (codes stay reserved even then).
 * - Editors: create, edit and publish (or unpublish) articles placed in their subtrees;
 *   archive and feature them. Deleting is archiving: editors never hard delete.
 * - Reviewers: create and edit drafts of articles in their supervising editor's scope,
 *   never publish, unpublish, archive or feature. Their drafts sit over the live version
 *   until an editor publishes them; readers never see them.
 * An article is "in scope" through its published placement or the placement of its latest
 * draft (`latestNode`, mirrored onto the main row on every save): drafts never write the
 * main row, so without the mirror nobody but the author could reach an unpublished
 * article, and a draft moved into an editor's scope would stay out of their reach.
 */

const slug = 'articles' as const
const t = ar.articles
const errors = t.errors

const LEVELS = ['A', 'B', 'C', 'D'] as const

const PUBLIC: Where = {
  and: [{ _status: { equals: 'published' } }, { archived: { not_equals: true } }],
}

const ALL = { scope: { all: true } } as const

/** Super Admin and editors publish (each article still checked against their scope). */
const mayPublish = (user: PayloadRequest['user']): boolean =>
  can(activeUser(user) as MatrixUser, 'article.publish', ALL)

const read: Access = async (args) => ((await verifiedStaff(args)) ? true : PUBLIC)

/**
 * Payload asks `update` (and `create`) with `data._status: 'published'` to decide whether
 * to offer Publish and Schedule, and passes the incoming status on real writes: refusing
 * it here hides those buttons from reviewers and blocks their publish requests.
 */
const publishing = (args: Parameters<Access>[0]) =>
  (args.data as { _status?: string } | undefined)?._status === 'published'

const create: Access = async (args) => {
  if (!(await verifiedOrServer(args))) return false
  const user = activeUser(args.req.user)!
  if (publishing(args) && !mayPublish(user)) return false
  if (user.role === 'superAdmin') return true
  const scope = await scopeForRequest(args.req)
  return scope.all || scope.roots.length > 0
}

/**
 * Editors and reviewers: articles whose published placement or latest draft placement is
 * in their scope, plus their own drafts not yet placed (autosave creates the article
 * before a placement is chosen).
 */
const update: Access = async (args) => {
  if (!(await verifiedOrServer(args))) return false
  const user = activeUser(args.req.user)!
  if (publishing(args) && !mayPublish(user)) return false
  if (user.role === 'superAdmin') return true
  const scope = await scopeForRequest(args.req)
  if (scope.all) return true
  const own: Where = {
    and: [{ createdBy: { equals: user.id } }, { latestNode: { exists: false } }],
  }
  const live = scopeWhere(scope.roots, 'primaryNode.path')
  const latest = scopeWhere(scope.roots, 'latestNode.path')
  return live && latest ? { or: [live, latest, own] } : own
}

const hardDelete: Access = async (args) =>
  (await verifiedOrServer(args)) && isSuperAdmin(args.req.user)

const staffOnly: FieldAccess = ({ req }) => Boolean(activeUser(req.user))
const never: FieldAccess = () => false
/** Archive and feature: Super Admin and editors (the document itself is scope-checked). */
const publishers: FieldAccess = ({ req }) => mayPublish(req.user)

/**
 * Reviewers save drafts only. A write without `draft` goes to the live row even when it
 * does not publish (it would unpublish the article, or restore an old version over it), so
 * it is refused before anything else runs. Trusted server code passing `overrideAccess`
 * is exempt.
 */
const draftsOnly: CollectionBeforeOperationHook = ({ args, operation, overrideAccess, req }) => {
  if (operation === 'update') {
    // Fields are merged into `data` before `beforeChange`, so a status-only publish is
    // recognised here, on the request as sent.
    const data = (args as { data?: Record<string, unknown> }).data ?? {}
    req.context[BLIND_PUBLISH] =
      data._status === 'published' && Object.keys(data).every((k) => BLIND_KEYS.has(k))
  }
  if (overrideAccess || (operation !== 'update' && operation !== 'restoreVersion')) return
  const user = activeUser(req.user)
  if (user && !mayPublish(user) && !(args as { draft?: boolean }).draft) {
    throw new Forbidden(req.t)
  }
}

const BLIND_PUBLISH = 'mk:articles:blindPublish'
const BLIND_KEYS = new Set(['_status', 'id', 'updatedAt', 'createdAt'])
const saved = (data: Partial<Article>) => data?.id != null

const fail = (req: PayloadRequest, path: string, message: string): never => {
  throw new ValidationError({ collection: slug, errors: [{ path, message }], req })
}

const blank = (value: unknown): boolean => typeof value !== 'string' || value.trim() === ''

/** True when `slug` is what the title would generate (possibly numbered for a namesake). */
const followsTitle = (slugValue: string, title: string | null | undefined): boolean => {
  const base = toSlug(title ?? '')
  return Boolean(base) && (slugValue === base || new RegExp(`^${base}-\\d+$`).test(slugValue))
}

type NodeCard = Pick<ClassificationNode, 'id' | 'path' | 'status'>

const loadNode = async (req: PayloadRequest, id: number): Promise<NodeCard | null> => {
  try {
    return (await req.payload.findByID({
      collection: 'classification-nodes',
      id,
      depth: 0,
      overrideAccess: true,
      req,
      select: { path: true, status: true },
    })) as NodeCard
  } catch {
    return null
  }
}

const isPublisher = async (req: PayloadRequest, id: number): Promise<boolean> => {
  try {
    const user = await req.payload.findByID({
      collection: 'users',
      id,
      depth: 0,
      overrideAccess: true,
      req,
    })
    return can(user as unknown as MatrixUser, 'article.publish', ALL)
  } catch {
    return false
  }
}

const enforceArticle: CollectionBeforeChangeHook<Article> = async ({
  data,
  operation,
  originalDoc,
  req,
}) => {
  const prev = operation === 'update' ? (originalDoc as Article | undefined) : undefined
  const out: Partial<Article> = { ...data }
  const user = activeUser(req.user) as MatrixUser | null

  if (operation === 'create') {
    out.code = await nextArticleCode(req.payload)
    out.createdBy = user?.id ?? null
  }

  if (data.titleAr !== undefined) out.titleAr = (data.titleAr ?? '').trim()
  const title = out.titleAr ?? prev?.titleAr ?? ''
  out.titleKey = title ? normalizeArabic(title) : null

  // Slug: follows the title until the first publication unless set by hand; fixed after.
  const others = async (s: string) => {
    const where: Where = {
      and: [{ slug: { equals: s } }, ...(prev ? [{ id: { not_equals: prev.id } }] : [])],
    }
    const live = await req.payload.count({ collection: slug, where, overrideAccess: true, req })
    if (live.totalDocs > 0) return true
    const drafts = await req.payload.find({
      collection: slug,
      where,
      draft: true,
      limit: 1,
      depth: 0,
      pagination: false,
      overrideAccess: true,
      req,
      select: { slug: true },
    })
    return drafts.docs.length > 0
  }
  const wanted = 'slug' in data && !blank(data.slug) ? toSlug(data.slug!) : null
  if ('slug' in data && !blank(data.slug) && !wanted) fail(req, 'slug', errors.slugInvalid)

  if (wanted && wanted !== prev?.slug) {
    if (await others(wanted)) fail(req, 'slug', errors.slugTaken)
    out.slug = wanted
  } else {
    const current = prev?.slug ?? null
    const cleared = 'slug' in data && blank(data.slug)
    const titleChanged = data.titleAr !== undefined && out.titleAr !== prev?.titleAr
    const autoFollow =
      current != null && !prev?.publishedAt && titleChanged && followsTitle(current, prev?.titleAr)
    if (!current || cleared || autoFollow) {
      const base = toSlug(title)
      out.slug = base ? await uniqueSlug(base, others) : null
    } else {
      out.slug = current
    }
  }

  // Publishing: never by reviewers, and only inside the editor's scope.
  const publish = data._status === 'published'
  if (publish && user && !mayPublish(req.user)) fail(req, '_status', errors.publishForbidden)
  // A publish carrying nothing but the status (a scheduled job, the list view's bulk
  // Publish, a bare API call) publishes the latest draft unseen. Refuse it when a reviewer
  // saved that draft: an editor must open it and publish what they reviewed.
  if (publish && prev && req.context[BLIND_PUBLISH]) {
    const editorId = relationId(prev.lastEditedBy ?? null)
    if (editorId != null && !(await isPublisher(req, editorId))) {
      fail(req, '_status', errors.unreviewedDraft)
    }
  }
  out.lastEditedBy = user?.id ?? prev?.lastEditedBy ?? null

  // Placement: an approved node inside the caller's scope when it changes, and inside their
  // publishing scope whenever the article is published (access also admits articles through
  // the latest draft's placement, which the published row may not share).
  const prevNodeId = relationId(prev?.primaryNode ?? null)
  const nodeId = 'primaryNode' in data ? relationId(data.primaryNode ?? null) : prevNodeId
  const moved = nodeId != null && nodeId !== prevNodeId
  if (nodeId != null && (moved || publish)) {
    const node = await loadNode(req, nodeId)
    if (moved && (!node || node.status !== 'approved')) {
      fail(req, 'primaryNode', errors.nodeNotApproved)
    }
    if (node && user) {
      const ctx = { scope: await scopeForRequest(req), nodePath: node.path }
      if (
        (moved && !can(user, 'article.draft', ctx)) ||
        (publish && !can(user, 'article.publish', ctx))
      ) {
        fail(req, 'primaryNode', errors.outOfScope)
      }
    }
  }
  out.latestNode = nodeId

  // Knowledge links: distinct nodes other than the primary placement; new ones approved.
  if (Array.isArray(data.crossLinks)) {
    const before = new Set((prev?.crossLinks ?? []).map((l) => relationId(l.node)))
    const seen = new Set<number>()
    for (const [i, link] of data.crossLinks.entries()) {
      const id = relationId(link.node)
      if (id == null) continue
      if (id === nodeId) fail(req, `crossLinks.${i}.node`, errors.crossLinkPrimary)
      if (seen.has(id)) fail(req, `crossLinks.${i}.node`, errors.crossLinkDuplicate)
      seen.add(id)
      if (!before.has(id)) {
        const node = await loadNode(req, id)
        if (!node || node.status !== 'approved') {
          fail(req, `crossLinks.${i}.node`, errors.nodeNotApproved)
        }
      }
    }
  }

  if (data._status === 'published' && !prev?.publishedAt) {
    out.publishedAt = new Date().toISOString()
  }
  if (out.featured === false) {
    out.featuredOrder = null
    out.featuredUntil = null
  }

  return out
}

/**
 * Mirrors the latest placement onto the main row. Published saves write it with the row;
 * draft saves only write a version, so this sets the one column directly, inside the
 * request's transaction.
 */
const mirrorLatestNode: CollectionAfterChangeHook<Article> = async ({ doc, req }) => {
  const nodeId = relationId(doc.primaryNode ?? null)
  const adapter = req.payload.db as unknown as {
    drizzle: { execute: (q: ReturnType<typeof sql>) => Promise<unknown> }
    sessions?: Record<string, { db: { execute: (q: ReturnType<typeof sql>) => Promise<unknown> } }>
  }
  const tx = req.transactionID ? adapter.sessions?.[String(await req.transactionID)]?.db : undefined
  await (tx ?? adapter.drizzle).execute(
    sql`UPDATE "articles" SET "latest_node_id" = ${nodeId} WHERE "id" = ${doc.id}
        AND "latest_node_id" IS DISTINCT FROM ${nodeId}`,
  )
  return doc
}

const approvedNodes: Where = { status: { equals: 'approved' } }
const approvedImages: Where = {
  and: [{ status: { equals: 'approved' } }, { mimeType: { contains: 'image' } }],
}

export const Articles: CollectionConfig = {
  slug,
  labels: { singular: t.singular, plural: t.plural },
  admin: {
    useAsTitle: 'titleAr',
    defaultColumns: ['code', 'titleAr', 'primaryNode', 'level', '_status', 'updatedAt'],
    description: t.description,
    listSearchableFields: ['code', 'titleAr', 'titleEn', 'slug'],
  },
  defaultSort: '-updatedAt',
  access: {
    read,
    readVersions: verifiedStaff,
    create,
    update,
    delete: hardDelete,
  },
  // Readers see published articles without signing in; `read` applies 2FA to staff itself.
  // Writes check 2FA in `verifiedOrServer`, which also lets the scheduled-publish job act
  // for the editor who scheduled it.
  custom: {
    totp: { disableAccessWrapper: { read: true, create: true, update: true, delete: true } },
  },
  versions: {
    drafts: { autosave: { interval: 2000 }, schedulePublish: true },
    maxPerDoc: 100,
  },
  hooks: {
    beforeOperation: [draftsOnly],
    beforeChange: [enforceArticle],
    afterChange: [mirrorLatestNode],
  },
  fields: [
    {
      type: 'tabs',
      tabs: [
        {
          label: t.tabs.content,
          fields: [
            { name: 'titleAr', label: t.titleAr, type: 'text', required: true },
            {
              name: 'titleEn',
              label: t.titleEn,
              type: 'text',
              admin: { description: t.titleEnHint },
            },
            {
              name: 'summary',
              label: t.summary,
              type: 'textarea',
              admin: { description: t.summaryHint },
            },
            {
              name: 'leadMedia',
              label: t.leadMedia,
              type: 'upload',
              relationTo: 'media',
              filterOptions: approvedImages,
            },
            { name: 'body', label: t.body, type: 'richText' },
            {
              name: 'infobox',
              label: t.infobox,
              labels: { singular: t.infoboxRow, plural: t.infoboxRows },
              type: 'array',
              admin: { description: t.infoboxHint },
              fields: [
                {
                  type: 'row',
                  fields: [
                    { name: 'label', label: t.infoboxLabel, type: 'text', required: true },
                    { name: 'value', label: t.infoboxValue, type: 'text', required: true },
                  ],
                },
              ],
            },
          ],
        },
        {
          label: t.tabs.classification,
          fields: [
            {
              name: 'primaryNode',
              label: t.primaryNode,
              type: 'relationship',
              relationTo: 'classification-nodes',
              required: true,
              index: true,
              filterOptions: approvedNodes,
              admin: { description: t.primaryNodeHint },
            },
            {
              name: 'crossLinks',
              label: t.crossLinks,
              labels: { singular: t.crossLink, plural: t.crossLinks },
              type: 'array',
              admin: { description: t.crossLinksHint },
              fields: [
                {
                  type: 'row',
                  fields: [
                    {
                      name: 'node',
                      label: t.node,
                      type: 'relationship',
                      relationTo: 'classification-nodes',
                      required: true,
                      index: true,
                      filterOptions: approvedNodes,
                    },
                    {
                      name: 'type',
                      label: t.linkType,
                      type: 'select',
                      required: true,
                      defaultValue: 'associative',
                      options: LINK_TYPES.map((value) => ({
                        value,
                        label: ar.tree.linkTypes[value],
                      })),
                    },
                  ],
                },
                { name: 'note', label: t.linkNote, type: 'text' },
              ],
            },
            { name: 'keywords', label: t.keywords, type: 'text', hasMany: true },
          ],
        },
        {
          label: t.tabs.sources,
          fields: [
            {
              name: 'authors',
              label: t.authors,
              type: 'relationship',
              relationTo: 'authors',
              hasMany: true,
              index: true,
              admin: { description: t.authorsHint },
            },
            {
              name: 'references',
              label: t.references,
              type: 'relationship',
              relationTo: 'references',
              hasMany: true,
              index: true,
              admin: { description: t.referencesHint },
            },
          ],
        },
        {
          label: t.tabs.seo,
          fields: [
            {
              name: 'seo',
              type: 'group',
              fields: [
                {
                  name: 'title',
                  label: t.seoTitle,
                  type: 'text',
                  admin: { description: t.seoTitleHint },
                },
                {
                  name: 'description',
                  label: t.seoDescription,
                  type: 'textarea',
                  maxLength: 300,
                  admin: { description: t.seoDescriptionHint },
                },
                {
                  name: 'image',
                  label: t.seoImage,
                  type: 'upload',
                  relationTo: 'media',
                  filterOptions: approvedImages,
                  admin: { description: t.seoImageHint },
                },
              ],
            },
          ],
        },
      ],
    },
    // Sidebar.
    {
      name: 'code',
      label: t.code,
      type: 'text',
      unique: true,
      index: true,
      access: { create: never, update: never },
      admin: { position: 'sidebar', readOnly: true, description: t.codeHint, condition: saved },
    },
    {
      name: 'slug',
      label: t.slug,
      type: 'text',
      unique: true,
      index: true,
      admin: { position: 'sidebar', description: t.slugHint },
    },
    {
      name: 'level',
      label: t.level,
      type: 'select',
      options: LEVELS.map((value) => ({ value, label: value })),
      admin: { position: 'sidebar', description: t.levelHint },
    },
    {
      name: 'featured',
      label: t.featured,
      access: { create: publishers, update: publishers },
      type: 'checkbox',
      defaultValue: false,
      index: true,
      admin: { position: 'sidebar' },
    },
    {
      name: 'featuredOrder',
      label: t.featuredOrder,
      access: { create: publishers, update: publishers },
      type: 'number',
      min: 0,
      admin: {
        position: 'sidebar',
        description: t.featuredOrderHint,
        condition: (data) => Boolean(data?.featured),
      },
    },
    {
      name: 'featuredUntil',
      label: t.featuredUntil,
      access: { create: publishers, update: publishers },
      type: 'date',
      admin: {
        position: 'sidebar',
        description: t.featuredUntilHint,
        date: { pickerAppearance: 'dayOnly' },
        condition: (data) => Boolean(data?.featured),
      },
    },
    {
      name: 'reviewedAt',
      label: t.reviewedAt,
      type: 'date',
      admin: { position: 'sidebar', date: { pickerAppearance: 'dayOnly' } },
    },
    {
      name: 'reviewDueAt',
      label: t.reviewDueAt,
      type: 'date',
      index: true,
      admin: { position: 'sidebar', date: { pickerAppearance: 'dayOnly' } },
    },
    {
      name: 'archived',
      label: t.archived,
      access: { create: publishers, update: publishers },
      type: 'checkbox',
      defaultValue: false,
      index: true,
      admin: { position: 'sidebar', description: t.archivedHint },
    },
    // Derived by the hook.
    {
      name: 'publishedAt',
      label: t.publishedAt,
      type: 'date',
      index: true,
      access: { create: never, update: never },
      admin: {
        position: 'sidebar',
        readOnly: true,
        condition: (data) => Boolean(data?.publishedAt),
      },
    },
    {
      name: 'titleKey',
      type: 'text',
      index: true,
      access: { create: never, update: never },
      admin: { hidden: true },
    },
    {
      name: 'latestNode',
      type: 'relationship',
      relationTo: 'classification-nodes',
      index: true,
      access: { create: never, update: never, read: staffOnly },
      admin: { hidden: true },
    },
    {
      name: 'lastEditedBy',
      type: 'relationship',
      relationTo: 'users',
      access: { create: never, update: never, read: staffOnly },
      admin: { hidden: true },
    },
    {
      name: 'createdBy',
      type: 'relationship',
      relationTo: 'users',
      index: true,
      access: { create: never, update: never, read: staffOnly },
      admin: { hidden: true },
    },
  ],
}

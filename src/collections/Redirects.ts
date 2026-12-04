import type {
  Access,
  CollectionBeforeChangeHook,
  CollectionConfig,
  FieldAccess,
  PayloadRequest,
} from 'payload'
import { ValidationError } from 'payload'

import { isSuperAdmin, relationId } from '@/access/roles'
import { verifiedStaff } from '@/access/tree'
import { ar } from '@/i18n/ar'
import { normalizePath, publicPaths } from '@/lib/publicPaths'
import type { Redirect } from '@/payload-types'

/*
 * Old addresses and where they lead (docs/PLAN.md §5, §7; resolved by src/lib/redirects.ts).
 *
 * Rows are written for us when a published article's slug changes (old slug → the article,
 * followed to its current slug when visited, so renames never chain) and removed when an
 * article takes that slug again. Merges and archiving need no rows: the merged or archived
 * article or node itself says where its addresses lead. The Super Admin may add rows by
 * hand for any other path, pointing to an article, a node or another site path.
 *
 * Staff read the list; only the Super Admin edits it. Visitors never read it through the
 * API: pages resolve addresses on the server.
 */

const slug = 'redirects' as const
const t = ar.redirects
const errors = t.errors

export const TARGET_TYPES = ['article', 'node', 'path'] as const
export const REDIRECT_REASONS = ['manual', 'slugChange'] as const

const superAdminOnly: Access = ({ req }) => isSuperAdmin(req.user)
const never: FieldAccess = () => false

const fail = (req: PayloadRequest, path: string, message: string): never => {
  throw new ValidationError({ collection: slug, errors: [{ path, message }], req })
}

const enforceRedirect: CollectionBeforeChangeHook<Redirect> = async ({
  data,
  operation,
  originalDoc,
  req,
}) => {
  const prev = operation === 'update' ? originalDoc : undefined
  const out: Partial<Redirect> = { ...data }

  const from = normalizePath(String(data.from ?? prev?.from ?? ''))
  if (!from || from === '/') return fail(req, 'from', errors.pathInvalid)
  out.from = from

  // A current article address is never shadowed by a redirect.
  const articlePrefix = publicPaths.article('')
  if (from.startsWith(articlePrefix)) {
    const { totalDocs } = await req.payload.count({
      collection: 'articles',
      where: { slug: { equals: from.slice(articlePrefix.length) } },
      overrideAccess: true,
      req,
    })
    if (totalDocs) fail(req, 'from', errors.fromLive)
  }

  const type = data.targetType ?? prev?.targetType ?? 'article'
  out.targetType = type
  const toArticle = relationId(('toArticle' in data ? data.toArticle : prev?.toArticle) ?? null)
  const toNode = relationId(('toNode' in data ? data.toNode : prev?.toNode) ?? null)
  const rawPath = ('toPath' in data ? data.toPath : prev?.toPath) ?? ''
  out.toArticle = null
  out.toNode = null
  out.toPath = null
  if (type === 'article') {
    if (toArticle == null) fail(req, 'toArticle', errors.targetRequired)
    out.toArticle = toArticle
  } else if (type === 'node') {
    if (toNode == null) fail(req, 'toNode', errors.targetRequired)
    out.toNode = toNode
  } else {
    const toPath = normalizePath(rawPath)
    if (!toPath) fail(req, 'toPath', errors.pathInvalid)
    if (toPath === from) fail(req, 'toPath', errors.selfRedirect)
    out.toPath = toPath
  }

  // Rows we write ourselves say so; anything sent in is a hand-made row.
  if (!req.context[AUTO_REDIRECT]) out.reason = prev?.reason ?? 'manual'
  return out
}

/** Set in `req.context` by the hooks that write slug-change rows. */
export const AUTO_REDIRECT = 'mk:redirects:auto'

export const Redirects: CollectionConfig = {
  slug,
  labels: { singular: t.singular, plural: t.plural },
  admin: {
    useAsTitle: 'from',
    defaultColumns: ['from', 'targetType', 'toArticle', 'reason', 'updatedAt'],
    description: t.description,
    listSearchableFields: ['from', 'toPath'],
  },
  defaultSort: '-updatedAt',
  access: {
    read: verifiedStaff,
    create: superAdminOnly,
    update: superAdminOnly,
    delete: superAdminOnly,
  },
  custom: { totp: { disableAccessWrapper: { read: true } } },
  hooks: { beforeChange: [enforceRedirect] },
  fields: [
    {
      name: 'from',
      label: t.from,
      type: 'text',
      required: true,
      unique: true,
      index: true,
      admin: { description: t.fromHint },
    },
    {
      name: 'targetType',
      label: t.targetType,
      type: 'radio',
      required: true,
      defaultValue: 'article',
      options: TARGET_TYPES.map((value) => ({ value, label: t.targetTypes[value] })),
    },
    {
      name: 'toArticle',
      label: t.toArticle,
      type: 'relationship',
      relationTo: 'articles',
      index: true,
      admin: { condition: (data) => data?.targetType === 'article' },
    },
    {
      name: 'toNode',
      label: t.toNode,
      type: 'relationship',
      relationTo: 'classification-nodes',
      index: true,
      admin: { condition: (data) => data?.targetType === 'node' },
    },
    {
      name: 'toPath',
      label: t.toPath,
      type: 'text',
      admin: {
        description: t.toPathHint,
        condition: (data) => data?.targetType === 'path',
      },
    },
    {
      name: 'reason',
      label: t.reason,
      type: 'select',
      defaultValue: 'manual',
      options: REDIRECT_REASONS.map((value) => ({ value, label: t.reasons[value] })),
      access: { create: never, update: never },
      admin: { position: 'sidebar', readOnly: true },
    },
  ],
}

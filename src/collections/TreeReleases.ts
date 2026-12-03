import type {
  Access,
  CollectionAfterChangeHook,
  CollectionBeforeChangeHook,
  CollectionBeforeDeleteHook,
  CollectionConfig,
  FieldAccess,
  PayloadRequest,
} from 'payload'
import { APIError, ValidationError } from 'payload'

import { treeMajor, verifiedStaff } from '@/access/tree'
import { ar } from '@/i18n/ar'
import type { TreeRelease } from '@/payload-types'
import { compareVersions, RELEASE_STATUSES, RELEASE_VERSION } from '@/tree/changes'

/*
 * Releases of the classification tree (methodology §13.2, Table 20: 0.1 → 0.2 → 0.3 → 1.0;
 * §13.3: every release has a number, a date and a change log whose summary is published).
 *
 * One release is open (draft) at a time and collects the change log entries recorded while
 * it is open. Publishing it stamps the date, requires the public summary, and freezes it:
 * afterwards only the summary wording may be corrected. Numbers only move forward and are
 * never reused. Releasing the tree is a decision of the Scientific Leadership (Super Admin).
 */

const slug = 'tree-releases' as const
const t = ar.tree.releases
const errors = ar.tree.errors

const readReleases: Access = async (args) =>
  (await verifiedStaff(args)) ? true : { status: { equals: 'published' } }
const majorOnly: Access = ({ req }) => treeMajor(req)
const never: FieldAccess = () => false

const fail = (req: PayloadRequest, path: string, message: string): never => {
  throw new ValidationError({ collection: slug, errors: [{ path, message }], req })
}

const enforceReleaseRules: CollectionBeforeChangeHook<TreeRelease> = async ({
  data,
  operation,
  originalDoc,
  req,
}) => {
  const prev = operation === 'update' ? originalDoc : undefined

  if (!prev) {
    const { docs } = await req.payload.find({
      collection: slug,
      depth: 0,
      pagination: false,
      overrideAccess: true,
      req,
    })
    if (docs.some((r) => r.version === data.version)) fail(req, 'version', errors.releaseTaken)
    const latest = docs
      .map((r) => r.version)
      .sort(compareVersions)
      .at(-1)
    if (latest && compareVersions(data.version!, latest) <= 0) {
      fail(req, 'version', errors.releaseOrder)
    }
    if (docs.some((r) => r.status === 'draft')) fail(req, 'version', errors.releaseOpen)
    // A release opens as a draft; publishing is a separate, deliberate step.
    return { ...data, status: 'draft', publishedAt: null }
  }

  if (prev.status === 'published') {
    if (data.status === 'draft') fail(req, 'status', errors.releasePublished)
    if (!(data.summary ?? prev.summary)?.trim()) fail(req, 'summary', errors.releaseSummary)
    return { ...data, publishedAt: prev.publishedAt }
  }

  if (data.status === 'published') {
    if (!(data.summary ?? prev.summary)?.trim()) fail(req, 'summary', errors.releaseSummary)
    return { ...data, publishedAt: new Date().toISOString() }
  }
  return data
}

/** A new release adopts the entries recorded while no release was open. */
const adoptLooseChanges: CollectionAfterChangeHook<TreeRelease> = async ({
  doc,
  operation,
  req,
}) => {
  if (operation === 'create') {
    await req.payload.update({
      collection: 'node-changes',
      where: { release: { exists: false } },
      data: { release: doc.id },
      depth: 0,
      overrideAccess: true,
      req,
    })
  }
  return doc
}

/** A published release is part of the record; only an open draft can be withdrawn. */
const keepPublished: CollectionBeforeDeleteHook = async ({ id, req }) => {
  const release = await req.payload.findByID({
    collection: slug,
    id,
    depth: 0,
    overrideAccess: true,
    req,
  })
  if (release.status === 'published') throw new APIError(errors.releasePublished, 400, null, true)
}

export const TreeReleases: CollectionConfig = {
  slug,
  labels: { singular: t.singular, plural: t.plural },
  admin: {
    useAsTitle: 'version',
    defaultColumns: ['version', 'status', 'publishedAt', 'summary'],
    description: t.description,
  },
  defaultSort: '-createdAt',
  access: { read: readReleases, create: majorOnly, update: majorOnly, delete: majorOnly },
  // The public reads published releases; `readReleases` applies the 2FA check to staff itself.
  custom: { totp: { disableAccessWrapper: { read: true } } },
  hooks: {
    beforeChange: [enforceReleaseRules],
    afterChange: [adoptLooseChanges],
    beforeDelete: [keepPublished],
  },
  fields: [
    {
      name: 'version',
      label: t.version,
      type: 'text',
      required: true,
      unique: true,
      access: { update: never },
      admin: { description: t.versionHint },
      validate: (value: unknown) =>
        typeof value === 'string' && RELEASE_VERSION.test(value) ? true : errors.releaseFormat,
    },
    {
      name: 'summary',
      label: t.summary,
      type: 'textarea',
      admin: { description: t.summaryHint },
    },
    {
      name: 'changes',
      label: t.changes,
      type: 'join',
      collection: 'node-changes',
      on: 'release',
      defaultSort: '-createdAt',
      admin: { defaultColumns: ['createdAt', 'type', 'nodeCode', 'approver', 'reason'] },
    },
    {
      name: 'status',
      label: t.status,
      type: 'select',
      required: true,
      defaultValue: 'draft',
      options: RELEASE_STATUSES.map((value) => ({ value, label: t.statuses[value] })),
      admin: { position: 'sidebar' },
    },
    {
      name: 'publishedAt',
      label: t.publishedAt,
      type: 'date',
      access: { create: never, update: never },
      admin: { position: 'sidebar', readOnly: true },
    },
  ],
}

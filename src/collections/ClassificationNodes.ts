import type {
  Access,
  CollectionAfterChangeHook,
  CollectionAfterDeleteHook,
  CollectionBeforeChangeHook,
  CollectionBeforeDeleteHook,
  CollectionConfig,
  FieldAccess,
  PayloadRequest,
  Where,
} from 'payload'
import { APIError, ValidationError } from 'payload'

import { relationId } from '@/access/roles'
import { childPath, inSubtree, toNodePath } from '@/access/scope'
import { treeMajor as major, treeMinor as minor, verifiedStaff } from '@/access/tree'
import { changeProposalField, changeReasonField, recordChange } from '@/collections/NodeChanges'
import { articlesUsing } from '@/hooks/keepCited'
import { ar } from '@/i18n/ar'
import { normalizeArabic } from '@/lib/arabicNormalize'
import type { ClassificationNode } from '@/payload-types'
import { diffFields, NODE_CARD_FIELDS, nodeUpdateType } from '@/tree/changes'
import {
  ACTIVATIONS,
  LEVELS,
  MINOR_LEVELS,
  NODE_CODE,
  normalizeCode,
  placementIssues,
  RELATION_TYPES,
  STATUSES,
  type Level,
} from '@/tree/rules'
import { syncNode, unsyncNode } from '@/search/sync'

/*
 * The scientific axis of the classification tree (docs/PLAN.md §2, §7; methodology PDF
 * §4, §9, §10, §12). One document per node, carrying the full classification card.
 *
 * Permissions (PLAN §8, Table 19): structural changes are major and belong to the Super
 * Admin (creating L1–L3, moving, re-levelling, deleting); a knowledge engineer makes
 * minor changes, i.e. creates and edits L4/L5 nodes. Editors and reviewers read the tree
 * and submit proposals (NodeProposals, later). The public sees approved nodes, and
 * archived ones so their codes can redirect.
 *
 * `path` is the materialized ancestor-or-self path (`/3/17/42/`) the scope library
 * (src/access/scope.ts) filters on. It is derived here and never accepted from input.
 */

const slug = 'classification-nodes' as const
const t = ar.tree
const errors = t.errors

const options = <K extends string>(values: readonly K[], labels: Record<K, string>) =>
  values.map((value) => ({ value, label: labels[value] }))

const PUBLIC: Where = { status: { in: ['approved', 'archived'] } }

/** Verified staff see every node; anyone else (including a session owing a 2FA code) the public tree. */
const readNodes: Access = async (args) => ((await verifiedStaff(args)) ? true : PUBLIC)

const createNodes: Access = ({ req, data }) =>
  major(req) ||
  (minor(req) && MINOR_LEVELS.includes((data as Partial<ClassificationNode>)?.level as Level))

const updateNodes: Access = ({ req }) => {
  if (major(req)) return true
  return minor(req) ? { level: { in: [...MINOR_LEVELS] } } : false
}

const majorOnly: Access = ({ req }) => major(req)
const majorField: FieldAccess = ({ req }) => major(req)
const never: FieldAccess = () => false

const fail = (req: PayloadRequest, path: string, message: string): never => {
  throw new ValidationError({ collection: slug, errors: [{ path, message }], req })
}

type Parent = Pick<ClassificationNode, 'id' | 'level' | 'status' | 'path'>

async function loadParent(req: PayloadRequest, id: number | null): Promise<Parent | null> {
  if (id == null) return null
  try {
    return (await req.payload.findByID({
      collection: slug,
      id,
      depth: 0,
      overrideAccess: true,
      req,
    })) as Parent
  } catch {
    return null
  }
}

const countWhere = async (req: PayloadRequest, where: Where) =>
  (await req.payload.count({ collection: slug, where, overrideAccess: true, req })).totalDocs

/** Other nodes inside this node's subtree (its descendants). */
const descendantsWhere = (node: Pick<ClassificationNode, 'id'>): Where => ({
  and: [{ path: { contains: `/${node.id}/` } }, { id: { not_equals: node.id } }],
})

const enforceTreeRules: CollectionBeforeChangeHook<ClassificationNode> = async ({
  data,
  operation,
  originalDoc,
  req,
}) => {
  const prev = operation === 'update' ? originalDoc : undefined

  // §9.2: a code is fixed at creation and never reused, even after its node was deleted
  // (the change log keeps every code it has seen).
  if (prev) {
    if (data.code !== undefined && data.code !== prev.code) fail(req, 'code', errors.codeImmutable)
  } else if (
    (await countWhere(req, { code: { equals: data.code } })) ||
    (
      await req.payload.count({
        collection: 'node-changes',
        where: { nodeCode: { equals: data.code } },
        overrideAccess: true,
        req,
      })
    ).totalDocs
  ) {
    fail(req, 'code', errors.codeTaken)
  }
  const code = prev?.code ?? data.code

  // Effective card after this change (partial updates keep what is stored).
  const level = (data.level ?? prev?.level) as Level
  const parentId = relationId('parent' in data ? data.parent : prev?.parent)
  const relationType =
    'parentRelationType' in data ? data.parentRelationType : prev?.parentRelationType
  const status = data.status ?? prev?.status
  // Only an archived node can be merged; reviving it drops the merge.
  const mergedInto =
    status === 'archived'
      ? relationId(('mergedInto' in data ? data.mergedInto : prev?.mergedInto) ?? null)
      : null
  const nameAr = data.nameAr ?? prev?.nameAr ?? ''
  const synonyms = data.synonymsAr ?? prev?.synonymsAr ?? []

  // §4.1–4.2: graded hierarchy under a typed relation.
  const parent = await loadParent(req, parentId)
  // An archived node that stays where it is may still be edited (or merged) under its
  // archived parent; only placing or reviving a node there is refused.
  const staysArchived =
    prev != null && status === 'archived' && parentId === relationId(prev.parent)
  for (const { field, issue } of placementIssues(
    level,
    parentId == null ? null : parent,
    relationType,
  )) {
    if (issue === 'parentArchived' && staysArchived) continue
    fail(req, field, errors[issue])
  }

  // The public tree is closed upwards: an approved node never hangs under an unapproved one.
  if (status === 'approved' && parent && parent.status !== 'approved') {
    fail(req, 'status', errors.approveUnderUnapproved)
  }

  if (prev) {
    const moved = parentId !== relationId(prev.parent)
    if (moved && parent && (parent.id === prev.id || inSubtree(parent.path, prev.id))) {
      fail(req, 'parent', errors.cycle)
    }
    if (level !== prev.level && (await countWhere(req, descendantsWhere(prev)))) {
      fail(req, 'level', errors.levelWithChildren)
    }
    if (status === 'archived' && prev.status !== 'archived') {
      const live = await countWhere(req, {
        and: [descendantsWhere(prev), { status: { not_equals: 'archived' } }],
      })
      if (live) fail(req, 'status', errors.archiveWithChildren)
    }
    if (status !== 'approved' && status !== 'archived' && prev.status === 'approved') {
      const approved = await countWhere(req, {
        and: [descendantsWhere(prev), { status: { equals: 'approved' } }],
      })
      if (approved) fail(req, 'status', errors.unapproveWithApproved)
    }
  }

  // §12.4: a merged node stays archived and sends its code to the node that took it over.
  if (mergedInto != null && mergedInto !== relationId(prev?.mergedInto ?? null)) {
    const target = await loadParent(req, mergedInto)
    if (
      !target ||
      target.status !== 'approved' ||
      (prev && (target.id === prev.id || inSubtree(target.path, prev.id)))
    ) {
      fail(req, 'mergedInto', errors.mergeTarget)
    }
  }

  // §12.4 / rule 3: one entry per concept; alternate names are synonyms, not entries.
  const nameKey = normalizeArabic(nameAr)
  const synonymsAr = synonyms.map((s) => ({ ...s, key: normalizeArabic(s.name ?? '') }))
  const keys = [...new Set([nameKey, ...synonymsAr.map((s) => s.key)].filter(Boolean))]
  const clash = await countWhere(req, {
    and: [
      { or: [{ nameKey: { in: keys } }, { 'synonymsAr.key': { in: keys } }] },
      ...(prev ? [{ id: { not_equals: prev.id } }] : []),
    ],
  })
  if (clash) fail(req, 'nameAr', errors.nameTaken)

  return {
    ...data,
    nameKey,
    synonymsAr,
    mergedInto,
    label: `${code} — ${nameAr}`,
    // On create the id is not known yet; `setPath` below fills it in.
    ...(prev && { path: parent ? childPath(parent.path!, prev.id) : toNodePath([prev.id]) }),
  }
}

/** Writes the new node's path, and rewrites the subtree's paths after a move. */
const setPath: CollectionAfterChangeHook<ClassificationNode> = async ({
  doc,
  operation,
  previousDoc,
  req,
}) => {
  const write = (id: number, path: string) =>
    req.payload.db.updateOne({ collection: slug, id, data: { path }, req })

  if (operation === 'create') {
    const parent = await loadParent(req, relationId(doc.parent))
    const path = parent ? childPath(parent.path!, doc.id) : toNodePath([doc.id])
    await write(doc.id, path)
    return { ...doc, path }
  }

  const before = previousDoc?.path
  if (before && doc.path && before !== doc.path) {
    const { docs } = await req.payload.find({
      collection: slug,
      where: descendantsWhere(doc),
      depth: 0,
      pagination: false,
      overrideAccess: true,
      req,
    })
    for (const d of docs) {
      if (d.path?.startsWith(before)) await write(d.id, doc.path + d.path.slice(before.length))
    }
  }
  return doc
}

/** §13.3 / Table 17: every change to a card goes into the change log, with its reason. */
const logNodeChange: CollectionAfterChangeHook<ClassificationNode> = async ({
  data,
  doc,
  operation,
  previousDoc,
  req,
}) => {
  const prev = operation === 'update' ? previousDoc : null
  const diff = diffFields(prev, doc, NODE_CARD_FIELDS)
  if (prev && !Object.keys(diff).length) return doc
  await recordChange(req, {
    entity: 'node',
    type: prev ? nodeUpdateType(diff) : 'created',
    node: doc.id,
    nodeCode: doc.code,
    diff,
    reason: (data as { changeReason?: unknown }).changeReason,
    proposal: (data as { changeProposal?: unknown }).changeProposal,
  })
  return doc
}

const logNodeDeletion: CollectionAfterDeleteHook<ClassificationNode> = async ({ doc, req }) => {
  await recordChange(req, {
    entity: 'node',
    type: 'deleted',
    node: null,
    nodeCode: doc.code,
    diff: diffFields(doc, null, NODE_CARD_FIELDS),
  })
}

/** §12.4: a node with branches, knowledge links or articles is archived, never deleted. */
const keepNodesWithMaterial: CollectionBeforeDeleteHook = async ({ id, req }) => {
  if (await countWhere(req, descendantsWhere({ id: Number(id) }))) {
    throw new APIError(errors.deleteWithChildren, 400, null, true)
  }
  const { totalDocs: links } = await req.payload.count({
    collection: 'node-relations',
    where: { or: [{ from: { equals: id } }, { to: { equals: id } }] },
    overrideAccess: true,
    req,
  })
  if (links) throw new APIError(errors.deleteWithLinks, 400, null, true)
  const placed: Where = {
    or: [{ primaryNode: { equals: id } }, { 'crossLinks.node': { equals: id } }],
  }
  if (await articlesUsing(req, placed)) {
    throw new APIError(ar.articles.cited.node, 400, null, true)
  }
}

export const ClassificationNodes: CollectionConfig = {
  slug,
  labels: { singular: t.nodes.singular, plural: t.nodes.plural },
  admin: {
    useAsTitle: 'label',
    defaultColumns: ['code', 'nameAr', 'level', 'parent', 'status', 'activation'],
    listSearchableFields: ['code', 'nameAr', 'nameEn', 'label'],
    description: t.nodes.description,
  },
  defaultSort: 'code',
  access: {
    read: readNodes,
    create: createNodes,
    update: updateNodes,
    delete: majorOnly,
  },
  // Anonymous visitors read the public tree; `readNodes` applies the 2FA check to staff itself.
  custom: { totp: { disableAccessWrapper: { read: true } } },
  hooks: {
    beforeChange: [enforceTreeRules],
    afterChange: [setPath, logNodeChange, syncNode],
    beforeDelete: [keepNodesWithMaterial],
    afterDelete: [logNodeDeletion, unsyncNode],
  },
  fields: [
    {
      type: 'tabs',
      tabs: [
        {
          label: t.nodes.tabCard,
          fields: [
            {
              type: 'row',
              fields: [
                { name: 'nameAr', label: t.nodes.nameAr, type: 'text', required: true },
                { name: 'nameEn', label: t.nodes.nameEn, type: 'text', required: true },
              ],
            },
            {
              name: 'synonymsAr',
              label: t.nodes.synonyms,
              labels: { singular: t.nodes.synonym, plural: t.nodes.synonymsPlural },
              type: 'array',
              fields: [
                { name: 'name', label: t.nodes.name, type: 'text', required: true },
                { name: 'key', type: 'text', index: true, admin: { hidden: true } },
              ],
            },
            {
              name: 'alternatesEn',
              label: t.nodes.altNamesEn,
              labels: { singular: t.nodes.altNameEn, plural: t.nodes.altNamesEnPlural },
              type: 'array',
              fields: [{ name: 'name', label: t.nodes.name, type: 'text', required: true }],
            },
            {
              name: 'definition',
              label: t.nodes.definition,
              type: 'textarea',
              admin: { description: t.nodes.definitionHint },
            },
            { name: 'definitionSource', label: t.nodes.definitionSource, type: 'text' },
            {
              name: 'infoboxTemplate',
              label: ar.infoboxes.nodeTemplate,
              type: 'relationship',
              relationTo: 'infobox-templates',
              index: true,
              admin: { description: ar.infoboxes.nodeTemplateHint },
            },
          ],
        },
        {
          label: t.nodes.tabBounds,
          fields: [
            { name: 'scope', label: t.nodes.scope, type: 'textarea' },
            {
              name: 'includes',
              label: t.nodes.includes,
              labels: { singular: t.nodes.boundItem, plural: t.nodes.boundItems },
              type: 'array',
              fields: [
                { name: 'item', label: t.nodes.boundItemLabel, type: 'text', required: true },
              ],
            },
            {
              name: 'excludes',
              label: t.nodes.excludes,
              labels: { singular: t.nodes.boundItem, plural: t.nodes.boundItems },
              type: 'array',
              fields: [
                { name: 'item', label: t.nodes.boundItemLabel, type: 'text', required: true },
              ],
            },
          ],
        },
        {
          label: t.nodes.tabLinks,
          description: t.nodes.tabLinksHint,
          fields: [
            {
              name: 'linksOut',
              label: t.nodes.linksOut,
              type: 'join',
              collection: 'node-relations',
              on: 'from',
              admin: { defaultColumns: ['type', 'to', 'note'] },
            },
            {
              name: 'linksIn',
              label: t.nodes.linksIn,
              type: 'join',
              collection: 'node-relations',
              on: 'to',
              admin: { defaultColumns: ['type', 'from', 'note'] },
            },
          ],
        },
        {
          label: t.nodes.tabDocs,
          fields: [
            {
              name: 'justification',
              label: t.nodes.placement,
              type: 'textarea',
              admin: { description: t.nodes.placementHint },
            },
            {
              name: 'sources',
              label: t.nodes.sources,
              labels: { singular: t.nodes.source, plural: t.nodes.sourcesPlural },
              type: 'array',
              fields: [
                { name: 'citation', label: t.nodes.sourceLabel, type: 'textarea', required: true },
              ],
            },
          ],
        },
        {
          label: ar.tree.changeLog.history,
          description: t.nodes.historyHint,
          fields: [
            {
              name: 'history',
              label: ar.tree.changeLog.history,
              type: 'join',
              collection: 'node-changes',
              on: 'node',
              defaultSort: '-createdAt',
              admin: {
                allowCreate: false,
                defaultColumns: ['createdAt', 'type', 'release', 'approver', 'reason', 'proposal'],
              },
            },
          ],
        },
      ],
    },
    {
      name: 'code',
      label: t.nodes.code,
      type: 'text',
      required: true,
      unique: true,
      access: { update: never },
      admin: { position: 'sidebar', description: t.nodes.codeHint },
      hooks: { beforeValidate: [({ value }) => normalizeCode(value)] },
      validate: (value: unknown) =>
        typeof value === 'string' && NODE_CODE.test(value) ? true : errors.codeFormat,
    },
    {
      name: 'level',
      label: t.nodes.level,
      type: 'select',
      required: true,
      options: options(LEVELS, t.levels),
      access: { update: majorField },
      admin: { position: 'sidebar' },
    },
    {
      name: 'parent',
      label: t.nodes.parent,
      type: 'relationship',
      relationTo: slug,
      access: { update: majorField },
      // Offer only live nodes exactly one level up.
      filterOptions: ({ data, id }) => {
        const above = LEVELS[LEVELS.indexOf(data?.level) - 1]
        // An archived node keeps its archived parent (enforceTreeRules refuses moving under one).
        const and: Where[] =
          data?.status === 'archived' ? [] : [{ status: { not_equals: 'archived' } }]
        if (above) and.push({ level: { equals: above } })
        if (id) and.push({ id: { not_equals: id } })
        return { and }
      },
      admin: {
        position: 'sidebar',
        allowCreate: false,
        condition: (data) => Boolean(data?.level) && data.level !== 'L1',
      },
    },
    {
      name: 'parentRelationType',
      label: t.nodes.relationType,
      type: 'select',
      options: options(RELATION_TYPES, t.relationTypes),
      access: { update: majorField },
      admin: {
        position: 'sidebar',
        condition: (data) => Boolean(data?.level) && data.level !== 'L1',
      },
    },
    {
      name: 'status',
      label: t.nodes.status,
      type: 'select',
      required: true,
      defaultValue: 'proposed',
      options: options(STATUSES, t.statuses),
      admin: { position: 'sidebar' },
    },
    {
      name: 'mergedInto',
      label: t.nodes.mergedInto,
      type: 'relationship',
      relationTo: slug,
      access: { create: majorField, update: majorField },
      filterOptions: ({ id }) => {
        const and: Where[] = [{ status: { equals: 'approved' } }]
        if (id) and.push({ id: { not_equals: id } })
        return { and }
      },
      admin: {
        position: 'sidebar',
        allowCreate: false,
        description: t.nodes.mergedIntoHint,
        condition: (data) => data?.status === 'archived',
      },
    },
    {
      name: 'activation',
      label: t.nodes.activation,
      type: 'select',
      required: true,
      defaultValue: 'listed',
      options: options(ACTIVATIONS, t.activations),
      admin: {
        position: 'sidebar',
        description: t.nodes.activationHint,
      },
    },
    {
      name: 'treeVersion',
      label: t.nodes.release,
      type: 'text',
      required: true,
      defaultValue: '0.1',
      admin: { position: 'sidebar' },
      validate: (value: unknown) =>
        typeof value === 'string' && /^\d+\.\d+$/.test(value) ? true : t.nodes.releaseExample,
    },
    changeReasonField,
    changeProposalField,
    // Derived fields: computed by the hooks above, never accepted from input.
    {
      name: 'path',
      type: 'text',
      index: true,
      access: { create: never, update: never },
      admin: { hidden: true },
    },
    {
      name: 'label',
      type: 'text',
      access: { create: never, update: never },
      admin: { hidden: true },
    },
    {
      name: 'nameKey',
      type: 'text',
      unique: true,
      access: { create: never, update: never },
      admin: { hidden: true },
    },
  ],
}

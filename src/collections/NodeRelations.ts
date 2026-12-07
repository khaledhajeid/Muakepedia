import type {
  Access,
  CollectionAfterChangeHook,
  CollectionAfterDeleteHook,
  CollectionBeforeChangeHook,
  CollectionConfig,
  FieldAccess,
  PayloadRequest,
  Where,
} from 'payload'
import { ValidationError } from 'payload'

import { relationId } from '@/access/roles'
import { treeMinor, verifiedStaff } from '@/access/tree'
import { changeProposalField, changeReasonField, recordChange } from '@/collections/NodeChanges'
import { ar } from '@/i18n/ar'
import type { ClassificationNode, NodeRelation } from '@/payload-types'
import { diffFields, LINK_FIELDS } from '@/tree/changes'
import { LINK_TYPES, linkIssues, NO_REVERSE_LINKS, type LinkType } from '@/tree/rules'

/*
 * Typed knowledge links between classification nodes (methodology §4.4, §8, Tables 8 and
 * 13; PLAN §7): from, to, type, note, date. Every link is a sub-property of skos:related;
 * the hierarchy itself lives in the node's `parent`.
 *
 * Integrity: no self-links, no links restating the hierarchy (a node and its ancestor or
 * descendant), no new links to archived nodes, no duplicates (and no reversed duplicate for
 * symmetric types or for "foundational", which cannot run both ways). The two ends are
 * fixed once created; a wrong link is deleted and recreated.
 *
 * Adding or removing a link is a minor tree change (Table 19): knowledge engineer or Super
 * Admin. The public sees links whose two ends are both approved.
 */

const slug = 'node-relations' as const
const errors = ar.tree.errors

const PUBLIC: Where = {
  and: [{ 'from.status': { equals: 'approved' } }, { 'to.status': { equals: 'approved' } }],
}

const readLinks: Access = async (args) => ((await verifiedStaff(args)) ? true : PUBLIC)
const minorOnly: Access = ({ req }) => treeMinor(req)
const never: FieldAccess = () => false

const fail = (req: PayloadRequest, path: string, message: string): never => {
  throw new ValidationError({ collection: slug, errors: [{ path, message }], req })
}

type End = Pick<ClassificationNode, 'id' | 'code' | 'path' | 'status'>

async function loadEnd(req: PayloadRequest, id: number | null): Promise<End | null> {
  if (id == null) return null
  try {
    return (await req.payload.findByID({
      collection: 'classification-nodes',
      id,
      depth: 0,
      overrideAccess: true,
      req,
    })) as End
  } catch {
    return null
  }
}

const enforceLinkRules: CollectionBeforeChangeHook<NodeRelation> = async ({
  data,
  operation,
  originalDoc,
  req,
}) => {
  const prev = operation === 'update' ? originalDoc : undefined
  const fromId = relationId(prev ? prev.from : data.from)
  const toId = relationId(prev ? prev.to : data.to)

  if (prev) {
    const moved =
      (data.from !== undefined && relationId(data.from) !== fromId) ||
      (data.to !== undefined && relationId(data.to) !== toId)
    if (moved) fail(req, 'from', errors.linkEndsFixed)
  }

  const [from, to] = await Promise.all([loadEnd(req, fromId), loadEnd(req, toId)])
  if (!from) return fail(req, 'from', errors.linkEndMissing)
  if (!to) return fail(req, 'to', errors.linkEndMissing)

  const type = (data.type ?? prev?.type) as LinkType
  if (!prev) {
    for (const issue of linkIssues(from, to)) fail(req, 'to', errors[issue])
  }

  const same = (a: number, b: number): Where => ({
    and: [{ from: { equals: a } }, { to: { equals: b } }, { type: { equals: type } }],
  })
  const { totalDocs } = await req.payload.count({
    collection: slug,
    where: {
      and: [
        {
          or: [
            same(from.id, to.id),
            ...(NO_REVERSE_LINKS.includes(type) ? [same(to.id, from.id)] : []),
          ],
        },
        ...(prev ? [{ id: { not_equals: prev.id } }] : []),
      ],
    },
    overrideAccess: true,
    req,
  })
  if (totalDocs) fail(req, 'type', errors.linkExists)

  return { ...data, label: `${from.code} ← ${to.code} (${ar.tree.linkTypes[type]})` }
}

/** Adding, editing and removing links are tree changes (Table 19), logged on the `from` node. */
async function logLink(
  req: PayloadRequest,
  doc: NodeRelation,
  type: 'linkAdded' | 'linkUpdated' | 'linkRemoved',
  diff: ReturnType<typeof diffFields>,
  reason?: unknown,
  proposal?: unknown,
) {
  const from = await loadEnd(req, relationId(doc.from))
  await recordChange(req, {
    entity: 'link',
    type,
    node: from?.id ?? null,
    nodeCode: from?.code ?? null,
    target: type === 'linkRemoved' ? null : relationId(doc.to),
    link: type === 'linkRemoved' ? null : doc.id,
    linkLabel: doc.label,
    diff,
    reason,
    proposal,
  })
}

const logLinkChange: CollectionAfterChangeHook<NodeRelation> = async ({
  data,
  doc,
  operation,
  previousDoc,
  req,
}) => {
  const prev = operation === 'update' ? previousDoc : null
  const diff = diffFields(prev, doc, LINK_FIELDS)
  if (prev && !Object.keys(diff).length) return doc
  await logLink(
    req,
    doc,
    prev ? 'linkUpdated' : 'linkAdded',
    diff,
    (data as { changeReason?: unknown }).changeReason,
    (data as { changeProposal?: unknown }).changeProposal,
  )
  return doc
}

const logLinkRemoval: CollectionAfterDeleteHook<NodeRelation> = async ({ doc, req }) => {
  await logLink(req, doc, 'linkRemoved', diffFields(doc, null, LINK_FIELDS))
}

export const NodeRelations: CollectionConfig = {
  slug,
  labels: { singular: ar.tree.links.singular, plural: ar.tree.links.plural },
  admin: {
    useAsTitle: 'label',
    defaultColumns: ['from', 'type', 'to', 'note'],
    description: ar.tree.links.description,
  },
  access: {
    read: readLinks,
    create: minorOnly,
    update: minorOnly,
    delete: minorOnly,
  },
  custom: { totp: { disableAccessWrapper: { read: true } } },
  hooks: {
    beforeChange: [enforceLinkRules],
    afterChange: [logLinkChange],
    afterDelete: [logLinkRemoval],
  },
  fields: [
    {
      type: 'row',
      fields: [
        {
          name: 'from',
          label: ar.tree.links.from,
          type: 'relationship',
          relationTo: 'classification-nodes',
          required: true,
          index: true,
          access: { update: never },
          filterOptions: { status: { not_equals: 'archived' } },
          admin: { allowCreate: false },
        },
        {
          name: 'type',
          label: ar.tree.links.type,
          type: 'select',
          required: true,
          options: LINK_TYPES.map((value) => ({ value, label: ar.tree.linkTypes[value] })),
        },
        {
          name: 'to',
          label: ar.tree.links.to,
          type: 'relationship',
          relationTo: 'classification-nodes',
          required: true,
          index: true,
          access: { update: never },
          filterOptions: ({ siblingData }) => {
            const and: Where[] = [{ status: { not_equals: 'archived' } }]
            const from = relationId((siblingData as Partial<NodeRelation>)?.from)
            if (from != null) and.push({ id: { not_equals: from } })
            return { and }
          },
          admin: { allowCreate: false },
        },
      ],
    },
    { name: 'note', label: ar.tree.links.note, type: 'textarea' },
    {
      name: 'date',
      label: ar.tree.links.createdAt,
      type: 'date',
      required: true,
      defaultValue: () => new Date().toISOString(),
      admin: { date: { pickerAppearance: 'dayOnly' } },
    },
    changeReasonField,
    changeProposalField,
    {
      name: 'label',
      type: 'text',
      access: { create: never, update: never },
      admin: { hidden: true },
    },
  ],
}

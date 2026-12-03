import type { Access, CollectionConfig, PayloadRequest } from 'payload'

import { activeUser } from '@/access/roles'
import { ar } from '@/i18n/ar'
import { CHANGE_TYPES, ENTITIES, type ChangeType, type Diff, type Entity } from '@/tree/changes'

/*
 * The tree's change log (methodology Table 17 "ChangeLog"; §10 card "changelog"; §12.2
 * step 5; §13.3): one entry per change to a node or a knowledge link, recording what
 * changed, in which release, when, by whom (the approver, who holds the authority to make
 * it), and why.
 *
 * Entries are written only by the node and link hooks and are append-only: no one creates,
 * edits or deletes them through the API. They keep the node's code as text, so the log
 * outlives a deleted node and doubles as the register of retired codes (§9.2: a code is
 * never reused).
 *
 * Staff read the log; the public reads the summary of each published release instead.
 */

const slug = 'node-changes' as const
const t = ar.tree

const never: Access = () => false
const staff: Access = ({ req }) => Boolean(activeUser(req.user))

export type ChangeEntry = {
  entity: Entity
  type: ChangeType
  node: number | null
  nodeCode: string | null
  target?: number | null
  link?: number | null
  linkLabel?: string | null
  diff?: Diff | null
  reason?: unknown
}

/** The single draft release, which collects changes until it is published. */
export async function openRelease(req: PayloadRequest): Promise<number | null> {
  const { docs } = await req.payload.find({
    collection: 'tree-releases',
    where: { status: { equals: 'draft' } },
    limit: 1,
    depth: 0,
    overrideAccess: true,
    req,
  })
  return docs[0]?.id ?? null
}

/** Appends an entry, inside the transaction of the change it records. */
export async function recordChange(req: PayloadRequest, entry: ChangeEntry): Promise<void> {
  const reason = typeof entry.reason === 'string' ? entry.reason.trim() : ''
  await req.payload.create({
    collection: slug,
    data: {
      ...entry,
      reason: reason || null,
      summary: [t.changeLog.types[entry.type], entry.nodeCode, entry.linkLabel]
        .filter(Boolean)
        .join(' — '),
      release: await openRelease(req),
      approver: activeUser(req.user)?.id ?? null,
    },
    depth: 0,
    overrideAccess: true,
    req,
  })
}

/** Shared by nodes and links: a reason given with a change, recorded and never stored on the doc. */
export const changeReasonField = {
  name: 'changeReason',
  label: t.changeLog.reasonInput,
  type: 'textarea',
  virtual: true,
  admin: { position: 'sidebar', description: t.changeLog.reasonHint },
} as const

export const NodeChanges: CollectionConfig = {
  slug,
  labels: { singular: t.changeLog.singular, plural: t.changeLog.plural },
  admin: {
    useAsTitle: 'summary',
    defaultColumns: ['createdAt', 'type', 'nodeCode', 'release', 'approver', 'reason'],
    listSearchableFields: ['nodeCode', 'linkLabel', 'reason'],
    description: t.changeLog.description,
  },
  defaultSort: '-createdAt',
  access: { read: staff, create: never, update: never, delete: never },
  fields: [
    {
      type: 'row',
      fields: [
        {
          name: 'entity',
          label: t.changeLog.entity,
          type: 'select',
          required: true,
          options: ENTITIES.map((value) => ({ value, label: t.changeLog.entities[value] })),
        },
        {
          name: 'type',
          label: t.changeLog.type,
          type: 'select',
          required: true,
          index: true,
          options: CHANGE_TYPES.map((value) => ({ value, label: t.changeLog.types[value] })),
        },
      ],
    },
    {
      type: 'row',
      fields: [
        {
          name: 'node',
          label: t.changeLog.node,
          type: 'relationship',
          relationTo: 'classification-nodes',
          index: true,
        },
        {
          name: 'nodeCode',
          label: t.changeLog.nodeCode,
          type: 'text',
          index: true,
        },
      ],
    },
    {
      type: 'row',
      fields: [
        {
          name: 'target',
          label: t.changeLog.target,
          type: 'relationship',
          relationTo: 'classification-nodes',
          admin: { condition: (data) => data?.entity === 'link' },
        },
        {
          name: 'link',
          label: t.changeLog.link,
          type: 'relationship',
          relationTo: 'node-relations',
          admin: { condition: (data) => data?.entity === 'link' },
        },
      ],
    },
    {
      name: 'linkLabel',
      label: t.changeLog.link,
      type: 'text',
      admin: { condition: (data) => data?.entity === 'link' },
    },
    { name: 'reason', label: t.changeLog.reason, type: 'textarea' },
    { name: 'diff', label: t.changeLog.diff, type: 'json' },
    {
      name: 'release',
      label: t.changeLog.release,
      type: 'relationship',
      relationTo: 'tree-releases',
      index: true,
      admin: { position: 'sidebar' },
    },
    {
      name: 'approver',
      label: t.changeLog.approver,
      type: 'relationship',
      relationTo: 'users',
      admin: { position: 'sidebar' },
    },
    // Title for lists and relationship pickers, composed when the entry is written.
    { name: 'summary', type: 'text', admin: { hidden: true } },
  ],
}

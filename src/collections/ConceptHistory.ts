import type {
  Access,
  CollectionBeforeChangeHook,
  CollectionConfig,
  FieldAccess,
  PayloadRequest,
} from 'payload'
import { ValidationError } from 'payload'

import { verifiedStaff } from '@/access/tree'
import { activeUser } from '@/access/roles'
import { ar } from '@/i18n/ar'
import { HISTORY_KINDS, type HistoryKind, PUBLIC_CONCEPT_STATUSES } from '@/terminology/rules'

/*
 * The history of the term base (P2-26; Doc 1 §8.7, Doc 2 §7.2 rule 5): earlier definitions
 * and Arabic equivalents, when they changed and on what source, and concepts merged, split,
 * deprecated or reinstated. Written only by the concept and term hooks (`recordHistory`),
 * never changed or removed. Readers see the history of published concepts; who made a
 * change is for staff.
 */

export const HISTORY_SLUG = 'concept-history' as const

const SERVER = 'mk:concept-history:server'
const t = ar.terminology

const never = () => false

/** Staff past 2FA: everything; anyone else: entries of published concepts. */
const read: Access = async (args) =>
  (await verifiedStaff(args)) || { 'concept.status': { in: [...PUBLIC_CONCEPT_STATUSES] } }

const staffField: FieldAccess = ({ req }) => verifiedStaff({ req } as Parameters<Access>[0])

export type HistoryEntry = {
  concept: number
  conceptCode?: string | null
  kind: HistoryKind
  term?: number | null
  termCode?: string | null
  before?: string | null
  after?: string | null
  source?: number | null
  note?: string | null
  targets?: number[]
}

/** Enters a change in the history, inside the caller's transaction. */
export async function recordHistory(req: PayloadRequest, entry: HistoryEntry): Promise<void> {
  req.context[SERVER] = true
  try {
    await req.payload.create({
      collection: HISTORY_SLUG,
      data: {
        ...entry,
        note: entry.note?.trim() || null,
        by: activeUser(req.user)?.id ?? null,
        at: new Date().toISOString(),
      },
      overrideAccess: true,
      req,
    })
  } finally {
    delete req.context[SERVER]
  }
}

const serverOnly: CollectionBeforeChangeHook = ({ data, req }) => {
  if (req.context[SERVER] !== true) {
    throw new ValidationError({
      collection: HISTORY_SLUG,
      errors: [{ path: 'kind', message: t.history.description }],
      req,
    })
  }
  return data
}

export const ConceptHistory: CollectionConfig = {
  slug: HISTORY_SLUG,
  labels: { singular: t.history.singular, plural: t.history.plural },
  admin: {
    useAsTitle: 'conceptCode',
    defaultColumns: ['conceptCode', 'kind', 'before', 'after', 'at'],
    description: t.history.description,
    group: t.group,
  },
  access: { read, create: never, update: never, delete: never },
  // Readers see published concepts' history without a session.
  custom: { totp: { disableAccessWrapper: { read: true } } },
  defaultSort: '-at',
  hooks: { beforeChange: [serverOnly] },
  fields: [
    {
      name: 'concept',
      label: t.concept,
      type: 'relationship',
      relationTo: 'concepts',
      required: true,
      index: true,
    },
    // Kept as text so the entry reads on its own.
    { name: 'conceptCode', label: t.conceptCode, type: 'text' },
    {
      name: 'kind',
      label: t.historyKind,
      type: 'select',
      required: true,
      options: HISTORY_KINDS.map((value) => ({ value, label: t.historyKinds[value] })),
    },
    { name: 'term', label: t.text, type: 'relationship', relationTo: 'terms' },
    { name: 'termCode', label: t.termCode, type: 'text' },
    { name: 'before', label: t.before, type: 'textarea' },
    { name: 'after', label: t.after, type: 'textarea' },
    { name: 'source', label: t.changeSource, type: 'relationship', relationTo: 'references' },
    {
      name: 'targets',
      label: t.target,
      type: 'relationship',
      relationTo: 'concepts',
      hasMany: true,
    },
    { name: 'note', label: t.note, type: 'textarea' },
    {
      name: 'by',
      label: t.by,
      type: 'relationship',
      relationTo: 'users',
      access: { read: staffField },
    },
    { name: 'at', label: t.at, type: 'date', required: true, index: true },
  ],
}

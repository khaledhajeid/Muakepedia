import type {
  Access,
  CollectionAfterChangeHook,
  CollectionBeforeChangeHook,
  CollectionBeforeDeleteHook,
  CollectionConfig,
  FieldAccess,
  PayloadRequest,
  Where,
} from 'payload'
import { ValidationError } from 'payload'

import { relationId } from '@/access/roles'
import { verifiedStaff } from '@/access/tree'
import { HISTORY_SLUG, recordHistory } from '@/collections/ConceptHistory'
import { ar } from '@/i18n/ar'
import { nextCode } from '@/lib/articleCode'
import { newLinksMeet } from '@/lib/newLinks'
import type { Concept } from '@/payload-types'
import { editsTerms } from '@/terminology/access'
import {
  canMoveConcept,
  CONCEPT_STATUSES,
  conceptGaps,
  type ConceptStatus,
  PUBLIC_CONCEPT_STATUSES,
  RETIRED_STATUSES,
} from '@/terminology/rules'
import { syncConcept, unsyncConcept } from '@/search/sync'

/*
 * Concepts (P2-26; Doc 1 §8, Doc 2 §7): the records of the term base, `MAC-…`, each with
 * its definition and that definition's source (or marked as the team's wording), field,
 * scope note, broader and related concepts and the articles that treat it. Its terms are
 * records of their own (`terms`). Rules in src/terminology/rules.ts.
 *
 * - A draft is the team's; made active, the concept is public (`/t/MAC-…`) and is never
 *   deleted after: it is deprecated, merged into another or split into others.
 * - Its name is its preferred Arabic term, kept in step by the term hooks.
 * - Changing the definition of a published concept, or its status, goes into the history
 *   (`concept-history`) with the definition's source and the editor's note; a changed
 *   definition sends its documented terms back to verification (they were documented
 *   against the old one).
 * - Editors, the Super Admin and the terminology officer edit; staff past 2FA read all,
 *   readers the published ones.
 */

export const CONCEPTS_SLUG = 'concepts' as const

const t = ar.terminology

/** Set by the term hooks when they only bring the concept's name in step. */
export const SYNC_NAME = 'mk:concepts:syncName'

const staff: Access = ({ req }) => editsTerms(req.user)

const read: Access = async (args) =>
  (await verifiedStaff(args)) || { status: { in: [...PUBLIC_CONCEPT_STATUSES] } }

const staffField: FieldAccess = ({ req }) => verifiedStaff({ req } as Parameters<Access>[0])

const approvedNodes: Where = { status: { equals: 'approved' } }
/** Concepts a link may point to: not merged or split away. */
const linkable: Where = { status: { in: ['draft', 'active', 'deprecated'] } }

type Problem = { path: string; message: string }

const fail = (req: PayloadRequest, errors: Problem[]): never => {
  throw new ValidationError({ collection: CONCEPTS_SLUG, errors, req })
}

const trimmed = (value: string | null | undefined) => value?.trim() || null

const ids = (values: unknown): number[] => [
  ...new Set(
    (Array.isArray(values) ? values : [])
      .map((v) => relationId(v as never))
      .filter((v): v is number => v != null),
  ),
]

/** The concept's preferred Arabic term, if it has one. */
export async function preferredArabic(req: PayloadRequest, conceptId: number) {
  const { docs } = await req.payload.find({
    collection: 'terms',
    where: {
      and: [
        { concept: { equals: conceptId } },
        { form: { equals: 'arabic' } },
        { usage: { equals: 'preferred' } },
      ],
    },
    limit: 1,
    depth: 0,
    overrideAccess: true,
    req,
    select: { text: true },
  })
  return docs[0] ?? null
}

/** How many of these concepts are active (other than `self`). */
async function activeAmong(req: PayloadRequest, list: number[], self?: number) {
  const wanted = list.filter((id) => id !== self)
  if (!wanted.length) return 0
  return (
    await req.payload.count({
      collection: CONCEPTS_SLUG,
      where: { and: [{ id: { in: wanted } }, { status: { equals: 'active' } }] },
      overrideAccess: true,
      req,
    })
  ).totalDocs
}

const checkConcept: CollectionBeforeChangeHook<Concept> = async ({
  data,
  operation,
  originalDoc,
  req,
}) => {
  const out: Partial<Concept> = { ...data }
  const prev = operation === 'update' ? (originalDoc as Concept | undefined) : undefined
  const id = prev?.id
  // A partial update sends only what changed: judge the concept as it will be stored.
  const cur = { ...prev, ...data } as Partial<Concept>

  // The code is the server's, given once and never changed.
  out.code = prev ? prev.code : await nextCode(req.payload, 'concept')

  const from: ConceptStatus = prev?.status ?? 'draft'
  const to: ConceptStatus = (cur.status ?? from) as ConceptStatus
  out.status = to
  if (!canMoveConcept(from, to)) {
    fail(req, [{ path: 'status', message: t.errors.transition(t.statuses[from], t.statuses[to]) }])
  }

  for (const key of ['definition', 'scopeNote', 'retirementNote', 'definitionLocator'] as const) {
    if (key in data) out[key] = trimmed(data[key])
  }
  if ('broader' in data) out.broader = ids(data.broader).filter((x) => x !== id)
  if ('related' in data) out.related = ids(data.related).filter((x) => x !== id)
  const definition = 'definition' in out ? out.definition : (prev?.definition ?? null)
  const retirementNote = 'retirementNote' in out ? out.retirementNote : prev?.retirementNote
  const definitionSource = relationId(cur.definitionSource ?? null)
  const field = relationId(cur.field ?? null)

  const preferred = id != null ? await preferredArabic(req, id) : null
  // The name follows the preferred Arabic term once there is one.
  out.nameAr = preferred?.text ?? (trimmed(cur.nameAr) || '')

  const problems: Problem[] = []
  const gaps = conceptGaps({
    definition,
    definitionSource,
    teamAuthored: cur.teamAuthored,
    field,
    preferredArabic: Boolean(preferred),
  })
  if (to === 'active' && from !== 'active' && gaps.length) {
    problems.push({
      // On the first missing field; the preferred term is added from the terms tab.
      path: gaps.find((g) => g !== 'preferredTerm') ?? 'status',
      message: t.errors.gaps(gaps.map((g) => t.gaps[g]).join('، ')),
    })
  }
  // A published concept keeps what made it publishable (its preferred term: src/collections/Terms.ts).
  if (to === 'active' && from === 'active') {
    for (const gap of gaps.filter((g) => g !== 'preferredTerm')) {
      problems.push({ path: gap, message: t.errors.gaps(t.gaps[gap]) })
    }
  }

  if (to === 'merged') {
    const target = relationId(cur.mergedInto ?? null)
    if (target == null || target === id || (await activeAmong(req, [target], id)) !== 1) {
      problems.push({ path: 'mergedInto', message: t.errors.mergedInto })
    }
    out.mergedInto = target
  } else {
    out.mergedInto = null
  }
  if (to === 'split') {
    const parts = ids(cur.splitInto).filter((x) => x !== id)
    out.splitInto = parts
    if (parts.length < 2 || (await activeAmong(req, parts, id)) !== parts.length) {
      problems.push({ path: 'splitInto', message: t.errors.splitInto })
    }
  } else {
    out.splitInto = []
  }
  if (RETIRED_STATUSES.includes(to) && to !== from && !retirementNote) {
    problems.push({ path: 'retirementNote', message: t.errors.retirementNote })
  }

  if (problems.length) fail(req, problems)
  return out
}

/** What the history keeps of a status change. */
const STATUS_ENTRY: Partial<
  Record<ConceptStatus, 'deprecation' | 'merge' | 'split' | 'reinstatement'>
> = {
  deprecated: 'deprecation',
  merged: 'merge',
  split: 'split',
}

const logConcept: CollectionAfterChangeHook<Concept> = async ({
  data,
  doc,
  operation,
  previousDoc,
  req,
}) => {
  if (operation !== 'update' || !previousDoc || req.context[SYNC_NAME]) return doc
  const note = (data as { changeNote?: string | null }).changeNote ?? null
  const base = { concept: doc.id, conceptCode: doc.code ?? null, note }
  const published = previousDoc.status !== 'draft'

  const definitionChanged =
    (previousDoc.definition ?? null) !== (doc.definition ?? null) ||
    relationId(previousDoc.definitionSource ?? null) !== relationId(doc.definitionSource ?? null) ||
    Boolean(previousDoc.teamAuthored) !== Boolean(doc.teamAuthored)

  if (published && definitionChanged) {
    await recordHistory(req, {
      ...base,
      kind: 'definition',
      before: previousDoc.definition ?? null,
      after: doc.definition ?? null,
      source: relationId(doc.definitionSource ?? null),
    })
  }

  if (previousDoc.status !== doc.status) {
    const kind =
      previousDoc.status === 'deprecated' && doc.status === 'active'
        ? 'reinstatement'
        : STATUS_ENTRY[doc.status as ConceptStatus]
    if (kind) {
      await recordHistory(req, {
        ...base,
        kind,
        before: t.statuses[previousDoc.status as ConceptStatus],
        after: t.statuses[doc.status as ConceptStatus],
        note: note ?? doc.retirementNote ?? null,
        targets:
          kind === 'merge' ? ids([doc.mergedInto]) : kind === 'split' ? ids(doc.splitInto) : [],
      })
    }
  }

  // Documented terms were checked against the old definition: back to verification.
  if (definitionChanged) {
    const { docs } = await req.payload.find({
      collection: 'terms',
      where: { and: [{ concept: { equals: doc.id } }, { status: { equals: 'documented' } }] },
      pagination: false,
      depth: 0,
      overrideAccess: true,
      req,
      select: { status: true },
    })
    for (const term of docs) {
      await req.payload.update({
        collection: 'terms',
        id: term.id,
        data: { status: 'verifying', verification: { secondCheck: false } },
        overrideAccess: true,
        req,
      })
    }
  }
  return doc
}

/** Only a draft that never got terms is deleted; a published concept is retired instead. */
const onlyEmptyDrafts: CollectionBeforeDeleteHook = async ({ id, req }) => {
  const concept = await req.payload.findByID({
    collection: CONCEPTS_SLUG,
    id,
    depth: 0,
    overrideAccess: true,
    req,
  })
  const terms = await req.payload.count({
    collection: 'terms',
    where: { concept: { equals: id } },
    overrideAccess: true,
    req,
  })
  if (concept.status !== 'draft' || terms.totalDocs > 0) {
    fail(req, [{ path: 'status', message: t.errors.deleteConcept }])
  }
}

const isStatus =
  (...statuses: ConceptStatus[]) =>
  (data: Partial<Concept>) =>
    statuses.includes(data?.status as ConceptStatus)

const saved = (data: Partial<Concept>) => Boolean(data?.code)

export const Concepts: CollectionConfig = {
  slug: CONCEPTS_SLUG,
  labels: { singular: t.concepts.singular, plural: t.concepts.plural },
  admin: {
    useAsTitle: 'nameAr',
    defaultColumns: ['code', 'nameAr', 'field', 'status', 'updatedAt'],
    listSearchableFields: ['code', 'nameAr'],
    description: t.concepts.description,
    group: t.group,
  },
  access: { read, create: staff, update: staff, delete: staff },
  // Readers see published concepts without a session; writes keep the 2FA wrapper.
  custom: { totp: { disableAccessWrapper: { read: true } } },
  hooks: {
    beforeChange: [checkConcept],
    afterChange: [logConcept, syncConcept],
    beforeDelete: [onlyEmptyDrafts],
    afterDelete: [unsyncConcept],
  },
  fields: [
    {
      name: 'nameAr',
      label: t.nameAr,
      type: 'text',
      required: true,
      index: true,
      admin: { description: t.nameArHint },
    },
    {
      type: 'tabs',
      tabs: [
        {
          label: t.tabDefinition,
          fields: [
            {
              name: 'definition',
              label: t.definition,
              type: 'textarea',
              admin: { description: t.definitionHint },
            },
            {
              type: 'row',
              fields: [
                {
                  name: 'definitionSource',
                  label: t.definitionSource,
                  type: 'relationship',
                  relationTo: 'references',
                  admin: { description: t.definitionSourceHint, width: '66%' },
                },
                {
                  name: 'definitionLocator',
                  label: t.definitionLocator,
                  type: 'text',
                  admin: { description: t.definitionLocatorHint, width: '34%' },
                },
              ],
            },
            {
              name: 'teamAuthored',
              label: t.teamAuthored,
              type: 'checkbox',
              defaultValue: false,
              admin: { description: t.teamAuthoredHint },
            },
            {
              name: 'scopeNote',
              label: t.scopeNote,
              type: 'textarea',
              admin: { description: t.scopeNoteHint },
            },
          ],
        },
        {
          label: t.tabTerms,
          fields: [
            {
              name: 'terms',
              label: t.termsJoin,
              type: 'join',
              collection: 'terms',
              on: 'concept',
              admin: { defaultColumns: ['text', 'form', 'usage', 'category', 'status'] },
            },
          ],
        },
        {
          label: t.tabRelations,
          fields: [
            {
              name: 'broader',
              label: t.broader,
              type: 'relationship',
              relationTo: CONCEPTS_SLUG,
              hasMany: true,
              filterOptions: linkable,
              validate: newLinksMeet(CONCEPTS_SLUG, linkable),
              admin: { allowCreate: false },
            },
            {
              name: 'narrower',
              label: t.narrower,
              type: 'join',
              collection: CONCEPTS_SLUG,
              on: 'broader',
              admin: { defaultColumns: ['code', 'nameAr', 'status'] },
            },
            {
              name: 'related',
              label: t.related,
              type: 'relationship',
              relationTo: CONCEPTS_SLUG,
              hasMany: true,
              filterOptions: linkable,
              validate: newLinksMeet(CONCEPTS_SLUG, linkable),
              admin: { description: t.relatedHint, allowCreate: false },
            },
            {
              name: 'articles',
              label: t.articles,
              type: 'relationship',
              relationTo: 'articles',
              hasMany: true,
              index: true,
              // Which unpublished articles exist is the team's business.
              access: { read: staffField },
              admin: { description: t.articlesHint, allowCreate: false },
            },
          ],
        },
        {
          label: t.tabHistory,
          fields: [
            {
              name: 'history',
              label: t.historyJoin,
              type: 'join',
              collection: HISTORY_SLUG,
              on: 'concept',
              admin: { defaultColumns: ['kind', 'before', 'after', 'at'] },
            },
          ],
        },
      ],
    },
    {
      name: 'code',
      label: t.code,
      type: 'text',
      unique: true,
      index: true,
      access: { create: () => false, update: () => false },
      admin: { position: 'sidebar', readOnly: true, description: t.codeHint, condition: saved },
    },
    {
      name: 'status',
      label: t.status,
      type: 'select',
      required: true,
      defaultValue: 'draft',
      index: true,
      options: CONCEPT_STATUSES.map((value) => ({ value, label: t.statuses[value] })),
      admin: { position: 'sidebar', description: t.statusHint },
    },
    {
      name: 'field',
      label: t.field,
      type: 'relationship',
      relationTo: 'classification-nodes',
      index: true,
      filterOptions: approvedNodes,
      validate: newLinksMeet('classification-nodes', approvedNodes),
      admin: { position: 'sidebar', description: t.fieldHint, allowCreate: false },
    },
    {
      name: 'mergedInto',
      label: t.mergedInto,
      type: 'relationship',
      relationTo: CONCEPTS_SLUG,
      filterOptions: { status: { equals: 'active' } },
      validate: newLinksMeet(CONCEPTS_SLUG, { status: { equals: 'active' } }),
      admin: {
        position: 'sidebar',
        description: t.mergedIntoHint,
        allowCreate: false,
        condition: isStatus('merged'),
      },
    },
    {
      name: 'splitInto',
      label: t.splitInto,
      type: 'relationship',
      relationTo: CONCEPTS_SLUG,
      hasMany: true,
      filterOptions: { status: { equals: 'active' } },
      validate: newLinksMeet(CONCEPTS_SLUG, { status: { equals: 'active' } }),
      admin: {
        position: 'sidebar',
        description: t.splitIntoHint,
        allowCreate: false,
        condition: isStatus('split'),
      },
    },
    {
      name: 'retirementNote',
      label: t.retirementNote,
      type: 'textarea',
      admin: { position: 'sidebar', condition: isStatus('deprecated', 'merged', 'split') },
    },
    {
      name: 'changeNote',
      label: t.changeNote,
      type: 'textarea',
      virtual: true,
      admin: { position: 'sidebar', description: t.changeNoteHint, condition: saved },
    },
  ],
}

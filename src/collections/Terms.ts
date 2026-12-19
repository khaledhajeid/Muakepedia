import type {
  Access,
  CollectionAfterChangeHook,
  CollectionBeforeChangeHook,
  CollectionBeforeDeleteHook,
  CollectionConfig,
  FieldAccess,
  PayloadRequest,
} from 'payload'
import { ValidationError } from 'payload'

import { activeUser, relationId } from '@/access/roles'
import { verifiedStaff } from '@/access/tree'
import { recordHistory } from '@/collections/ConceptHistory'
import { CONCEPTS_SLUG, SYNC_NAME } from '@/collections/Concepts'
import { ar } from '@/i18n/ar'
import { nextCode } from '@/lib/articleCode'
import { newLinksMeet } from '@/lib/newLinks'
import type { Concept, Term } from '@/payload-types'
import { documentsTerms, editsTerms } from '@/terminology/access'
import {
  NOVELTY_SENSES,
  preferredSlot,
  PUBLIC_CONCEPT_STATUSES,
  substantiveChange,
  TERM_CATEGORIES,
  TERM_ERROR_PATHS,
  termErrors,
  TERM_FORMS,
  TERM_STATUSES,
  TERM_USAGES,
  type TermForm,
  verifiableDefinition,
} from '@/terminology/rules'
import { syncTerm, unsyncTerm } from '@/search/sync'

/*
 * Terms (P2-26; Doc 1 §8.3–8.5, Doc 2 §7): each a record of its own, `MAT-…`, attached to
 * one concept: an Arabic form, an original-language form or an abbreviation; preferred,
 * alternate or proposed; with its category, editorial status and sources. Rules in
 * src/terminology/rules.ts.
 *
 * - One preferred term per form and language in a concept: preferring another makes the
 *   previous one an alternate. A published concept always keeps a preferred Arabic term,
 *   which is its name; changing it goes into the history as a change of equivalent.
 * - «موثّق» is set by the terminology officer after a second person checked the record
 *   (`verification.secondCheck`, stamped by the server with who and when), and only when the
 *   concept's definition comes from a verifiable source. Changing what was checked (wording,
 *   form, language, concept, sources) withdraws the check and sends a documented term back
 *   to verification.
 * - Readers see the terms of published concepts; who checked and documented them is staff's.
 */

export const TERMS_SLUG = 'terms' as const

const t = ar.terminology

const staff: Access = ({ req }) => editsTerms(req.user)

const read: Access = async (args) =>
  (await verifiedStaff(args)) || { 'concept.status': { in: [...PUBLIC_CONCEPT_STATUSES] } }

const staffField: FieldAccess = ({ req }) => verifiedStaff({ req } as Parameters<Access>[0])
const never: FieldAccess = () => false

type Problem = { path: string; message: string }

const fail = (req: PayloadRequest, errors: Problem[]): never => {
  throw new ValidationError({ collection: TERMS_SLUG, errors, req })
}

const ids = (values: unknown): number[] => [
  ...new Set(
    (Array.isArray(values) ? values : [])
      .map((v) => relationId(v as never))
      .filter((v): v is number => v != null),
  ),
]

const squash = (value: string | null | undefined) => value?.replace(/\s+/g, ' ').trim() || null

/** `EN` → `en`; region and script subtags keep their case (`en-GB`, `zh-Hans`). */
const langTag = (value: string | null | undefined): string | null => {
  const tag = squash(value)
  if (!tag) return null
  const [base, ...rest] = tag.split('-')
  return [base.toLowerCase(), ...rest].join('-')
}

const loadConcept = (req: PayloadRequest, id: number | null) =>
  id == null
    ? null
    : req.payload
        .findByID({ collection: CONCEPTS_SLUG, id, depth: 0, overrideAccess: true, req })
        .catch(() => null)

const isPreferredArabic = (term: Partial<Term> | undefined) =>
  term?.form === 'arabic' && term.usage === 'preferred'

const checkTerm: CollectionBeforeChangeHook<Term> = async ({
  data,
  operation,
  originalDoc,
  req,
}) => {
  const out: Partial<Term> = { ...data }
  const prev = operation === 'update' ? (originalDoc as Term | undefined) : undefined
  const cur = { ...prev, ...data } as Partial<Term>
  const user = activeUser(req.user)
  const problems: Problem[] = []

  out.code = prev ? prev.code : await nextCode(req.payload, 'term')
  out.text = squash(cur.text) ?? ''
  const form = (cur.form ?? 'arabic') as TermForm
  out.form = form
  out.lang = form === 'arabic' ? null : langTag(cur.lang)
  out.coiner = squash(cur.coiner)
  out.disputeNote = cur.status === 'disputed' ? (cur.disputeNote?.trim() ?? null) : null
  const sources = ids(cur.sources)
  out.sources = sources

  const conceptId = relationId(cur.concept ?? null)
  const concept = await loadConcept(req, conceptId)
  if (!concept) fail(req, [{ path: 'concept', message: t.errors.conceptRetired }])
  const movedIn = !prev || relationId(prev.concept ?? null) !== conceptId
  if (movedIn && (concept!.status === 'merged' || concept!.status === 'split')) {
    problems.push({ path: 'concept', message: t.errors.conceptRetired })
  }

  // What the officer and the second checker looked at changed: their check goes.
  const changed =
    prev != null &&
    substantiveChange(
      { ...prev, concept: relationId(prev.concept ?? null), sources: ids(prev.sources) },
      { ...out, concept: conceptId, sources },
    )
  let status = cur.status
  if (changed && prev?.status === 'documented' && status === 'documented') status = 'verifying'
  out.status = status

  const before = prev?.verification
  let secondCheck = changed ? false : Boolean(cur.verification?.secondCheck)
  let checkedBy = changed ? null : relationId(before?.checkedBy ?? null)
  let checkedAt = changed ? null : (before?.checkedAt ?? null)
  if (secondCheck && checkedBy == null) {
    if (!editsTerms(user)) {
      problems.push({ path: 'verification.secondCheck', message: t.errors.checker })
      secondCheck = false
    } else {
      checkedBy = user!.id
      checkedAt = new Date().toISOString()
    }
  }
  if (!secondCheck) {
    checkedBy = null
    checkedAt = null
    // Withdrawing the second check withdraws the documentation it supported.
    if (status === 'documented' && prev?.status === 'documented') status = 'verifying'
    out.status = status
  }

  let documentedBy = relationId(before?.documentedBy ?? null)
  let documentedAt = before?.documentedAt ?? null
  if (status === 'documented' && prev?.status !== 'documented') {
    if (!documentsTerms(user)) {
      problems.push({ path: 'status', message: t.errors.documenter })
    } else if (checkedBy == null || checkedBy === user!.id) {
      problems.push({ path: 'verification.secondCheck', message: t.errors.secondChecker })
    }
    if (concept && !verifiableDefinition(concept)) {
      problems.push({ path: 'status', message: t.errors.documentedDefinition })
    }
    documentedBy = user?.id ?? null
    documentedAt = new Date().toISOString()
  } else if (status !== 'documented') {
    documentedBy = null
    documentedAt = null
  }
  out.verification = { secondCheck, checkedBy, checkedAt, documentedBy, documentedAt }

  for (const error of termErrors({
    text: out.text,
    form,
    lang: out.lang,
    usage: cur.usage,
    status,
    sources: sources.length,
    coiner: out.coiner,
    coinerSource: relationId(cur.coinerSource ?? null),
    novelty: cur.novelty,
    disputeNote: out.disputeNote,
  })) {
    problems.push({ path: TERM_ERROR_PATHS[error], message: t.errors[error] })
  }
  if (!cur.novelty?.claimed) {
    out.novelty = { claimed: false, sense: null, databases: null, queries: null, searchedAt: null }
  }
  if (!out.coiner) out.coinerSource = null

  // A published concept keeps a preferred Arabic term: its name.
  const prevConcept = relationId(prev?.concept ?? null)
  const stays = form === 'arabic' && cur.usage === 'preferred' && conceptId === prevConcept
  if (prev && isPreferredArabic(prev) && !stays) {
    const owner = prevConcept === conceptId ? concept : await loadConcept(req, prevConcept)
    if (owner && owner.status !== 'draft') {
      const others = await req.payload.count({
        collection: TERMS_SLUG,
        where: {
          and: [
            { concept: { equals: prevConcept } },
            { form: { equals: 'arabic' } },
            { usage: { equals: 'preferred' } },
            { id: { not_equals: prev.id } },
          ],
        },
        overrideAccess: true,
        req,
      })
      if (!others.totalDocs) problems.push({ path: 'usage', message: t.errors.lastPreferred })
    }
  }

  if (problems.length) fail(req, problems)
  return out
}

/**
 * After a save: preferring a term makes the concept's previous preferred term of the same
 * form and language an alternate; the preferred Arabic term names its concept, and on a
 * published concept a new name is a change of equivalent in the history.
 */
const followTerm: CollectionAfterChangeHook<Term> = async ({ doc, req }) => {
  const conceptId = relationId(doc.concept ?? null)
  if (conceptId == null) return doc

  if (doc.usage === 'preferred') {
    const slot = preferredSlot(doc.form as TermForm, doc.lang)
    const { docs } = await req.payload.find({
      collection: TERMS_SLUG,
      where: {
        and: [
          { concept: { equals: conceptId } },
          { form: { equals: doc.form } },
          { usage: { equals: 'preferred' } },
          { id: { not_equals: doc.id } },
        ],
      },
      pagination: false,
      depth: 0,
      overrideAccess: true,
      req,
      select: { form: true, lang: true },
    })
    for (const other of docs) {
      if (preferredSlot(other.form as TermForm, other.lang) !== slot) continue
      await req.payload.update({
        collection: TERMS_SLUG,
        id: other.id,
        data: { usage: 'alternate' },
        overrideAccess: true,
        req,
      })
    }
  }

  if (isPreferredArabic(doc)) {
    const concept = (await loadConcept(req, conceptId)) as Concept | null
    if (concept && concept.nameAr !== doc.text) {
      req.context[SYNC_NAME] = true
      try {
        await req.payload.update({
          collection: CONCEPTS_SLUG,
          id: conceptId,
          data: { nameAr: doc.text },
          overrideAccess: true,
          req,
        })
      } finally {
        delete req.context[SYNC_NAME]
      }
      if (concept.status !== 'draft') {
        await recordHistory(req, {
          concept: conceptId,
          conceptCode: concept.code ?? null,
          kind: 'equivalent',
          term: doc.id,
          termCode: doc.code ?? null,
          before: concept.nameAr,
          after: doc.text,
          source: ids(doc.sources)[0] ?? null,
        })
      }
    }
  }
  return doc
}

/** Terms of a published concept stay; a draft's may be removed. */
const onlyDraftConcepts: CollectionBeforeDeleteHook = async ({ id, req }) => {
  const term = await req.payload.findByID({
    collection: TERMS_SLUG,
    id,
    depth: 0,
    overrideAccess: true,
    req,
  })
  const concept = await loadConcept(req, relationId(term.concept ?? null))
  if (concept && concept.status !== 'draft') {
    fail(req, [{ path: 'concept', message: t.errors.deleteTerm }])
  }
}

const formIs =
  (...forms: TermForm[]) =>
  (_: unknown, sibling: Partial<Term>) =>
    forms.includes(sibling?.form as TermForm)

export const Terms: CollectionConfig = {
  slug: TERMS_SLUG,
  labels: { singular: t.terms.singular, plural: t.terms.plural },
  admin: {
    useAsTitle: 'text',
    defaultColumns: ['code', 'text', 'concept', 'form', 'usage', 'status'],
    listSearchableFields: ['code', 'text'],
    description: t.terms.description,
    group: t.group,
  },
  access: { read, create: staff, update: staff, delete: staff },
  custom: { totp: { disableAccessWrapper: { read: true } } },
  hooks: {
    beforeChange: [checkTerm],
    afterChange: [followTerm, syncTerm],
    beforeDelete: [onlyDraftConcepts],
    afterDelete: [unsyncTerm],
  },
  fields: [
    {
      name: 'concept',
      label: t.concept,
      type: 'relationship',
      relationTo: CONCEPTS_SLUG,
      required: true,
      index: true,
      filterOptions: { status: { in: ['draft', 'active', 'deprecated'] } },
      validate: newLinksMeet(CONCEPTS_SLUG, { status: { in: ['draft', 'active', 'deprecated'] } }),
      admin: { allowCreate: false },
    },
    {
      type: 'row',
      fields: [
        { name: 'text', label: t.text, type: 'text', required: true, index: true },
        {
          name: 'form',
          label: t.form,
          type: 'select',
          required: true,
          defaultValue: 'arabic',
          options: TERM_FORMS.map((value) => ({ value, label: t.forms[value] })),
        },
        {
          name: 'lang',
          label: t.lang,
          type: 'text',
          admin: { description: t.langHint, condition: formIs('original', 'abbreviation') },
        },
      ],
    },
    {
      type: 'row',
      fields: [
        {
          name: 'usage',
          label: t.usage,
          type: 'select',
          required: true,
          defaultValue: 'alternate',
          options: TERM_USAGES.map((value) => ({ value, label: t.usages[value] })),
          admin: { description: t.usageHint },
        },
        {
          name: 'category',
          label: t.category,
          type: 'select',
          required: true,
          options: TERM_CATEGORIES.map((value) => ({ value, label: t.categories[value] })),
          admin: { description: t.categoryHint },
        },
        {
          name: 'status',
          label: t.termStatus,
          type: 'select',
          required: true,
          index: true,
          options: TERM_STATUSES.map((value) => ({ value, label: t.termStatuses[value] })),
          admin: { description: t.termStatusHint },
        },
      ],
    },
    {
      name: 'sources',
      label: t.sources,
      type: 'relationship',
      relationTo: 'references',
      hasMany: true,
      admin: { description: t.sourcesHint },
    },
    {
      name: 'disputeNote',
      label: t.disputeNote,
      type: 'textarea',
      admin: {
        description: t.disputeNoteHint,
        condition: (_, sibling) => sibling?.status === 'disputed',
      },
    },
    {
      type: 'row',
      fields: [
        {
          name: 'coiner',
          label: t.coiner,
          type: 'text',
          admin: { description: t.coinerHint, width: '50%' },
        },
        {
          name: 'coinerSource',
          label: t.coinerSource,
          type: 'relationship',
          relationTo: 'references',
          admin: { width: '50%', condition: (_, sibling) => Boolean(sibling?.coiner) },
        },
      ],
    },
    {
      name: 'novelty',
      label: t.novelty,
      type: 'group',
      fields: [
        {
          name: 'claimed',
          label: t.noveltyClaimed,
          type: 'checkbox',
          defaultValue: false,
          admin: { description: t.noveltyClaimedHint },
        },
        {
          type: 'row',
          admin: { condition: (_, sibling) => Boolean(sibling?.claimed) },
          fields: [
            {
              name: 'sense',
              label: t.noveltySense,
              type: 'select',
              options: NOVELTY_SENSES.map((value) => ({ value, label: t.noveltySenses[value] })),
              admin: { width: '50%' },
            },
            {
              name: 'searchedAt',
              label: t.noveltySearchedAt,
              type: 'date',
              admin: { width: '50%' },
            },
          ],
        },
        {
          name: 'databases',
          label: t.noveltyDatabases,
          type: 'textarea',
          admin: { condition: (_, sibling) => Boolean(sibling?.claimed) },
        },
        {
          name: 'queries',
          label: t.noveltyQueries,
          type: 'textarea',
          admin: { condition: (_, sibling) => Boolean(sibling?.claimed) },
        },
      ],
    },
    {
      name: 'code',
      label: t.code,
      type: 'text',
      unique: true,
      index: true,
      access: { create: never, update: never },
      admin: {
        position: 'sidebar',
        readOnly: true,
        description: t.codeHint,
        condition: (data) => Boolean(data?.code),
      },
    },
    {
      name: 'verification',
      label: t.verification,
      type: 'group',
      access: { read: staffField },
      admin: { position: 'sidebar' },
      fields: [
        {
          name: 'secondCheck',
          label: t.secondCheck,
          type: 'checkbox',
          defaultValue: false,
          admin: { description: t.secondCheckHint },
        },
        {
          name: 'checkedBy',
          label: t.checkedBy,
          type: 'relationship',
          relationTo: 'users',
          access: { create: never, update: never },
          admin: { readOnly: true, condition: (_, sibling) => Boolean(sibling?.checkedBy) },
        },
        {
          name: 'checkedAt',
          label: t.checkedAt,
          type: 'date',
          access: { create: never, update: never },
          admin: { readOnly: true, condition: (_, sibling) => Boolean(sibling?.checkedAt) },
        },
        {
          name: 'documentedBy',
          label: t.documentedBy,
          type: 'relationship',
          relationTo: 'users',
          access: { create: never, update: never },
          admin: { readOnly: true, condition: (_, sibling) => Boolean(sibling?.documentedBy) },
        },
        {
          name: 'documentedAt',
          label: t.documentedAt,
          type: 'date',
          access: { create: never, update: never },
          admin: { readOnly: true, condition: (_, sibling) => Boolean(sibling?.documentedAt) },
        },
      ],
    },
  ],
}

import type {
  Access,
  CollectionAfterChangeHook,
  CollectionBeforeChangeHook,
  CollectionConfig,
  Condition,
  Field,
  FieldAccess,
  PayloadRequest,
  Where,
} from 'payload'
import { ValidationError } from 'payload'

import { activeUser, hasCapability, isSuperAdmin, relationId } from '@/access/roles'
import { treePropose } from '@/access/tree'
import { ar } from '@/i18n/ar'
import { normalizeArabic } from '@/lib/arabicNormalize'
import { appendOnly, commented } from '@/lib/thread'
import type { ClassificationNode, NodeProposal } from '@/payload-types'
import { implementProposal } from '@/tree/implementProposal'
import { notifyProposal } from '@/tree/proposalNotify'
import {
  canMove,
  EDITABLE_STATUSES,
  missingFields,
  OPEN_PROPOSAL_STATUSES,
  partiesOf,
  PROPOSAL_KINDS,
  PROPOSAL_STATUSES,
  proposalCategory,
  CATEGORIES,
  type Actor,
  type FormField,
  type ProposalForm,
  type ProposalKind,
  type ProposalStatus,
} from '@/tree/proposals'
import {
  LEVELS,
  LINK_TYPES,
  NODE_CODE,
  normalizeCode,
  RELATION_TYPES,
  type Level,
} from '@/tree/rules'

/*
 * Node proposals (P2-14; methodology §12–13, Tables 18–19; PLAN §2, §7, §8). Any active
 * staff member submits a proposal on the 12-field form; the knowledge engineer screens it
 * (complete, not a duplicate, a sound code), may record a specialist's opinion, and decides
 * a minor one (leadership is emailed); leadership (the Super Admin) decides a major one. An
 * approved proposal is then carried out in the tree, citing it in the change log, and the
 * submitter is told the decision and its reasons. The rules are in src/tree/proposals.ts.
 *
 * - The submitter edits the form until it is screened, or after it is returned; nobody else
 *   edits it (field access), and what it asks for (its kind) never changes.
 * - The category is computed from the form (Table 19); a knowledge engineer may raise a
 *   minor proposal to major, never the reverse.
 * - Status changes are checked here whoever sends them; the panel (ProposalReview) only
 *   offers the ones the viewer may make. Who did what, and when, is set by the server.
 * - Comments are append-only, and a closed proposal (rejected, carried out, withdrawn) is
 *   kept as the record and never changes.
 *
 * Knowledge engineers and the Super Admin read every proposal; everyone else their own.
 */

const slug = 'node-proposals' as const
const t = ar.proposals
const errors = t.errors

const options = <K extends string>(values: readonly K[], labels: Record<K, string>) =>
  values.map((value) => ({ value, label: labels[value] }))

const actorOf = (req: PayloadRequest): Actor | null => {
  const user = activeUser(req.user)
  return user
    ? {
        id: user.id,
        superAdmin: isSuperAdmin(user),
        knowledgeEngineer: hasCapability(user, 'knowledgeEngineer'),
      }
    : null
}

const read: Access = ({ req }) => {
  const actor = actorOf(req)
  if (!actor) return false
  if (actor.superAdmin || actor.knowledgeEngineer) return true
  return { submitter: { equals: actor.id } }
}

const never: FieldAccess = () => false

/** The form: anyone filling a new one, then only its submitter, until it is screened. */
const formAccess: FieldAccess = ({ req, doc }) => {
  if (!doc) return true
  const user = activeUser(req.user)
  return Boolean(
    user &&
    user.id === relationId(doc.submitter ?? null) &&
    EDITABLE_STATUSES.includes(doc.status as ProposalStatus),
  )
}

const fail = (req: PayloadRequest, path: string, message: string): never => {
  throw new ValidationError({ collection: slug, errors: [{ path, message }], req })
}

/** The form's own fields, in order. */
const FORM_FIELDS = [
  'target',
  'nameAr',
  'nameEn',
  'synonymsAr',
  'level',
  'definition',
  'scope',
  'includes',
  'excludes',
  'proposedCode',
  'parent',
  'parentRelationType',
  'mergeInto',
  'relations',
  'sources',
  'justification',
  'expectedMaterial',
  'coi',
] as const

type Node = Pick<ClassificationNode, 'id' | 'level' | 'label' | 'code' | 'status'>

async function loadNode(req: PayloadRequest, value: unknown): Promise<Node | null> {
  const id = relationId(value as number | null)
  if (id == null) return null
  return (await req.payload
    .findByID({ collection: 'classification-nodes', id, depth: 0, overrideAccess: true, req })
    .catch(() => null)) as Node | null
}

const titleOf = (id: number, kind: ProposalKind, nameAr?: string | null, target?: Node | null) =>
  t.title(id, [t.kinds[kind], nameAr || target?.label].filter(Boolean).join(' — '))

const labelOf = (field: FormField, kind: ProposalKind | null | undefined): string => {
  if (field === 'kind') return t.kind
  if (field === 'target') return t.target
  if (field === 'justification' && kind !== 'create') return t.fields.justificationChange
  return t.fields[field as keyof typeof t.fields] as string
}

const countOf = async (req: PayloadRequest, collection: 'classification-nodes', where: Where) =>
  (await req.payload.count({ collection, where, overrideAccess: true, req })).totalDocs

/**
 * Step 2's automatic checks, beyond completeness: the proposed code is well formed, has
 * never been used (the change log keeps retired ones) and is not claimed by another open
 * proposal; the name and synonyms belong to no other node (rule 3: one entry per concept).
 */
async function screeningIssues(req: PayloadRequest, form: NodeProposal): Promise<void> {
  if (form.kind === 'create') {
    const code = normalizeCode(form.proposedCode) as string
    if (!NODE_CODE.test(code)) fail(req, 'proposedCode', errors.codeFormat)
    const used =
      (await countOf(req, 'classification-nodes', { code: { equals: code } })) ||
      (
        await req.payload.count({
          collection: 'node-changes',
          where: { nodeCode: { equals: code } },
          overrideAccess: true,
          req,
        })
      ).totalDocs ||
      (
        await req.payload.count({
          collection: slug,
          where: {
            and: [
              { proposedCode: { equals: code } },
              { status: { in: OPEN_PROPOSAL_STATUSES } },
              { id: { not_equals: form.id } },
            ],
          },
          overrideAccess: true,
          req,
        })
      ).totalDocs
    if (used) fail(req, 'proposedCode', errors.codeTaken)
  }
  if (form.kind === 'create' || form.kind === 'update') {
    const names = [form.nameAr, ...(form.synonymsAr ?? []).map((s) => s.name)]
    const keys = [...new Set(names.map((n) => normalizeArabic(n ?? '')).filter(Boolean))]
    const target = relationId(form.target ?? null)
    if (
      keys.length &&
      (await countOf(req, 'classification-nodes', {
        and: [
          { or: [{ nameKey: { in: keys } }, { 'synonymsAr.key': { in: keys } }] },
          ...(form.kind === 'update' && target != null ? [{ id: { not_equals: target } }] : []),
        ],
      }))
    ) {
      fail(req, 'nameAr', errors.duplicateName)
    }
  }
}

/** The fields the server alone sets, as they were. */
const KEPT = [
  'kind',
  'status',
  'category',
  'escalated',
  'submitter',
  'submittedAt',
  'screenedBy',
  'screenedAt',
  'consultation',
  'decidedBy',
  'decidedAt',
  'rationale',
  'deciderCoi',
  'leadershipNotifiedAt',
  'implementedBy',
  'implementedAt',
  'resultNode',
] as const

const trimmed = (value: unknown) => (typeof value === 'string' ? value.trim() || null : null)

const enforceProposal: CollectionBeforeChangeHook<NodeProposal> = async ({
  data,
  operation,
  originalDoc,
  req,
}) => {
  const actor = actorOf(req)
  if (!actor) return fail(req, 'status', errors.transition)
  const now = new Date().toISOString()

  if (operation === 'create') {
    const kind = data.kind as ProposalKind
    if (!PROPOSAL_KINDS.includes(kind)) return fail(req, 'kind', errors.incomplete(t.kind))
    const target = kind === 'create' ? null : await loadNode(req, data.target)
    const level = kind === 'create' ? (data.level as Level) : target?.level
    const form: Partial<NodeProposal> = {}
    for (const f of FORM_FIELDS) (form as Record<string, unknown>)[f] = data[f]
    return {
      ...form,
      kind,
      title: t.kinds[kind],
      status: 'submitted',
      category: proposalCategory({ ...(form as ProposalForm), kind, level }),
      escalated: false,
      submitter: actor.id,
      submittedAt: now,
      comments: appendOnly(data.comments, [], actor.id),
    }
  }

  const prev = originalDoc as NodeProposal
  const from = prev.status as ProposalStatus
  if (!OPEN_PROPOSAL_STATUSES.includes(from)) return fail(req, 'status', errors.closed)

  // The form as it now stands (field access has already dropped anyone else's edits).
  const form = { ...prev } as NodeProposal
  for (const f of FORM_FIELDS) {
    if (data[f] !== undefined) (form as unknown as Record<string, unknown>)[f] = data[f]
  }
  const kind = prev.kind as ProposalKind
  const target = kind === 'create' ? null : await loadNode(req, form.target)
  const level = kind === 'create' ? (form.level as Level) : target?.level

  const submitter = relationId(prev.submitter ?? null)
  const out: Partial<NodeProposal> = { ...form }
  for (const f of KEPT) (out as Record<string, unknown>)[f] = prev[f]
  out.comments = appendOnly(data.comments, prev.comments, actor.id)
  out.title = titleOf(prev.id, kind, form.nameAr, target)

  // Raising a minor proposal to leadership: the screener's call, before the decision.
  if (data.escalated !== undefined && Boolean(data.escalated) !== Boolean(prev.escalated)) {
    if (!data.escalated) fail(req, 'escalated', errors.escalateOnly)
    const parties = partiesOf(actor, submitter, prev.category as 'minor' | 'major')
    if (!parties.includes('screener') || !['submitted', 'screened'].includes(from)) {
      fail(req, 'escalated', errors.transition)
    }
    out.escalated = true
  }
  out.category = out.escalated ? 'major' : proposalCategory({ ...(form as ProposalForm), level })
  const parties = partiesOf(actor, submitter, out.category)

  // Step 3: the screener records the specialist consulted, while the decision is pending.
  const consultation = data.consultation
  const prevConsultation = prev.consultation ?? {}
  if (
    consultation &&
    (['consultant', 'external', 'opinion'] as const).some(
      (k) => (consultation[k] ?? null) !== (prevConsultation[k] ?? null),
    )
  ) {
    if (!parties.includes('screener') || from !== 'screened') {
      fail(req, 'consultation', errors.transition)
    }
    out.consultation = {
      consultant: trimmed(consultation.consultant),
      external: Boolean(consultation.external),
      opinion: trimmed(consultation.opinion),
      consultedAt: now,
    }
  }

  const to = (data.status ?? from) as ProposalStatus
  if (to === from) return out
  if (!canMove(parties, from, to)) return fail(req, 'status', errors.transition)

  switch (to) {
    case 'screened': {
      const missing = missingFields({ ...(form as ProposalForm), level })
      if (missing.length) {
        fail(req, missing[0], errors.incomplete(missing.map((f) => labelOf(f, kind)).join('، ')))
      }
      await screeningIssues(req, form)
      out.screenedBy = actor.id
      out.screenedAt = now
      break
    }
    case 'returned':
      // Returning says what is missing: it comes with a new comment.
      if (!commented(out.comments, prev.comments)) fail(req, 'comments', errors.commentRequired)
      break
    case 'approved':
    case 'rejected': {
      const rationale = trimmed(data.rationale)
      if (!rationale) fail(req, 'rationale', errors.rationaleRequired)
      out.rationale = rationale
      out.deciderCoi = trimmed(data.deciderCoi)
      out.decidedBy = actor.id
      out.decidedAt = now
      if (out.category === 'minor') out.leadershipNotifiedAt = now
      break
    }
    case 'implemented':
      out.resultNode = await implementProposal(req, { ...prev, ...out } as NodeProposal)
      out.implementedBy = actor.id
      out.implementedAt = now
      break
  }
  out.status = to
  return out
}

/** The registration number in the title, and who is emailed at each step. */
const followUp: CollectionAfterChangeHook<NodeProposal> = async ({
  doc,
  operation,
  previousDoc,
  req,
}) => {
  if (operation === 'create') {
    const target = await loadNode(req, doc.target)
    const title = titleOf(doc.id, doc.kind as ProposalKind, doc.nameAr, target)
    await req.payload.db.updateOne({ collection: slug, id: doc.id, data: { title }, req })
    doc = { ...doc, title }
    await notifyProposal(req, doc, 'submitted')
    return doc
  }

  const from = previousDoc?.status
  const minor = doc.category === 'minor'
  if (doc.status === from) {
    if (doc.escalated && !previousDoc?.escalated && doc.status === 'screened') {
      await notifyProposal(req, doc, 'major')
    }
    return doc
  }
  switch (doc.status) {
    case 'submitted':
      await notifyProposal(req, doc, 'submitted')
      break
    case 'screened':
      if (!minor) await notifyProposal(req, doc, 'major')
      break
    case 'returned':
    case 'implemented':
      await notifyProposal(req, doc, doc.status)
      break
    case 'approved':
    case 'rejected':
      await notifyProposal(req, doc, doc.status)
      if (minor) await notifyProposal(req, doc, 'minorDecided')
      break
  }
  return doc
}

/* ------------------------------------------------------------------ fields */

const when =
  (...kinds: ProposalKind[]): Condition =>
  (data) =>
    kinds.includes(data?.kind)

const nodeField = (
  name: 'target' | 'parent' | 'mergeInto',
  label: string,
  condition: Condition,
  description?: string,
): Field => ({
  name,
  label,
  type: 'relationship',
  relationTo: 'classification-nodes',
  access: { update: formAccess },
  filterOptions:
    name === 'parent'
      ? ({ data }) => {
          const above = LEVELS[LEVELS.indexOf(data?.level) - 1]
          const and: Where[] = [{ status: { not_equals: 'archived' } }]
          if (data?.kind === 'create' && above) and.push({ level: { equals: above } })
          return { and }
        }
      : { status: { not_equals: 'archived' } },
  admin: { allowCreate: false, condition, description },
})

const list = (name: 'includes' | 'excludes', label: string): Field => ({
  name,
  label,
  labels: { singular: t.fields.item, plural: label },
  type: 'array',
  access: { update: formAccess },
  admin: { condition: when('create', 'update') },
  fields: [{ name: 'item', label: t.fields.item, type: 'text', required: true }],
})

/** Who did what and when: shown in the sidebar, set only by the server. */
const record = (name: string, label: string, type: 'users' | 'date' | 'node'): Field =>
  type === 'date'
    ? {
        name,
        label,
        type: 'date',
        index: name === 'submittedAt',
        access: { create: never, update: never },
        admin: {
          position: 'sidebar',
          readOnly: true,
          date: { pickerAppearance: 'dayAndTime' },
        },
      }
    : {
        name,
        label,
        type: 'relationship',
        relationTo: type === 'users' ? 'users' : 'classification-nodes',
        index: name === 'submitter',
        access: { create: never, update: never },
        admin: { position: 'sidebar', readOnly: true },
      }

export const NodeProposals: CollectionConfig = {
  slug,
  labels: { singular: t.singular, plural: t.plural },
  admin: {
    useAsTitle: 'title',
    defaultColumns: ['title', 'category', 'status', 'submitter', 'submittedAt'],
    listSearchableFields: ['title', 'nameAr', 'nameEn', 'proposedCode'],
    description: t.description,
  },
  defaultSort: '-submittedAt',
  access: {
    read,
    create: ({ req }) => treePropose(req),
    update: read,
    delete: ({ req }) => isSuperAdmin(req.user),
  },
  hooks: { beforeChange: [enforceProposal], afterChange: [followUp] },
  fields: [
    // The six steps, the decision, the actions open to the viewer, and the comment thread.
    {
      name: 'review',
      type: 'ui',
      admin: {
        components: { Field: '/components/admin/proposals/ProposalReview#ProposalReview' },
      },
    },
    {
      name: 'kind',
      label: t.kind,
      type: 'select',
      required: true,
      options: options(PROPOSAL_KINDS, t.kinds),
      access: { update: never },
      admin: { description: t.hints.kind },
    },
    nodeField('target', t.target, when('update', 'move', 'merge', 'archive', 'link'), t.targetHint),
    {
      type: 'collapsible',
      label: t.form,
      admin: { condition: when('create', 'update') },
      fields: [
        {
          type: 'row',
          fields: [
            {
              name: 'nameAr',
              label: t.fields.nameAr,
              type: 'text',
              access: { update: formAccess },
            },
            {
              name: 'nameEn',
              label: t.fields.nameEn,
              type: 'text',
              access: { update: formAccess },
            },
          ],
        },
        {
          name: 'synonymsAr',
          label: t.fields.synonymsAr,
          labels: { singular: t.fields.synonymsAr, plural: t.fields.synonymsAr },
          type: 'array',
          access: { update: formAccess },
          fields: [{ name: 'name', label: t.fields.synonym, type: 'text', required: true }],
        },
        {
          name: 'level',
          label: t.fields.level,
          type: 'select',
          options: options(LEVELS, ar.tree.levels),
          access: { update: formAccess },
          admin: { condition: when('create') },
        },
        {
          name: 'definition',
          label: t.fields.definition,
          type: 'textarea',
          access: { update: formAccess },
        },
        { name: 'scope', label: t.fields.scope, type: 'textarea', access: { update: formAccess } },
        list('includes', t.fields.includes),
        list('excludes', t.fields.excludes),
      ],
    },
    {
      type: 'collapsible',
      label: t.fields.position,
      admin: { condition: when('create', 'move', 'merge') },
      fields: [
        {
          name: 'proposedCode',
          label: t.fields.proposedCode,
          type: 'text',
          index: true,
          access: { update: formAccess },
          hooks: { beforeValidate: [({ value }) => normalizeCode(value) || null] },
          validate: (value: unknown) =>
            value == null || value === '' || (typeof value === 'string' && NODE_CODE.test(value))
              ? true
              : errors.codeFormat,
          admin: { condition: when('create'), description: t.hints.proposedCode },
        },
        {
          type: 'row',
          fields: [
            nodeField(
              'parent',
              t.fields.parent,
              (data) => data?.kind === 'move' || (data?.kind === 'create' && data?.level !== 'L1'),
            ),
            {
              name: 'parentRelationType',
              label: t.fields.parentRelationType,
              type: 'select',
              options: options(RELATION_TYPES, ar.tree.relationTypes),
              access: { update: formAccess },
              admin: {
                condition: (data) =>
                  data?.kind === 'move' || (data?.kind === 'create' && data?.level !== 'L1'),
              },
            },
          ],
        },
        nodeField('mergeInto', t.fields.mergeInto, when('merge')),
      ],
    },
    {
      name: 'relations',
      label: t.fields.relations,
      labels: { singular: t.fields.relationNode, plural: t.fields.relations },
      type: 'array',
      access: { update: formAccess },
      admin: { condition: when('create', 'link'), description: t.hints.relations },
      fields: [
        {
          type: 'row',
          fields: [
            {
              name: 'node',
              label: t.fields.relationNode,
              type: 'relationship',
              relationTo: 'classification-nodes',
              required: true,
              filterOptions: { status: { not_equals: 'archived' } },
              admin: { allowCreate: false },
            },
            {
              name: 'type',
              label: t.fields.relationType,
              type: 'select',
              required: true,
              options: options(LINK_TYPES, ar.tree.linkTypes),
            },
          ],
        },
        { name: 'note', label: t.fields.relationNote, type: 'text' },
      ],
    },
    {
      name: 'sources',
      label: t.fields.sources,
      labels: { singular: t.fields.citation, plural: t.fields.sources },
      type: 'array',
      access: { update: formAccess },
      fields: [{ name: 'citation', label: t.fields.citation, type: 'textarea', required: true }],
    },
    {
      name: 'justification',
      label: t.fields.justification,
      type: 'textarea',
      access: { update: formAccess },
    },
    {
      name: 'expectedMaterial',
      label: t.fields.expectedMaterial,
      type: 'textarea',
      access: { update: formAccess },
      admin: { condition: when('create') },
    },
    {
      name: 'coi',
      label: t.fields.coi,
      type: 'textarea',
      access: { update: formAccess },
      admin: { description: t.fields.coiHint },
    },

    // The workflow. Status changes, the consultation and the decision come from the panel
    // and are checked in `enforceProposal`; the rest is set by the server.
    {
      name: 'status',
      label: t.status,
      type: 'select',
      required: true,
      defaultValue: 'submitted',
      index: true,
      options: options(PROPOSAL_STATUSES, t.statuses),
      access: { create: never },
      admin: { position: 'sidebar', readOnly: true },
    },
    {
      name: 'category',
      label: t.category,
      type: 'select',
      index: true,
      options: options(CATEGORIES, t.categories),
      access: { create: never, update: never },
      admin: { position: 'sidebar', readOnly: true },
    },
    {
      name: 'escalated',
      label: t.escalated,
      type: 'checkbox',
      defaultValue: false,
      access: { create: never },
      admin: { hidden: true },
    },
    record('submitter', t.submitter, 'users'),
    record('submittedAt', t.submittedAt, 'date'),
    record('screenedBy', t.screenedBy, 'users'),
    record('screenedAt', t.screenedAt, 'date'),
    {
      name: 'consultation',
      label: t.consultation,
      type: 'group',
      access: { create: never },
      admin: { hidden: true },
      fields: [
        { name: 'consultant', label: t.consultant, type: 'text' },
        { name: 'external', label: t.consultantExternal, type: 'checkbox' },
        { name: 'opinion', label: t.consultationOpinion, type: 'textarea' },
        {
          name: 'consultedAt',
          label: t.consultedAt,
          type: 'date',
          access: { create: never, update: never },
        },
      ],
    },
    {
      name: 'rationale',
      label: t.rationale,
      type: 'textarea',
      access: { create: never },
      admin: { hidden: true },
    },
    {
      name: 'deciderCoi',
      label: t.deciderCoi,
      type: 'textarea',
      access: { create: never },
      admin: { hidden: true },
    },
    record('decidedBy', t.decidedBy, 'users'),
    record('decidedAt', t.decidedAt, 'date'),
    record('leadershipNotifiedAt', t.leadershipNotifiedAt, 'date'),
    record('implementedBy', t.implementedBy, 'users'),
    record('implementedAt', t.implementedAt, 'date'),
    record('resultNode', t.resultNode, 'node'),
    {
      name: 'comments',
      label: t.comments,
      labels: { singular: t.comment, plural: t.comments },
      type: 'array',
      admin: { hidden: true },
      fields: [
        { name: 'body', label: t.comment, type: 'textarea', required: true },
        {
          name: 'author',
          label: t.commentAuthor,
          type: 'relationship',
          relationTo: 'users',
          access: { create: never, update: never },
        },
        {
          name: 'at',
          label: t.commentAt,
          type: 'date',
          access: { create: never, update: never },
        },
      ],
    },
    // Title for lists and pickers: the registration number, the kind and the node.
    {
      name: 'title',
      type: 'text',
      access: { create: never, update: never },
      admin: { hidden: true },
    },
  ],
}

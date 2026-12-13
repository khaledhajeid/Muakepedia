import type {
  Access,
  CollectionAfterChangeHook,
  CollectionBeforeChangeHook,
  CollectionConfig,
  PayloadRequest,
} from 'payload'
import { ValidationError } from 'payload'

import { activeUser, hasRole, isSuperAdmin, relationId } from '@/access/roles'
import { ASSESSMENTS_SLUG } from '@/collections/DossierAssessments'
import { DOSSIER_SERVER, DOSSIERS_SLUG } from '@/collections/Dossiers'
import { loadStandards } from '@/editorial/load'
import {
  CRITERIA,
  DECISION_GATES,
  DECISION_OUTCOMES,
  type DecisionGate,
  type DossierStatus,
  GATE_FROM,
  type Scores,
  sectionGaps,
  standingOf,
  statusAfter,
} from '@/dossiers/rules'
import { ar } from '@/i18n/ar'
import type { DossierDecision } from '@/payload-types'

/*
 * The record of leadership decisions on dossiers (P2-27; Doc 1 §6.3, §7.3, Doc 2 §4.3):
 * selection and approval for production, each accepted, rejected or deferred, with the
 * rationale, the alternatives considered and why they were set aside. The Super Admin
 * (scientific leadership) decides; the server stamps who and when, keeps the assessments and
 * their conflict-of-interest declarations as they stood, and moves the dossier through the
 * gate. Append-only: negative decisions are kept too. Editors and the Super Admin read them;
 * the scores and the snapshot are the Super Admin's alone.
 *
 * - Selection is decided on a proposal; approving it needs the selection model met (enough
 *   independent assessments, the threshold, no criterion below the lowest allowed).
 * - Production is decided on a dossier being built; approving it needs its seven sections.
 */

export const DOSSIER_DECISIONS_SLUG = 'dossier-decisions' as const

const t = ar.dossiers
const d = t.decisions
const e = t.errors

const never = () => false
const serverOnly = { create: never, update: never }
/**
 * The scores and the assessments behind a decision: the Super Admin's. After a deferral the
 * proposal is still open to assessment, and assessors must not see each other's scores.
 */
const scoresAccess = {
  ...serverOnly,
  read: ({ req }: { req: PayloadRequest }) => isSuperAdmin(req.user),
}

const fail = (req: PayloadRequest, path: string, message: string): never => {
  throw new ValidationError({
    collection: DOSSIER_DECISIONS_SLUG,
    errors: [{ path, message }],
    req,
  })
}

const trimmed = (value: string | null | undefined) => value?.trim() || null

const checkDecision: CollectionBeforeChangeHook<DossierDecision> = async ({
  data,
  operation,
  req,
}) => {
  if (operation !== 'create') return data
  const out: Partial<DossierDecision> = { ...data }
  const dossierId = relationId(data.dossier ?? null)
  const dossier =
    dossierId != null
      ? await req.payload
          .findByID({
            collection: DOSSIERS_SLUG,
            id: dossierId,
            depth: 0,
            overrideAccess: true,
            req,
          })
          .catch(() => null)
      : null
  if (!dossier) return fail(req, 'dossier', e.notProposed)

  const gate = data.gate as DecisionGate
  const status = dossier.status as DossierStatus
  if (!DECISION_GATES.includes(gate) || GATE_FROM[gate] !== status) {
    return fail(req, 'gate', e.wrongGate(d.gates[gate] ?? String(gate), t.statuses[status]))
  }
  const rationale = trimmed(data.rationale)
  if (!rationale) return fail(req, 'rationale', e.rationale)
  out.rationale = rationale
  out.publicSummary = trimmed(data.publicSummary)
  out.alternatives = (data.alternatives ?? [])
    .map((row) => ({ ...row, topic: trimmed(row.topic) ?? '', reason: trimmed(row.reason) }))
    .filter((row) => row.topic)

  if (gate === 'selection') {
    const [{ docs }, { selection }] = await Promise.all([
      req.payload.find({
        collection: ASSESSMENTS_SLUG,
        where: { dossier: { equals: dossier.id } },
        pagination: false,
        depth: 1,
        overrideAccess: true,
        req,
        select: { criteria: true, coi: true, weighted: true, assessor: true, submittedAt: true },
        populate: { users: { name: true } },
      }),
      loadStandards(req.payload, req),
    ])
    const scores: Scores[] = docs.map((doc) =>
      Object.fromEntries(CRITERIA.map((c) => [c, doc.criteria?.[c]?.score ?? null])),
    )
    const standing = standingOf(scores, selection)
    if (data.outcome === 'approve') {
      if (!standing.meets) {
        fail(
          req,
          'outcome',
          e.standing(
            standing.count,
            selection.minAssessors,
            standing.score == null ? '—' : String(standing.score),
            selection.threshold,
            standing.lowest
              ? `${t.criteria[standing.lowest.criterion]} ${standing.lowest.mean}`
              : '—',
          ),
        )
      }
      if (!out.publicSummary) fail(req, 'publicSummary', e.publicSummary)
    }
    out.score = standing.score
    out.assessorCount = standing.count
    // The assessments and their declarations as they stood when the decision was taken.
    out.snapshot = docs.map((doc) => ({
      assessor:
        doc.assessor && typeof doc.assessor === 'object'
          ? (doc.assessor.name ?? null)
          : (doc.assessor ?? null),
      submittedAt: doc.submittedAt ?? null,
      weighted: doc.weighted ?? null,
      criteria: doc.criteria ?? null,
      coi: doc.coi ?? null,
    }))
  } else {
    out.alternatives = []
    out.score = null
    out.assessorCount = null
    out.snapshot = null
    if (data.outcome === 'approve') {
      const gaps = sectionGaps({
        ...dossier,
        field: relationId(dossier.field ?? null),
      })
      if (gaps.length) fail(req, 'outcome', e.sections(gaps.map((g) => t.sections[g]).join('، ')))
    }
  }

  out.decidedBy = activeUser(req.user)?.id ?? null
  out.decidedAt = new Date().toISOString()
  out.title = d.title(
    dossier.code ?? '',
    d.gates[gate],
    d.outcomes[data.outcome as keyof typeof d.outcomes] ?? '',
  )
  return out
}

/** Moves the dossier through the gate the decision opened or closed. */
const applyDecision: CollectionAfterChangeHook<DossierDecision> = async ({
  doc,
  operation,
  req,
}) => {
  if (operation !== 'create') return doc
  const to = statusAfter(doc.gate as DecisionGate, doc.outcome as never)
  if (!to) return doc
  req.context[DOSSIER_SERVER] = true
  try {
    await req.payload.update({
      collection: DOSSIERS_SLUG,
      id: relationId(doc.dossier)!,
      data: {
        status: to,
        ...(to === 'approvedForSelection'
          ? { selectionSummary: doc.publicSummary ?? null, selectedAt: doc.decidedAt }
          : {}),
        ...(to === 'approvedForProduction' ? { productionApprovedAt: doc.decidedAt } : {}),
      },
      overrideAccess: true,
      req,
    })
  } finally {
    delete req.context[DOSSIER_SERVER]
  }
  return doc
}

/** Editors and the Super Admin: the record names the assessors and their declarations. */
const read: Access = ({ req }) => hasRole(req.user, 'editor', 'superAdmin')

export const DossierDecisions: CollectionConfig = {
  slug: DOSSIER_DECISIONS_SLUG,
  labels: { singular: d.singular, plural: d.plural },
  admin: {
    useAsTitle: 'title',
    defaultColumns: ['title', 'gate', 'outcome', 'decidedAt'],
    description: d.description,
    group: t.group,
  },
  access: { read, create: ({ req }) => isSuperAdmin(req.user), update: never, delete: never },
  hooks: { beforeChange: [checkDecision], afterChange: [applyDecision] },
  fields: [
    { name: 'title', type: 'text', access: serverOnly, admin: { hidden: true } },
    {
      name: 'dossier',
      label: d.dossier,
      type: 'relationship',
      relationTo: DOSSIERS_SLUG,
      required: true,
      index: true,
      filterOptions: { status: { in: ['proposed', 'building'] } },
      admin: { allowCreate: false },
    },
    {
      type: 'row',
      fields: [
        {
          name: 'gate',
          label: d.gate,
          type: 'select',
          required: true,
          options: DECISION_GATES.map((value) => ({ value, label: d.gates[value] })),
        },
        {
          name: 'outcome',
          label: d.outcome,
          type: 'select',
          required: true,
          options: DECISION_OUTCOMES.map((value) => ({ value, label: d.outcomes[value] })),
        },
      ],
    },
    { name: 'rationale', label: d.rationale, type: 'textarea', required: true },
    {
      name: 'alternatives',
      label: d.alternatives,
      labels: { singular: d.alternative, plural: d.alternatives },
      type: 'array',
      admin: { condition: (data) => data?.gate === 'selection' },
      fields: [
        {
          type: 'row',
          fields: [
            { name: 'topic', label: d.alternativeTopic, type: 'text', required: true },
            { name: 'reason', label: d.alternativeReason, type: 'text' },
          ],
        },
      ],
    },
    {
      name: 'publicSummary',
      label: d.publicSummary,
      type: 'textarea',
      admin: {
        description: d.publicSummaryHint,
        condition: (data) => data?.gate === 'selection',
      },
    },
    {
      name: 'score',
      label: d.score,
      type: 'number',
      access: scoresAccess,
      admin: { position: 'sidebar', readOnly: true, condition: (data) => data?.score != null },
    },
    {
      name: 'assessorCount',
      label: d.assessorCount,
      type: 'number',
      access: scoresAccess,
      admin: {
        position: 'sidebar',
        readOnly: true,
        condition: (data) => data?.assessorCount != null,
      },
    },
    {
      name: 'snapshot',
      label: d.snapshot,
      type: 'json',
      access: scoresAccess,
      admin: { readOnly: true, condition: (data) => Array.isArray(data?.snapshot) },
    },
    {
      name: 'decidedBy',
      label: d.decidedBy,
      type: 'relationship',
      relationTo: 'users',
      access: serverOnly,
      admin: { position: 'sidebar', readOnly: true },
    },
    {
      name: 'decidedAt',
      label: d.decidedAt,
      type: 'date',
      access: serverOnly,
      admin: { position: 'sidebar', readOnly: true },
    },
  ],
}

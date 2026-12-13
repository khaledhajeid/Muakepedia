import type {
  Access,
  CollectionAfterChangeHook,
  CollectionBeforeChangeHook,
  CollectionConfig,
  Field,
  PayloadRequest,
  Where,
} from 'payload'
import { ValidationError } from 'payload'

import { activeUser, hasRole, isSuperAdmin, relationId } from '@/access/roles'
import { DOSSIER_SERVER, DOSSIERS_SLUG } from '@/collections/Dossiers'
import { loadStandards } from '@/editorial/load'
import { CRITERIA, isScore, type Scores, standingOf, weightedScore } from '@/dossiers/rules'
import { ar } from '@/i18n/ar'
import type { DossierAssessment } from '@/payload-types'

/*
 * Selection assessments (P2-27; Doc 1 §7.2, Doc 2 §4.2–4.4): each assessor scores a proposed
 * dossier on the six criteria of the selection model, 1 to 5 with a reason for each, after
 * declaring any personal, financial or institutional tie to the topic. A tie that could sway
 * the assessment excludes the assessor. The server records who assessed and when and computes
 * the weighted score, then the proposal's standing on the dossier.
 *
 * Independence: an assessor reads only their own assessment; the Super Admin reads all.
 * One assessment per assessor and dossier, amended by its assessor while the dossier is still
 * a proposal, never deleted (the selection decision rests on them).
 */

export const ASSESSMENTS_SLUG = 'dossier-assessments' as const

const t = ar.dossiers
const e = t.errors
const a = t.assessments

/** Who may assess: the committee is drawn from staff (Doc 2 §3, table of decision rights). */
const assessors = (user: PayloadRequest['user']) =>
  hasRole(user, 'superAdmin', 'editor', 'reviewer')

const read: Access = ({ req }) => {
  if (isSuperAdmin(req.user)) return true
  const user = activeUser(req.user)
  if (!user || !assessors(user)) return false
  return { assessor: { equals: user.id } } satisfies Where
}

const create: Access = ({ req }) => assessors(req.user)
const update: Access = ({ req }) => {
  const user = activeUser(req.user)
  return user && assessors(user) ? { assessor: { equals: user.id } } : false
}

type Problem = { path: string; message: string }

const fail = (req: PayloadRequest, errors: Problem[]): never => {
  throw new ValidationError({ collection: ASSESSMENTS_SLUG, errors, req })
}

const scoresOf = (doc: Partial<DossierAssessment>): Scores =>
  Object.fromEntries(CRITERIA.map((c) => [c, doc.criteria?.[c]?.score ?? null]))

const checkAssessment: CollectionBeforeChangeHook<DossierAssessment> = async ({
  data,
  operation,
  originalDoc,
  req,
}) => {
  const prev = operation === 'update' ? (originalDoc as DossierAssessment | undefined) : undefined
  const cur = { ...prev, ...data } as Partial<DossierAssessment>
  const out: Partial<DossierAssessment> = { ...data }
  const user = activeUser(req.user)

  const dossierId = relationId(cur.dossier ?? null)
  if (prev && relationId(prev.dossier) !== dossierId)
    fail(req, [{ path: 'dossier', message: e.fixed }])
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
  if (!dossier || dossier.status !== 'proposed') {
    fail(req, [{ path: 'dossier', message: prev ? e.closed : e.notProposed }])
  }

  // The assessor is whoever submits, kept as it was on later amendments.
  out.assessor = prev ? relationId(prev.assessor) : (user?.id ?? null)
  if (!prev && out.assessor != null) {
    const { totalDocs } = await req.payload.count({
      collection: ASSESSMENTS_SLUG,
      where: {
        and: [{ dossier: { equals: dossierId } }, { assessor: { equals: out.assessor } }],
      },
      overrideAccess: true,
      req,
    })
    if (totalDocs) fail(req, [{ path: 'dossier', message: e.onceEach }])
  }

  const problems: Problem[] = []
  const coi = cur.coi ?? {}
  if (coi.hasInterest !== 'yes' && coi.hasInterest !== 'no') {
    problems.push({ path: 'coi.hasInterest', message: e.hasInterest })
  }
  if (coi.hasInterest === 'yes' && !coi.details?.trim()) {
    problems.push({ path: 'coi.details', message: e.interestDetails })
  }
  if (coi.hasInterest === 'yes' && coi.material) {
    problems.push({ path: 'coi.material', message: e.recuse })
  }
  for (const c of CRITERIA) {
    const row = cur.criteria?.[c]
    if (!isScore(row?.score)) problems.push({ path: `criteria.${c}.score`, message: e.score })
    if (!row?.reason?.trim()) problems.push({ path: `criteria.${c}.reason`, message: e.reason })
  }
  if (problems.length) fail(req, problems)

  if (coi.hasInterest === 'no') out.coi = { ...coi, details: null, material: false }
  const { selection } = await loadStandards(req.payload, req)
  out.weighted = weightedScore(scoresOf(cur), selection.weights)
  out.submittedAt = prev?.submittedAt ?? new Date().toISOString()
  out.title = a.title(dossier!.code ?? '')
  return out
}

/** Brings the proposal's standing on the dossier up to date. */
export async function refreshStanding(req: PayloadRequest, dossierId: number): Promise<void> {
  const [{ docs }, { selection }] = await Promise.all([
    req.payload.find({
      collection: ASSESSMENTS_SLUG,
      where: { dossier: { equals: dossierId } },
      pagination: false,
      depth: 0,
      overrideAccess: true,
      req,
      select: { criteria: true },
    }),
    loadStandards(req.payload, req),
  ])
  const standing = standingOf(docs.map(scoresOf), selection)
  req.context[DOSSIER_SERVER] = true
  try {
    await req.payload.update({
      collection: DOSSIERS_SLUG,
      id: dossierId,
      data: {
        standing: {
          count: standing.count,
          score: standing.score,
          lowest: standing.lowest?.mean ?? null,
          means: standing.means,
        },
      },
      overrideAccess: true,
      req,
    })
  } finally {
    delete req.context[DOSSIER_SERVER]
  }
}

const updateStanding: CollectionAfterChangeHook<DossierAssessment> = async ({ doc, req }) => {
  const id = relationId(doc.dossier)
  if (id != null) await refreshStanding(req, id)
  return doc
}

const criterionGroup = (c: (typeof CRITERIA)[number]): Field => ({
  name: c,
  label: t.criteria[c],
  type: 'group',
  admin: { description: t.guiding[c] },
  fields: [
    {
      type: 'row',
      fields: [
        {
          name: 'score',
          label: a.score,
          type: 'number',
          min: 1,
          max: 5,
          admin: { width: '20%', step: 1 },
        },
        { name: 'reason', label: a.reason, type: 'textarea', admin: { width: '80%', rows: 2 } },
      ],
    },
  ],
})

const serverOnly = { create: () => false, update: () => false }

export const DossierAssessments: CollectionConfig = {
  slug: ASSESSMENTS_SLUG,
  labels: { singular: a.singular, plural: a.plural },
  admin: {
    useAsTitle: 'title',
    defaultColumns: ['title', 'assessor', 'weighted', 'submittedAt'],
    description: a.description,
    group: t.group,
  },
  access: { read, create, update, delete: () => false },
  // One assessment per assessor and dossier, even under concurrent submissions.
  indexes: [{ fields: ['dossier', 'assessor'], unique: true }],
  hooks: { beforeChange: [checkAssessment], afterChange: [updateStanding] },
  fields: [
    { name: 'title', type: 'text', access: serverOnly, admin: { hidden: true } },
    {
      name: 'dossier',
      label: a.dossier,
      type: 'relationship',
      relationTo: DOSSIERS_SLUG,
      required: true,
      index: true,
      filterOptions: { status: { equals: 'proposed' } },
      admin: { allowCreate: false },
    },
    {
      name: 'coi',
      label: a.coi,
      type: 'group',
      admin: { description: a.coiHint },
      fields: [
        {
          name: 'hasInterest',
          label: a.hasInterest,
          type: 'radio',
          options: [
            { value: 'no', label: a.no },
            { value: 'yes', label: a.yes },
          ],
        },
        {
          name: 'details',
          label: a.interestDetails,
          type: 'textarea',
          admin: { condition: (_, s) => s?.hasInterest === 'yes' },
        },
        {
          name: 'material',
          label: a.material,
          type: 'checkbox',
          admin: { description: a.materialHint, condition: (_, s) => s?.hasInterest === 'yes' },
        },
      ],
    },
    {
      name: 'criteria',
      type: 'group',
      admin: { hideGutter: true },
      fields: CRITERIA.map(criterionGroup),
    },
    {
      name: 'weighted',
      label: a.weighted,
      type: 'number',
      access: serverOnly,
      admin: { position: 'sidebar', readOnly: true },
    },
    {
      name: 'assessor',
      label: a.assessor,
      type: 'relationship',
      relationTo: 'users',
      index: true,
      access: serverOnly,
      admin: { position: 'sidebar', readOnly: true },
    },
    {
      name: 'submittedAt',
      label: a.submittedAt,
      type: 'date',
      access: serverOnly,
      admin: { position: 'sidebar', readOnly: true },
    },
  ],
}

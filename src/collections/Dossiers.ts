import type {
  Access,
  CollectionBeforeChangeHook,
  CollectionBeforeDeleteHook,
  CollectionConfig,
  Field,
  FieldAccess,
  PayloadRequest,
} from 'payload'
import { ValidationError } from 'payload'

import { hasRole, isSuperAdmin, relationId } from '@/access/roles'
import { verifiedStaff } from '@/access/tree'
import {
  canMoveDossier,
  CRITERIA,
  DOSSIER_STATUSES,
  type DossierStatus,
  GATED_STATUSES,
  nextDossierVersion,
  PUBLIC_DOSSIER_STATUSES,
} from '@/dossiers/rules'
import { ar } from '@/i18n/ar'
import { nextCode } from '@/lib/articleCode'
import { newLinksMeet } from '@/lib/newLinks'
import type { Dossier } from '@/payload-types'

/*
 * Research dossiers (P2-27; Doc 1 §6–7, Doc 2 §4): `MAD-…`, the unit of production. Rules in
 * src/dossiers/rules.ts.
 *
 * - Editors and the Super Admin propose and build dossiers; the seven sections are fields.
 * - The status moves forward one step at a time. The two gates (approved for selection,
 *   approved for production) and a rejection are reached only through a leadership decision
 *   (`dossier-decisions`), whose hook sets them with `DOSSIER_SERVER` in the context.
 * - Selection assessments (`dossier-assessments`) keep the proposal's standing up to date;
 *   only the Super Admin sees it, so assessors stay independent.
 * - Readers see dossiers past the production gate: the rationale, the scope and what is
 *   excluded (Doc 2 §4.5), the published summary of the selection decision, its concepts and
 *   articles. The other sections are the team's.
 * - A dossier is never deleted once assessed or decided on.
 */

export const DOSSIERS_SLUG = 'dossiers' as const

/** Set by the decision and assessment hooks, which alone write gated statuses and standing. */
export const DOSSIER_SERVER = 'mk:dossiers:server'

const t = ar.dossiers

export const editsDossiers = (user: PayloadRequest['user']): boolean =>
  hasRole(user, 'editor', 'superAdmin')

const staff: Access = ({ req }) => editsDossiers(req.user)

const read: Access = async (args) =>
  (await verifiedStaff(args)) || { status: { in: [...PUBLIC_DOSSIER_STATUSES] } }

const staffField: FieldAccess = ({ req }) => verifiedStaff({ req } as Parameters<Access>[0])
const superAdminField: FieldAccess = ({ req }) => isSuperAdmin(req.user)
const serverOnly = { create: () => false, update: () => false }

const fail = (req: PayloadRequest, path: string, message: string): never => {
  throw new ValidationError({ collection: DOSSIERS_SLUG, errors: [{ path, message }], req })
}

const trimmed = (value: string | null | undefined) => value?.trim() || null

const TEXTS = [
  'titleAr',
  'titleEn',
  'rationale',
  'scope',
  'exclusions',
  'scientificMap',
  'researchQuestions',
  'terminologyMap',
  'encyclopedicPlan',
  'productionPlan',
] as const

const checkDossier: CollectionBeforeChangeHook<Dossier> = async ({
  data,
  operation,
  originalDoc,
  req,
}) => {
  const out: Partial<Dossier> = { ...data }
  const prev = operation === 'update' ? (originalDoc as Dossier | undefined) : undefined
  const server = req.context[DOSSIER_SERVER] === true

  out.code = prev ? prev.code : await nextCode(req.payload, 'dossier')
  for (const key of TEXTS) if (key in data) out[key] = trimmed(data[key]) as never

  const from: DossierStatus = prev?.status ?? 'proposed'
  const to: DossierStatus = (data.status ?? from) as DossierStatus
  if (!server) {
    if (!canMoveDossier(from, to)) {
      fail(req, 'status', t.errors.transition(t.statuses[from], t.statuses[to]))
    }
    if (to !== from && GATED_STATUSES.includes(to)) {
      fail(req, 'status', t.errors.gated(t.statuses[to]))
    }
    // What the server keeps stays as it was.
    for (const key of [
      'standing',
      'selectionSummary',
      'selectedAt',
      'productionApprovedAt',
      'completedAt',
      'version',
    ] as const) {
      if (prev) out[key] = prev[key] as never
      else delete out[key]
    }
  }
  out.status = to

  if (to === 'complete' && from !== 'complete') {
    out.version = nextDossierVersion(prev?.version)
    out.completedAt = prev?.completedAt ?? new Date().toISOString()
  }
  if ('concepts' in data) {
    out.concepts = [
      ...new Set((data.concepts ?? []).map((c) => relationId(c as never)).filter((c) => c != null)),
    ] as number[]
  }
  return out
}

/** Only a proposal nobody assessed or decided on is deleted (Doc 1 §7.3 keeps the rest). */
const onlyUntouchedProposals: CollectionBeforeDeleteHook = async ({ id, req }) => {
  const dossier = await req.payload.findByID({
    collection: DOSSIERS_SLUG,
    id,
    depth: 0,
    overrideAccess: true,
    req,
  })
  const [assessments, decisions, articles] = await Promise.all(
    (['dossier-assessments', 'dossier-decisions'] as const)
      .map((collection) =>
        req.payload.count({
          collection,
          where: { dossier: { equals: id } },
          overrideAccess: true,
          req,
        }),
      )
      .concat(
        req.payload.count({
          collection: 'articles',
          where: {
            or: [{ primaryDossier: { equals: id } }, { relatedDossiers: { equals: id } }],
          },
          overrideAccess: true,
          req,
        }),
      ),
  )
  if (
    dossier.status !== 'proposed' ||
    assessments.totalDocs + decisions.totalDocs + articles.totalDocs > 0
  ) {
    fail(req, 'status', t.errors.deleteDossier)
  }
}

const text = (
  name: (typeof TEXTS)[number],
  opts: { staffOnly?: boolean; required?: boolean; hint?: string; label?: string } = {},
): Field => ({
  name,
  label: opts.label ?? t.sections[name as keyof typeof t.sections],
  type: 'textarea',
  required: opts.required,
  ...(opts.staffOnly ? { access: { read: staffField } } : {}),
  admin: { description: opts.hint ?? t.hints[name as keyof typeof t.hints], rows: 6 },
})

const saved = (data: Partial<Dossier>) => Boolean(data?.code)

export const Dossiers: CollectionConfig = {
  slug: DOSSIERS_SLUG,
  labels: { singular: t.singular, plural: t.plural },
  admin: {
    useAsTitle: 'titleAr',
    defaultColumns: ['code', 'titleAr', 'field', 'status', 'updatedAt'],
    listSearchableFields: ['code', 'titleAr', 'titleEn'],
    description: t.description,
    group: t.group,
  },
  access: { read, create: staff, update: staff, delete: ({ req }) => isSuperAdmin(req.user) },
  // Readers see dossiers past the production gate without a session; writes keep the 2FA wrapper.
  custom: { totp: { disableAccessWrapper: { read: true } } },
  hooks: { beforeChange: [checkDossier], beforeDelete: [onlyUntouchedProposals] },
  fields: [
    {
      name: 'titleAr',
      label: t.titleAr,
      type: 'text',
      required: true,
      index: true,
      admin: { description: t.titleArHint },
    },
    {
      type: 'tabs',
      tabs: [
        {
          label: t.tabs.scope,
          fields: [
            text('rationale', { required: true }),
            text('scope', { required: true }),
            text('exclusions'),
          ],
        },
        {
          label: t.tabs.map,
          fields: [
            text('scientificMap', { staffOnly: true }),
            text('researchQuestions', { staffOnly: true }),
          ],
        },
        {
          label: t.tabs.terms,
          fields: [
            text('terminologyMap', { staffOnly: true }),
            {
              name: 'concepts',
              label: t.concepts,
              type: 'relationship',
              relationTo: 'concepts',
              hasMany: true,
              admin: { description: t.conceptsHint, allowCreate: false },
            },
          ],
        },
        {
          label: t.tabs.plan,
          fields: [
            text('encyclopedicPlan', { staffOnly: true }),
            {
              name: 'articles',
              label: t.articles,
              type: 'join',
              collection: 'articles',
              on: 'primaryDossier',
              admin: {
                description: t.articlesHint,
                defaultColumns: ['code', 'titleAr', 'level', '_status'],
              },
            },
          ],
        },
        {
          label: t.tabs.production,
          fields: [text('productionPlan', { staffOnly: true })],
        },
        {
          label: t.tabs.selection,
          fields: [
            {
              name: 'standing',
              label: t.standing,
              type: 'group',
              access: { read: superAdminField, ...serverOnly },
              admin: { description: t.standingHint, condition: saved },
              fields: [
                {
                  type: 'row',
                  fields: [
                    {
                      name: 'count',
                      label: t.standingCount,
                      type: 'number',
                      admin: { readOnly: true },
                    },
                    {
                      name: 'score',
                      label: t.standingScore,
                      type: 'number',
                      admin: { readOnly: true },
                    },
                    {
                      name: 'lowest',
                      label: t.standingLowest,
                      type: 'number',
                      admin: { readOnly: true },
                    },
                  ],
                },
                {
                  name: 'means',
                  type: 'group',
                  admin: { hideGutter: true },
                  fields: [
                    {
                      type: 'row',
                      fields: CRITERIA.map((c) => ({
                        name: c,
                        label: t.criteria[c],
                        type: 'number' as const,
                        admin: { readOnly: true },
                      })),
                    },
                  ],
                },
              ],
            },
            {
              name: 'assessments',
              label: t.assessmentsJoin,
              type: 'join',
              collection: 'dossier-assessments',
              on: 'dossier',
              admin: { defaultColumns: ['assessor', 'weighted', 'submittedAt'] },
            },
            {
              name: 'decisions',
              label: t.decisionsJoin,
              type: 'join',
              collection: 'dossier-decisions',
              on: 'dossier',
              admin: { defaultColumns: ['gate', 'outcome', 'decidedAt'] },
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
      access: serverOnly,
      admin: { position: 'sidebar', readOnly: true, description: t.codeHint, condition: saved },
    },
    {
      name: 'status',
      label: t.status,
      type: 'select',
      required: true,
      defaultValue: 'proposed',
      index: true,
      options: DOSSIER_STATUSES.map((value) => ({ value, label: t.statuses[value] })),
      admin: { position: 'sidebar', description: t.statusHint },
    },
    {
      name: 'field',
      label: t.field,
      type: 'relationship',
      relationTo: 'classification-nodes',
      // Needed by the production gate (sectionGaps), not before.
      index: true,
      filterOptions: { status: { equals: 'approved' } },
      validate: newLinksMeet('classification-nodes', { status: { equals: 'approved' } }),
      admin: { position: 'sidebar', description: t.fieldHint, allowCreate: false },
    },
    { name: 'titleEn', label: t.titleEn, type: 'text', admin: { position: 'sidebar' } },
    {
      name: 'lead',
      label: t.lead,
      type: 'relationship',
      relationTo: 'users',
      access: { read: staffField },
      admin: { position: 'sidebar', allowCreate: false },
    },
    {
      name: 'version',
      label: t.version,
      type: 'text',
      access: serverOnly,
      admin: { position: 'sidebar', readOnly: true, description: t.versionHint, condition: saved },
    },
    {
      name: 'selectionSummary',
      label: t.selectionSummary,
      type: 'textarea',
      access: serverOnly,
      admin: {
        position: 'sidebar',
        readOnly: true,
        description: t.selectionSummaryHint,
        condition: saved,
      },
    },
    ...(
      [
        ['selectedAt', t.selectedAt],
        ['productionApprovedAt', t.productionApprovedAt],
        ['completedAt', t.completedAt],
      ] as const
    ).map(([name, label]): Field => ({
      name,
      label,
      type: 'date',
      access: serverOnly,
      admin: { position: 'sidebar', readOnly: true, condition: saved },
    })),
  ],
}

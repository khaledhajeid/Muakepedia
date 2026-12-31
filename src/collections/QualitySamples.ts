import type {
  Access,
  CollectionBeforeChangeHook,
  CollectionConfig,
  Field,
  FieldAccess,
  PayloadRequest,
} from 'payload'
import { ValidationError } from 'payload'

import { activeUser, hasRole, isSuperAdmin, relationId } from '@/access/roles'
import { authoredArticles } from '@/editorial/authorship'
import { drawSample, QUALITY_SAMPLES_SLUG } from '@/editorial/drawSample'
import {
  ARTICLE_FINDINGS,
  SAMPLE_CHECKS,
  SAMPLE_RESULTS,
  TERM_FINDINGS,
  unfinished,
} from '@/editorial/sampleChecks'
import { ARTICLE_LEVELS } from '@/editorial/standards'
import { ar } from '@/i18n/ar'
import type { QualitySample } from '@/payload-types'

/*
 * The quarterly audit of what is already published (P5-07a; Doc 2 §13.2). One report a
 * quarter: the server draws its articles and terms at random (src/editorial/drawSample.ts),
 * on the quarter's first day or when the Super Admin opens it, and nobody picks, swaps or
 * drops one. Editors and the Super Admin record what they found on each; nobody checks an
 * article they are credited on. The Super Admin, as the approving body, closes the report
 * with its conclusion once every item is checked. Closed is final, and none is ever deleted.
 */

const t = ar.qualitySamples

const never = () => false
const neverField: FieldAccess = () => false
const editors: Access = ({ req }) => hasRole(req.user, 'superAdmin', 'editor')
const openOnes: Access = ({ req }) =>
  hasRole(req.user, 'superAdmin', 'editor') && { status: { equals: 'open' } }
const superAdmin: Access = ({ req }) => isSuperAdmin(req.user)
const superAdminField: FieldAccess = ({ req }) => isSuperAdmin(req.user)

const LISTS = ['articles', 'terms'] as const
/** What the person checking fills in; the rest of a row is the server's. */
const ANSWERS = [...SAMPLE_CHECKS, 'note'] as const
type Row = NonNullable<QualitySample['articles']>[number] &
  NonNullable<QualitySample['terms']>[number]

const fail = (req: PayloadRequest, path: string, message: string): never => {
  throw new ValidationError({ collection: QUALITY_SAMPLES_SLUG, errors: [{ path, message }], req })
}

const keepReport: CollectionBeforeChangeHook<QualitySample> = async ({
  data,
  operation,
  originalDoc,
  req,
  context,
}) => {
  if (operation === 'create') {
    const sample =
      (context.sample as Awaited<ReturnType<typeof drawSample>>) ?? (await drawSample(req))
    if (!sample) return fail(req, 'period', t.errors.nothing)
    const { totalDocs } = await req.payload.count({
      collection: QUALITY_SAMPLES_SLUG,
      where: { period: { equals: sample.period } },
      overrideAccess: true,
      req,
    })
    if (totalDocs) fail(req, 'period', t.errors.exists)
    return { ...sample, status: 'open', conclusion: null, closedAt: null, closedBy: null }
  }

  const before = originalDoc as QualitySample
  const user = activeUser(req.user)
  const now = new Date().toISOString()
  const authored = user ? await authoredArticles(req, user.id) : []
  const next: Partial<QualitySample> = {
    status: data.status ?? before.status,
    conclusion: 'conclusion' in data ? data.conclusion : before.conclusion,
    closedAt: before.closedAt,
    closedBy: before.closedBy,
  }
  for (const list of LISTS) {
    const sent = new Map(((data[list] ?? []) as Row[]).map((r) => [r.id, r]))
    const rows = ((before[list] ?? []) as Row[]).map((row, i) => {
      const answers = sent.get(row.id)
      if (!answers || ANSWERS.every((a) => (answers[a] || null) === (row[a] || null))) return row
      if (list === 'articles' && authored.includes(relationId(row.article ?? null) ?? -1)) {
        fail(req, `${list}.${i}.${SAMPLE_CHECKS[0]}`, t.errors.own)
      }
      return {
        ...row,
        ...Object.fromEntries(ANSWERS.map((a) => [a, answers[a] || null])),
        checkedBy: user?.id ?? null,
        checkedAt: now,
      }
    })
    ;(next as Record<string, unknown>)[list] = rows
  }
  if (next.status === 'closed') {
    const left = unfinished([...(next.articles ?? []), ...(next.terms ?? [])])
    if (left) fail(req, 'status', t.errors.unfinished(left))
    if (!next.conclusion?.trim()) fail(req, 'conclusion', t.errors.conclusion)
    next.closedAt = now
    next.closedBy = user?.id ?? null
  }
  return { ...before, ...next }
}

const server = { access: { create: neverField, update: neverField } } as const
const saved = (data: Partial<QualitySample>) => data?.id != null

const rowFields = (subject: Field, findings: readonly (keyof typeof t.findings)[]): Field[] => [
  subject,
  {
    name: 'findings',
    label: t.found,
    type: 'select',
    hasMany: true,
    options: findings.map((value) => ({ value, label: t.findings[value] })),
    ...server,
    admin: {
      readOnly: true,
      description: t.foundHint,
      condition: (_, row) => Boolean(row?.findings?.length),
    },
  },
  {
    type: 'row',
    fields: SAMPLE_CHECKS.map((name) => ({
      name,
      label: t.checks[name],
      type: 'select' as const,
      options: SAMPLE_RESULTS.map((value) => ({ value, label: t.results[value] })),
      admin: { width: '25%' },
    })),
  },
  { name: 'note', label: t.note, type: 'textarea', admin: { description: t.noteHint } },
  {
    type: 'row',
    fields: [
      {
        name: 'checkedBy',
        label: t.checkedBy,
        type: 'relationship',
        relationTo: 'users',
        ...server,
        admin: { readOnly: true, condition: (_, row) => Boolean(row?.checkedBy) },
      },
      {
        name: 'checkedAt',
        label: t.checkedAt,
        type: 'date',
        ...server,
        admin: { readOnly: true, condition: (_, row) => Boolean(row?.checkedAt) },
      },
    ],
  },
]

/** A row's name when folded, as it was on the day of the draw. */
const drawn: Field[] = [
  { name: 'code', type: 'text', ...server, admin: { hidden: true } },
  { name: 'title', type: 'text', ...server, admin: { hidden: true } },
]

const rowLabel = { RowLabel: '/components/admin/quality/SampleRowLabel#SampleRowLabel' }

export const QualitySamples: CollectionConfig = {
  slug: QUALITY_SAMPLES_SLUG,
  labels: { singular: t.singular, plural: t.plural },
  admin: {
    useAsTitle: 'period',
    defaultColumns: ['period', 'status', 'drawnAt', 'closedAt'],
    description: t.description,
    group: ar.standards.group,
    hidden: ({ user }) => !hasRole(user as never, 'superAdmin', 'editor'),
  },
  access: { read: editors, create: superAdmin, update: openOnes, delete: never },
  defaultSort: '-period',
  disableDuplicate: true,
  hooks: { beforeChange: [keepReport] },
  fields: [
    {
      name: 'period',
      label: t.period,
      type: 'text',
      unique: true,
      index: true,
      ...server,
      admin: { readOnly: true, description: t.periodHint },
    },
    {
      name: 'articles',
      label: t.articles,
      labels: { singular: t.article, plural: t.articles },
      type: 'array',
      admin: {
        className: 'mk-drawn',
        isSortable: false,
        initCollapsed: true,
        components: rowLabel,
        condition: (data) => Boolean(data?.articles?.length),
      },
      fields: [
        ...drawn,
        ...rowFields(
          {
            type: 'row',
            fields: [
              {
                name: 'article',
                label: t.article,
                type: 'relationship',
                relationTo: 'articles',
                ...server,
                admin: { readOnly: true, width: '50%' },
              },
              {
                name: 'level',
                label: t.level,
                type: 'select',
                options: ARTICLE_LEVELS.map((value) => ({
                  value,
                  label: ar.articleLevels[value],
                })),
                ...server,
                admin: { readOnly: true, width: '25%' },
              },
              {
                name: 'version',
                label: t.version,
                type: 'text',
                ...server,
                admin: { readOnly: true, width: '25%' },
              },
            ],
          },
          ARTICLE_FINDINGS,
        ),
      ],
    },
    {
      name: 'terms',
      label: t.terms,
      labels: { singular: t.term, plural: t.terms },
      type: 'array',
      admin: {
        className: 'mk-drawn',
        isSortable: false,
        initCollapsed: true,
        components: rowLabel,
        condition: (data) => Boolean(data?.terms?.length),
      },
      fields: [
        ...drawn,
        ...rowFields(
          {
            name: 'term',
            label: t.term,
            type: 'relationship',
            relationTo: 'terms',
            ...server,
            admin: { readOnly: true },
          },
          TERM_FINDINGS,
        ),
      ],
    },
    {
      name: 'conclusion',
      label: t.conclusion,
      type: 'textarea',
      access: { create: neverField, update: superAdminField },
      admin: { description: t.conclusionHint, condition: saved },
    },
    {
      name: 'status',
      label: t.status,
      type: 'select',
      required: true,
      defaultValue: 'open',
      index: true,
      options: (['open', 'closed'] as const).map((value) => ({ value, label: t.statuses[value] })),
      access: { create: neverField, update: superAdminField },
      admin: { position: 'sidebar', description: t.statusHint, condition: saved },
    },
    {
      name: 'drawnAt',
      label: t.drawnAt,
      type: 'date',
      ...server,
      admin: { readOnly: true, position: 'sidebar', condition: saved },
    },
    {
      name: 'articlesTotal',
      label: t.articlesTotal,
      type: 'number',
      ...server,
      admin: { readOnly: true, position: 'sidebar', condition: saved },
    },
    {
      name: 'termsTotal',
      label: t.termsTotal,
      type: 'number',
      ...server,
      admin: { readOnly: true, position: 'sidebar', condition: saved },
    },
    {
      name: 'closedAt',
      label: t.closedAt,
      type: 'date',
      ...server,
      admin: {
        readOnly: true,
        position: 'sidebar',
        condition: (data) => Boolean(data?.closedAt),
      },
    },
    {
      name: 'closedBy',
      label: t.closedBy,
      type: 'relationship',
      relationTo: 'users',
      ...server,
      admin: {
        readOnly: true,
        position: 'sidebar',
        condition: (data) => Boolean(data?.closedBy),
      },
    },
  ],
}

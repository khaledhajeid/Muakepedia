import type {
  Access,
  CollectionBeforeChangeHook,
  CollectionConfig,
  Field,
  FieldAccess,
  PayloadRequest,
  Where,
} from 'payload'
import { ValidationError } from 'payload'

import { activeUser, hasRole, isSuperAdmin, relationId } from '@/access/roles'
import { inScope, scopeForRequest, scopeWhere } from '@/access/scope'
import { authoredArticles, authorUsers } from '@/editorial/authorship'
import {
  coiGaps,
  COI_QUESTIONS,
  CRITERIA,
  declaresConflict,
  RATINGS,
  RECOMMENDATIONS,
  REPORT_SOURCES,
  YES_NO,
} from '@/editorial/reports'
import { ar } from '@/i18n/ar'
import { uploadNameMatches } from '@/lib/clientUploadGuard'
import type { ReviewReport } from '@/payload-types'

/*
 * Confidential review reports (P2-23; Doc 2 §6.3, Appendices B–C).
 *
 * - A reviewer submits their own report on an article in their scope; an editor or the
 *   Super Admin may also enter one for an external reviewer, from a name. The server records
 *   who submitted it, when, and the article's published version at the time.
 * - The report: four ratings with reasons, detailed notes or a file (PDF or Word), the
 *   recommendation with its reasons, and the reviewer's conflict-of-interest declaration
 *   (Appendix C), attested.
 * - Read by the editors in scope and the Super Admin, past 2FA, and by whoever submitted it;
 *   never by the article's authors, whatever their role (§6.3.2). The file goes through
 *   Payload's file route, which checks the same access, to a short-lived signed link.
 * - Only the submitter amends a report (an updated declaration, a correction). The Super
 *   Admin may delete one entered by mistake; past the retention period set in the editorial
 *   standards a nightly job deletes them (`src/editorial/purgeReports.ts`). Audited like
 *   every collection (src/audit); the title names the article, never the reviewer.
 */

export const REPORTS_SLUG = 'review-reports' as const

export const REPORT_MIME_TYPES = [
  'application/pdf',
  'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
]

const t = ar.reviewReports
const never: FieldAccess = () => false

const fail = (req: PayloadRequest, path: string, message: string): never => {
  throw new ValidationError({ collection: REPORTS_SLUG, errors: [{ path, message }], req })
}

/** Reports on articles in the caller's scope, as `article.<node>.path` filters. */
const inScopeWhere = (roots: number[]): Where | false => {
  const live = scopeWhere(roots, 'article.primaryNode.path')
  const latest = scopeWhere(roots, 'article.latestNode.path')
  return live && latest ? { or: [live, latest] } : false
}

/**
 * Super Admin: every report. Editors: reports on articles in their scope. Everyone: the
 * reports they submitted. Never a report on an article the caller wrote. payload-totp's
 * wrapper adds the 2FA check.
 */
const read: Access = async ({ req }) => {
  const user = activeUser(req.user)
  if (!user) return false
  const authored = await authoredArticles(req, user.id)
  const notAuthored: Where | null = authored.length ? { article: { not_in: authored } } : null
  const own: Where = { submittedBy: { equals: user.id } }
  let visible: Where | true = own
  if (user.role === 'superAdmin') visible = true
  else if (user.role === 'editor') {
    const scope = await scopeForRequest(req)
    const scoped = scope.all ? true : inScopeWhere(scope.roots)
    visible = scoped === true ? true : scoped ? { or: [scoped, own] } : own
  }
  if (visible === true) return notAuthored ?? true
  return notAuthored ? { and: [visible, notAuthored] } : visible
}

const create: Access = ({ req }) => Boolean(activeUser(req.user))

/** Only the submitter amends a report, and never once it's on an article they now author. */
const update: Access = async ({ req }) => {
  const user = activeUser(req.user)
  if (!user) return false
  const authored = await authoredArticles(req, user.id)
  const own: Where = { submittedBy: { equals: user.id } }
  return authored.length ? { and: [own, { article: { not_in: authored } }] } : own
}

/** The Super Admin, for a report entered by mistake; never on an article they wrote. */
const remove: Access = async ({ req }) => {
  const user = activeUser(req.user)
  if (!user || !isSuperAdmin(user)) return false
  const authored = await authoredArticles(req, user.id)
  return authored.length ? { article: { not_in: authored } } : true
}

/** Whether the article is in the caller's scope (as its editor or reviewer would see it). */
async function articleInScope(req: PayloadRequest, articleId: number): Promise<boolean> {
  const scope = await scopeForRequest(req)
  if (scope.all) return true
  const article = await req.payload
    .findByID({
      collection: 'articles',
      id: articleId,
      depth: 1,
      draft: false,
      overrideAccess: true,
      req,
      select: { primaryNode: true, latestNode: true },
      populate: { 'classification-nodes': { path: true } },
    })
    .catch(() => null)
  if (!article) return false
  const pathOf = (n: unknown) =>
    n && typeof n === 'object' ? (n as { path?: string | null }).path : null
  return (
    inScope(pathOf(article.primaryNode), scope.roots) ||
    inScope(pathOf(article.latestNode), scope.roots)
  )
}

const checkReport: CollectionBeforeChangeHook<ReviewReport> = async ({
  data,
  operation,
  originalDoc,
  req,
}) => {
  const user = activeUser(req.user)
  const prev = operation === 'update' ? originalDoc : undefined
  const out = { ...data }

  // The article and who it's from are fixed once submitted.
  if (prev) {
    out.article = relationId(prev.article)!
    out.source = prev.source
    out.reviewer = relationId(prev.reviewer ?? null)
    out.reviewerName = prev.reviewerName
    out.version = prev.version
    out.submittedBy = relationId(prev.submittedBy ?? null)
    out.submittedAt = prev.submittedAt
  } else {
    const articleId = relationId(data.article ?? null)
    if (articleId == null || !user || !(await articleInScope(req, articleId))) {
      fail(req, 'article', t.errors.outOfScope)
    }
    const source = data.source ?? 'self'
    if (source === 'external') {
      if (!hasRole(user, 'superAdmin', 'editor')) fail(req, 'source', t.errors.externalByEditor)
      if (!data.reviewerName?.trim()) fail(req, 'reviewerName', t.errors.nameRequired)
    }
    // A reviewer is independent of the author (§6.3.1): nobody reviews their own article.
    const live = await req.payload
      .findByID({
        collection: 'articles',
        id: articleId!,
        depth: 0,
        draft: true,
        overrideAccess: true,
        req,
        select: { authors: true, versionNumber: true },
      })
      .catch(() => null)
    if (source === 'self' && (await authorUsers(req, live?.authors)).has(user!.id)) {
      fail(req, 'article', t.errors.ownArticle)
    }
    out.article = articleId!
    out.source = source
    out.reviewer = source === 'self' ? user!.id : null
    out.reviewerName = source === 'external' ? data.reviewerName!.trim() : null
    out.version = live?.versionNumber ?? null
    out.submittedBy = user!.id
    out.submittedAt = new Date().toISOString()
  }

  const coi = data.coi ?? prev?.coi
  for (const q of coiGaps(coi)) fail(req, `coi.${q}Details`, t.errors.coiDetails)
  if (coi?.attested !== true) fail(req, 'coi.attested', t.errors.attest)
  out.conflict = declaresConflict(coi)

  const notes = ('notes' in data ? data.notes : prev?.notes)?.trim() || null
  out.notes = notes
  if (!notes && !(data.filename ?? prev?.filename)) fail(req, 'notes', t.errors.notesOrFile)

  return out
}

/** A rating with its reasons (Appendix B: «مع التعليل»). */
const criterionFields = (criterion: (typeof CRITERIA)[number]): Field => ({
  name: criterion,
  label: t.criteria[criterion],
  type: 'group',
  fields: [
    {
      type: 'row',
      fields: [
        {
          name: 'rating',
          label: t.rating,
          type: 'select',
          required: true,
          options: RATINGS.map((value) => ({ value, label: t.ratings[value] })),
          admin: { width: '30%' },
        },
        {
          name: 'reason',
          label: t.reason,
          type: 'textarea',
          required: true,
          admin: { width: '70%' },
        },
      ],
    },
  ],
})

const coiFields: Field[] = COI_QUESTIONS.flatMap((q): Field[] => [
  {
    name: q,
    label: t.coiQuestions[q],
    type: 'radio',
    required: true,
    options: YES_NO.map((value) => ({ value, label: t.yesNo[value] })),
    admin: { layout: 'horizontal' },
  },
  {
    name: `${q}Details`,
    label: t.coiDetails,
    type: 'textarea',
    admin: { condition: (_, sibling) => sibling?.[q] === 'yes' },
  },
])

export const ReviewReports: CollectionConfig = {
  slug: REPORTS_SLUG,
  labels: { singular: t.singular, plural: t.plural },
  admin: {
    useAsTitle: 'title',
    defaultColumns: ['title', 'recommendation', 'conflict', 'submittedAt'],
    description: t.description,
    group: ar.standards.group,
  },
  access: { read, create, update, delete: remove },
  defaultSort: '-submittedAt',
  hooks: {
    beforeOperation: [uploadNameMatches(REPORT_MIME_TYPES)],
    beforeChange: [
      checkReport,
      async ({ data, req }) => {
        // A neutral title for lists and the audit log: the article, never the reviewer.
        const id = relationId(data.article ?? null)
        const article =
          id == null
            ? null
            : await req.payload
                .findByID({
                  collection: 'articles',
                  id,
                  depth: 0,
                  draft: true,
                  overrideAccess: true,
                  req,
                  select: { titleAr: true, code: true },
                })
                .catch(() => null)
        return { ...data, title: t.title(article?.code ?? article?.titleAr ?? String(id)) }
      },
    ],
  },
  upload: { mimeTypes: REPORT_MIME_TYPES, pasteURL: false, filesRequiredOnCreate: false },
  fields: [
    {
      name: 'title',
      type: 'text',
      access: { create: never, update: never },
      admin: { hidden: true },
    },
    {
      name: 'article',
      label: t.article,
      type: 'relationship',
      relationTo: 'articles',
      required: true,
      index: true,
      admin: { allowCreate: false, description: t.articleHint },
    },
    {
      type: 'row',
      fields: [
        {
          name: 'source',
          label: t.source,
          type: 'radio',
          required: true,
          defaultValue: 'self',
          options: REPORT_SOURCES.map((value) => ({ value, label: t.sources[value] })),
          admin: { description: t.sourceHint },
        },
        {
          name: 'reviewerName',
          label: t.reviewerName,
          type: 'text',
          admin: { condition: (data) => data?.source === 'external' },
        },
        {
          name: 'capacity',
          label: t.capacity,
          type: 'text',
          admin: { description: t.capacityHint },
        },
      ],
    },
    {
      name: 'coi',
      label: t.coi,
      type: 'group',
      admin: { description: t.coiHint },
      fields: [
        ...coiFields,
        {
          name: 'attested',
          label: t.attested,
          type: 'checkbox',
          defaultValue: false,
        },
      ],
    },
    {
      name: 'ratings',
      label: t.ratingsLabel,
      type: 'group',
      fields: CRITERIA.map(criterionFields),
    },
    {
      name: 'notes',
      label: t.notes,
      type: 'textarea',
      admin: { description: t.notesHint },
    },
    {
      type: 'row',
      fields: [
        {
          name: 'recommendation',
          label: t.recommendation,
          type: 'select',
          required: true,
          options: RECOMMENDATIONS.map((value) => ({ value, label: t.recommendations[value] })),
          admin: { width: '30%' },
        },
        {
          name: 'recommendationReason',
          label: t.recommendationReason,
          type: 'textarea',
          required: true,
          admin: { width: '70%' },
        },
      ],
    },
    // Set by the server (checkReport).
    {
      name: 'reviewer',
      label: t.reviewer,
      type: 'relationship',
      relationTo: 'users',
      access: { create: never, update: never },
      admin: {
        position: 'sidebar',
        readOnly: true,
        condition: (data) => data?.source !== 'external',
      },
    },
    {
      name: 'version',
      label: t.version,
      type: 'text',
      access: { create: never, update: never },
      admin: { position: 'sidebar', readOnly: true, description: t.versionHint },
    },
    {
      name: 'conflict',
      label: t.conflict,
      type: 'checkbox',
      access: { create: never, update: never },
      admin: { position: 'sidebar', readOnly: true },
    },
    {
      name: 'submittedBy',
      label: t.submittedBy,
      type: 'relationship',
      relationTo: 'users',
      access: { create: never, update: never },
      admin: { position: 'sidebar', readOnly: true },
    },
    {
      name: 'submittedAt',
      label: t.submittedAt,
      type: 'date',
      index: true,
      access: { create: never, update: never },
      admin: { position: 'sidebar', readOnly: true },
    },
  ],
}

import type {
  Access,
  CollectionAfterChangeHook,
  CollectionBeforeChangeHook,
  CollectionConfig,
  FieldAccess,
  PayloadRequest,
  Where,
} from 'payload'
import { ValidationError } from 'payload'

import { activeUser, hasRole, relationId } from '@/access/roles'
import {
  inScope,
  resolveScope,
  scopeAccessResult,
  scopeForRequest,
  type ScopedUser,
} from '@/access/scope'
import { authoredArticles } from '@/editorial/authorship'
import { mailer, trySend } from '@/email/send'
import { COMPLAINANTS, decidedInPast } from '@/editorial/decisions'
import {
  appendNotes,
  COMPLAINT_OUTCOME,
  FEEDBACK_OUTCOMES,
  type FeedbackOutcome,
  FEEDBACK_STATUSES,
  missingToClose,
  SETTLING_FIELDS,
  SUBMITTED_FIELDS,
} from '@/feedback/inbox'
import { outcomeNotice } from '@/feedback/notify'
import { ar } from '@/i18n/ar'
import { FEEDBACK_KINDS, SUGGESTION_LIMITS } from '@/lib/feedback'
import type { Feedback as FeedbackDoc } from '@/payload-types'

import { logDecision } from './EditorialDecisions'

/*
 * Readers' feedback on articles (P4-01, P4-02; Doc 2 §9.1, §14.2; docs/PLAN.md §6 item 5, §8):
 * suggested edits, error reports and complaints, as the endpoint (src/feedback) received them,
 * and the inbox staff work them in. Rules in src/feedback/inbox.ts.
 *
 * - Written only by the endpoint, through the server (`overrideAccess`); nobody creates one
 *   through the API or the admin, or changes what the sender sent. Every message is dated by
 *   the server (§9.1.1). Never deleted.
 * - Read and worked past 2FA (payload-totp) by the Super Admin, all of it, and by editors: the
 *   suggestions and error reports on articles in their scope (`feedback.read`,
 *   src/access/matrix.ts; the scope is the article's current place), and whatever is assigned
 *   to them. Complaints are the Super Admin's, who may hand one to an editor who is not an
 *   author of the article (§14.2.2, §14.2.4). Reviewers and readers see nothing.
 * - Work: a status, who has it, internal notes (append-only, signed and dated by the server),
 *   then closing with an outcome and the reply the sender is told, and the date they were told.
 *   Closing emails the sender the outcome and the reply and dates it (P4-04), unless staff
 *   recorded telling them already; a failed email is logged and the date left for staff. The
 *   email goes only once the close is written (`settle`), never for a close that is refused.
 *   Closing a complaint records its outcome in the decision log (P2-25).
 * - `ipKey` is the keyed hash the rate limit counts (src/feedback/rateLimit.ts); nobody reads it
 *   through the API.
 */

export const FEEDBACK_SLUG = 'feedback' as const

const t = ar.feedback

/** Set while the server records, after a close, when the sender was told and the decision. */
const SETTLED = 'mk:feedback:settled'

const never = () => false
const neverField: FieldAccess = () => false

const fail = (req: PayloadRequest, path: string, message: string): never => {
  throw new ValidationError({ collection: FEEDBACK_SLUG, errors: [{ path, message }], req })
}

/** Read and work: the Super Admin all; an editor their scope's (complaints aside) and their own. */
const mine: Access = async ({ req }) => {
  const user = activeUser(req.user)
  if (!user) return false
  if (user.role === 'superAdmin') return true
  if (user.role !== 'editor') return false
  const assigned: Where = { assignee: { equals: user.id } }
  const inScopeWhere = scopeAccessResult(await scopeForRequest(req), 'article.primaryNode.path')
  if (inScopeWhere === false) return assigned
  const notComplaint: Where = { kind: { not_equals: 'complaint' } }
  const scoped: Where = inScopeWhere === true ? notComplaint : { and: [notComplaint, inScopeWhere] }
  return { or: [scoped, assigned] }
}

const isComplaint = (data: Partial<FeedbackDoc> | undefined) => data?.kind === 'complaint'

/** The article's primary node path, read past access. */
async function articlePath(req: PayloadRequest, articleId: number | null): Promise<string | null> {
  if (articleId == null) return null
  const article = await req.payload
    .findByID({
      collection: 'articles',
      id: articleId,
      depth: 1,
      select: { primaryNode: true },
      populate: { 'classification-nodes': { path: true } },
      overrideAccess: true,
      req,
    })
    .catch(() => null)
  const node = article?.primaryNode
  return node && typeof node === 'object' ? (node.path ?? null) : null
}

/**
 * Who may have the message: an active editor or the Super Admin. A complaint is handed out by
 * the Super Admin only, never to an author of the article; anything else to an editor whose
 * scope holds the article.
 */
async function checkAssignee(
  req: PayloadRequest,
  doc: Partial<FeedbackDoc>,
  assigneeId: number,
): Promise<void> {
  const user = activeUser(req.user)
  const complaint = isComplaint(doc)
  if (complaint && user && user.role !== 'superAdmin') fail(req, 'assignee', t.errors.assignRole)
  const assignee = await req.payload
    .findByID({ collection: 'users', id: assigneeId, depth: 0, overrideAccess: true, req })
    .catch(() => null)
  if (!assignee || assignee.active === false || !['editor', 'superAdmin'].includes(assignee.role)) {
    return fail(req, 'assignee', t.errors.assignee)
  }
  const articleId = relationId(doc.article ?? null)
  if (complaint) {
    if (articleId != null && (await authoredArticles(req, assignee.id)).includes(articleId)) {
      fail(req, 'assignee', t.errors.assigneeAuthor)
    }
    return
  }
  if (assignee.role === 'superAdmin') return
  const scope = await resolveScope(assignee as unknown as ScopedUser, async (id) =>
    req.payload
      .findByID({ collection: 'users', id, depth: 0, overrideAccess: true, req })
      .then((u) => u as unknown as ScopedUser)
      .catch(() => null),
  )
  if (!scope.all && !inScope(await articlePath(req, articleId), scope.roots)) {
    fail(req, 'assignee', t.errors.assigneeScope)
  }
}

const trimmed = (value: string | null | undefined) => value?.trim() || null

/** Emails the sender the outcome and the reply (src/feedback/notify.ts); true when it went. */
async function tellSender(
  req: PayloadRequest,
  before: FeedbackDoc,
  settling: { outcome?: string | null; reply?: string | null },
): Promise<boolean> {
  const send = mailer(req.payload)
  if (!send || !before.email || !settling.outcome || !settling.reply) return false
  const articleId = relationId(before.article ?? null)
  const article =
    articleId == null
      ? null
      : await req.payload
          .findByID({
            collection: 'articles',
            id: articleId,
            depth: 0,
            overrideAccess: true,
            req,
            select: { titleAr: true },
          })
          .catch(() => null)
  const mail = outcomeNotice(
    before.email,
    {
      id: before.id,
      kind: before.kind,
      outcome: settling.outcome as FeedbackOutcome,
      reply: settling.reply,
    },
    { code: before.articleCode, title: article?.titleAr },
  )
  return trySend(req.payload, send, mail, `feedback ${before.id}: outcome`)
}

/** The inbox's rules on every staff save (src/feedback/inbox.ts). */
const work: CollectionBeforeChangeHook<FeedbackDoc> = async ({
  data,
  originalDoc,
  operation,
  req,
}) => {
  if (operation === 'create') {
    return {
      ...data,
      receivedAt: data.receivedAt ?? new Date().toISOString(),
      status: 'new',
      notes: [],
    }
  }
  const before = originalDoc as FeedbackDoc
  const user = activeUser(req.user)
  const now = new Date()
  const settled = req.context[SETTLED] === true
  const next: Partial<FeedbackDoc> = { ...data }

  // What the sender sent stays as it was.
  for (const field of SUBMITTED_FIELDS) (next as Record<string, unknown>)[field] = before[field]
  next.notes = appendNotes(before.notes, data.notes, user?.id ?? null, now) as FeedbackDoc['notes']
  // Only the server records who closed it and the decision entry.
  next.closedAt = before.closedAt
  next.closedBy = before.closedBy
  next.decision = settled ? (data.decision ?? null) : before.decision

  if (before.status === 'closed') {
    next.status = 'closed'
    for (const field of SETTLING_FIELDS) (next as Record<string, unknown>)[field] = before[field]
    next.assignee = before.assignee
  }

  const assigneeId = relationId(next.assignee ?? null)
  if (assigneeId != null && assigneeId !== relationId(before.assignee ?? null)) {
    await checkAssignee(req, before, assigneeId)
  }
  // Taken up: a new message someone has, or has written on, is in progress.
  if (
    next.status === 'new' &&
    (assigneeId != null || (next.notes?.length ?? 0) > (before.notes ?? []).length)
  ) {
    next.status = 'inProgress'
  }

  if (next.toldAt && next.toldAt !== before.toldAt) {
    if (
      !decidedInPast(next.toldAt, now) ||
      Date.parse(next.toldAt) < Date.parse(before.receivedAt)
    ) {
      fail(req, 'toldAt', t.errors.toldAt)
    }
  }

  const complaint = isComplaint(before)
  const settling = {
    kind: before.kind,
    outcome: next.outcome ?? null,
    reply: trimmed(next.reply),
    rationale: complaint ? trimmed(next.rationale) : null,
    complainant: complaint ? (next.complainant ?? null) : null,
    independent: complaint ? next.independent !== false : true,
    independenceNote:
      complaint && next.independent === false ? trimmed(next.independenceNote) : null,
  }
  if (before.status !== 'closed') Object.assign(next, settling)

  if (next.status === 'closed' && before.status !== 'closed') {
    const [missing] = missingToClose(settling)
    if (missing) fail(req, missing, t.errors[missing])
    const articleId = relationId(before.article ?? null)
    if (complaint && user && articleId != null) {
      if ((await authoredArticles(req, user.id)).includes(articleId)) {
        fail(req, 'status', t.errors.closerAuthor)
      }
    }
    next.closedAt = now.toISOString()
    next.closedBy = user?.id ?? null
  }
  return next
}

/**
 * After a close is written: the sender is told by email, unless staff recorded telling them,
 * and a complaint's outcome goes in the decision log with when they were told. It runs once
 * the close itself is written, every rule checked (the entry's rules too, in `work`), so a
 * close refused for any reason is never announced; only the writes recording it come after.
 */
const settle: CollectionAfterChangeHook<FeedbackDoc> = async ({
  doc,
  previousDoc,
  operation,
  req,
}) => {
  if (operation !== 'update' || doc.status !== 'closed' || previousDoc?.status === 'closed') {
    return doc
  }
  const toldAt = doc.toldAt ?? ((await tellSender(req, doc, doc)) ? new Date().toISOString() : null)
  let decision: number | null = null
  if (isComplaint(doc)) {
    const entry = await logDecision(req, {
      kind: 'complaint',
      summary: t.decisionSummary(doc.articleCode),
      article: relationId(doc.article ?? null),
      decision: doc.reply!,
      rationale: doc.rationale!,
      decidedBy: relationId(doc.closedBy ?? null),
      decidedAt: doc.closedAt ?? new Date().toISOString(),
      complaint: {
        complainant: doc.complainant as (typeof COMPLAINANTS)[number],
        receivedAt: doc.receivedAt,
        outcome: COMPLAINT_OUTCOME[doc.outcome as keyof typeof COMPLAINT_OUTCOME],
        independent: doc.independent !== false,
        independenceNote: doc.independenceNote ?? null,
        notifiedAt: toldAt,
      },
    })
    decision = entry.id
  }
  if (toldAt === (doc.toldAt ?? null) && decision === null) return doc
  req.context[SETTLED] = true
  try {
    return (await req.payload.update({
      collection: FEEDBACK_SLUG,
      id: doc.id,
      data: { toldAt, decision },
      depth: 0,
      overrideAccess: true,
      req,
    })) as FeedbackDoc
  } finally {
    delete req.context[SETTLED]
  }
}

const readOnly = { readOnly: true } as const
const submitted = { update: neverField } as const
const serverOnly = { create: neverField, update: neverField } as const
const whenComplaint = (data: Partial<FeedbackDoc>) => isComplaint(data)
/** Shown read-only once the message is closed; the hook keeps them as they were anyway. */
const untilClosed = { update: (({ doc }) => doc?.status !== 'closed') as FieldAccess }

export const Feedback: CollectionConfig = {
  slug: FEEDBACK_SLUG,
  labels: { singular: t.singular, plural: t.plural },
  admin: {
    useAsTitle: 'articleCode',
    defaultColumns: ['kind', 'articleCode', 'status', 'assignee', 'receivedAt'],
    listSearchableFields: ['articleCode', 'message', 'name'],
    description: t.description,
    group: ar.standards.group,
    hidden: ({ user }) => !hasRole(user as never, 'editor', 'superAdmin'),
  },
  access: { read: mine, update: mine, create: never, delete: never },
  defaultSort: 'receivedAt',
  hooks: { beforeChange: [work], afterChange: [settle] },
  fields: [
    {
      name: 'kind',
      label: t.kind,
      type: 'select',
      required: true,
      index: true,
      options: FEEDBACK_KINDS.map((value) => ({ value, label: t.kinds[value] })),
      access: submitted,
      admin: readOnly,
    },
    {
      name: 'article',
      label: t.article,
      type: 'relationship',
      relationTo: 'articles',
      // Always set by the endpoint; left empty only if the article is ever hard-deleted, when
      // the code below still names it.
      index: true,
      access: submitted,
      admin: readOnly,
    },
    {
      name: 'articleCode',
      label: t.articleCode,
      type: 'text',
      required: true,
      access: submitted,
      admin: readOnly,
    },
    { name: 'version', label: t.version, type: 'text', access: submitted, admin: readOnly },
    {
      name: 'quote',
      label: t.quote,
      type: 'textarea',
      maxLength: SUGGESTION_LIMITS.quote,
      access: submitted,
      admin: readOnly,
    },
    {
      name: 'message',
      label: t.message,
      type: 'textarea',
      required: true,
      maxLength: SUGGESTION_LIMITS.suggestion,
      access: submitted,
      admin: readOnly,
    },
    {
      type: 'row',
      fields: [
        {
          name: 'name',
          label: t.name,
          type: 'text',
          required: true,
          access: submitted,
          admin: readOnly,
        },
        {
          name: 'email',
          label: t.email,
          type: 'email',
          required: true,
          access: submitted,
          admin: readOnly,
        },
      ],
    },
    {
      name: 'notes',
      label: t.notes,
      labels: { singular: t.note, plural: t.notes },
      type: 'array',
      admin: { description: t.notesHint },
      fields: [
        { name: 'text', label: t.note, type: 'textarea', required: true },
        {
          type: 'row',
          fields: [
            {
              name: 'by',
              label: t.noteBy,
              type: 'relationship',
              relationTo: 'users',
              access: serverOnly,
              admin: readOnly,
            },
            {
              name: 'at',
              label: t.noteAt,
              type: 'date',
              access: serverOnly,
              admin: { ...readOnly, date: { pickerAppearance: 'dayAndTime' } },
            },
          ],
        },
      ],
    },
    {
      type: 'collapsible',
      label: t.settle,
      admin: { description: t.settleHint },
      fields: [
        {
          name: 'outcome',
          access: untilClosed,
          label: t.outcome,
          type: 'select',
          options: FEEDBACK_OUTCOMES.map((value) => ({ value, label: t.outcomes[value] })),
        },
        {
          name: 'reply',
          access: untilClosed,
          label: t.reply,
          type: 'textarea',
          admin: { description: t.replyHint },
        },
        {
          name: 'complainant',
          access: untilClosed,
          label: t.complainant,
          type: 'select',
          options: COMPLAINANTS.map((value) => ({
            value,
            label: ar.decisions.complainants[value],
          })),
          admin: { condition: whenComplaint },
        },
        {
          name: 'rationale',
          access: untilClosed,
          label: t.rationale,
          type: 'textarea',
          admin: { condition: whenComplaint, description: t.rationaleHint },
        },
        {
          name: 'independent',
          access: untilClosed,
          label: t.independent,
          type: 'checkbox',
          defaultValue: true,
          admin: { condition: whenComplaint, description: t.independentHint },
        },
        {
          name: 'independenceNote',
          access: untilClosed,
          label: t.independenceNote,
          type: 'textarea',
          admin: { condition: (data) => isComplaint(data) && data?.independent === false },
        },
      ],
    },
    {
      name: 'status',
      access: untilClosed,
      label: t.status,
      type: 'select',
      required: true,
      defaultValue: 'new',
      index: true,
      options: FEEDBACK_STATUSES.map((value) => ({ value, label: t.statuses[value] })),
      admin: { position: 'sidebar', description: t.statusHint },
    },
    {
      name: 'assignee',
      access: untilClosed,
      label: t.assignee,
      type: 'relationship',
      relationTo: 'users',
      index: true,
      // Who may have it is checked by the hook; the list offers the accounts the viewer can see
      // (an editor themselves, the Super Admin everyone).
      admin: { position: 'sidebar', description: t.assigneeHint },
    },
    {
      name: 'receivedAt',
      label: t.receivedAt,
      type: 'date',
      required: true,
      index: true,
      access: submitted,
      admin: { ...readOnly, position: 'sidebar', date: { pickerAppearance: 'dayAndTime' } },
    },
    {
      name: 'toldAt',
      label: t.toldAt,
      type: 'date',
      admin: { position: 'sidebar', description: t.toldAtHint },
    },
    {
      name: 'closedAt',
      label: t.closedAt,
      type: 'date',
      access: serverOnly,
      admin: { ...readOnly, position: 'sidebar', date: { pickerAppearance: 'dayAndTime' } },
    },
    {
      name: 'closedBy',
      label: t.closedBy,
      type: 'relationship',
      relationTo: 'users',
      access: serverOnly,
      admin: { ...readOnly, position: 'sidebar' },
    },
    {
      name: 'decision',
      label: t.decision,
      type: 'relationship',
      relationTo: 'editorial-decisions',
      access: serverOnly,
      admin: { ...readOnly, position: 'sidebar', condition: whenComplaint },
    },
    {
      name: 'routedEditors',
      label: t.routedEditors,
      type: 'relationship',
      relationTo: 'users',
      hasMany: true,
      access: submitted,
      admin: { ...readOnly, position: 'sidebar', description: t.routedEditorsHint },
    },
    {
      name: 'ipKey',
      type: 'text',
      index: true,
      access: { read: neverField, create: neverField, update: neverField },
      admin: { hidden: true },
    },
  ],
}

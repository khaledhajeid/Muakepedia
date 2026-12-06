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

import { activeUser, isSuperAdmin, relationId } from '@/access/roles'
import { ar } from '@/i18n/ar'
import type { Article, RevisionRequest, User } from '@/payload-types'
import { approveEndpoint } from '@/revisions/approve'
import { discardDraft } from '@/revisions/discard'
import { notify } from '@/revisions/notify'
import { REASSIGNING, versionsOf } from '@/revisions/shared'

/*
 * Revision requests (docs/PLAN.md §3.2, §8): a reviewer's draft over an article goes to the
 * editor who supervises them for approval. The reviewer submits their latest draft; it lands
 * in that editor's queue (this collection's list, which shows each editor only what is
 * assigned to them). The editor approves by publishing the article (only the reviewer's own
 * supervisor or a Super Admin may publish a draft holding a reviewer's unpublished changes,
 * enforced in Articles), asks for changes, or rejects. Readers never see any of it.
 *
 * - The request records the draft version submitted and the version that was live then; the
 *   review panel (RevisionReview) opens Payload's side-by-side comparison of the two and
 *   approves through `/api/revision-requests/:id/approve` (src/revisions/approve.ts).
 * - Rejecting puts the live version back as the article's draft when the draft holds only
 *   the reviewer's work (src/revisions/discard.ts).
 * - Each side is emailed when the request needs them (src/revisions/notify.ts); open
 *   requests follow the reviewer to a new supervising editor (Users' `reassignRequests`).
 * - Who submitted, who is assigned and which versions are compared are set by the server.
 * - Comments are append-only: nobody edits or removes what someone else wrote.
 * - Closed requests (approved, rejected, withdrawn) are kept as the record and never change.
 */

const slug = 'revision-requests' as const
const t = ar.revisions

export const REVISION_STATUSES = [
  'pending',
  'changesRequested',
  'approved',
  'rejected',
  'withdrawn',
] as const
export type RevisionStatus = (typeof REVISION_STATUSES)[number]

/** Statuses of a request still waiting on someone. */
export const OPEN_STATUSES: RevisionStatus[] = ['pending', 'changesRequested']

/** Set by the article hook while it closes requests on publish: the only way to approve. */
export const APPROVING = 'mk:revisions:approving'

const fail = (req: PayloadRequest, path: string, message: string): never => {
  throw new ValidationError({ collection: slug, errors: [{ path, message }], req })
}

/** Super Admin: all requests. Editors: those assigned to them. Reviewers: their own. */
const read: Access = ({ req }) => {
  const user = activeUser(req.user)
  if (!user) return false
  if (user.role === 'superAdmin') return true
  const field = user.role === 'editor' ? 'assignedEditor' : 'submitter'
  return { [field]: { equals: user.id } } as Where
}

const create: Access = ({ req }) => activeUser(req.user)?.role === 'reviewer'

const never: FieldAccess = () => false

const loadDraft = async (req: PayloadRequest, id: number): Promise<Article | null> => {
  try {
    return (await req.payload.findByID({
      collection: 'articles',
      id,
      draft: true,
      depth: 0,
      overrideAccess: true,
      req,
      select: { pendingReviewers: true },
    })) as Article
  } catch {
    return null
  }
}

const loadUser = async (req: PayloadRequest, id: number): Promise<User | null> => {
  try {
    return await req.payload.findByID({
      collection: 'users',
      id,
      depth: 0,
      overrideAccess: true,
      req,
    })
  } catch {
    return null
  }
}

type Comment = NonNullable<RevisionRequest['comments']>[number]

/** Earlier comments as they were, then the new ones signed by the caller. */
function appendOnly(
  incoming: RevisionRequest['comments'] | undefined,
  before: RevisionRequest['comments'] | undefined,
  author: number | null,
): Comment[] {
  const kept = before ?? []
  if (!Array.isArray(incoming)) return kept
  const known = new Set(kept.map((c) => c.id).filter(Boolean))
  const added = incoming
    .filter((c) => !c.id || !known.has(c.id))
    .filter((c) => typeof c.body === 'string' && c.body.trim() !== '')
    .map((c) => ({ body: c.body.trim(), author, at: new Date().toISOString() }))
  return [...kept, ...added]
}

/** Status changes each party may make. Approval only comes from publishing the article. */
const TRANSITIONS: Record<
  'submitter' | 'editor',
  Partial<Record<RevisionStatus, RevisionStatus[]>>
> = {
  submitter: { pending: ['withdrawn'], changesRequested: ['pending', 'withdrawn'] },
  editor: { pending: ['changesRequested', 'rejected'], changesRequested: ['rejected'] },
}

const enforceRequest: CollectionBeforeChangeHook<RevisionRequest> = async ({
  data,
  operation,
  originalDoc,
  req,
}) => {
  const user = activeUser(req.user)
  const now = new Date().toISOString()

  if (operation === 'create') {
    const articleId = relationId(data.article ?? null)
    if (!user || articleId == null) return fail(req, 'article', t.errors.noDraft)
    const draft = await loadDraft(req, articleId)
    const pending = (draft?.pendingReviewers ?? []).map((r) => relationId(r))
    if (!draft || !pending.includes(user.id)) fail(req, 'article', t.errors.noDraft)

    const supervisorId = relationId(user.supervisor ?? null)
    const supervisor = supervisorId == null ? null : await loadUser(req, supervisorId)
    if (!supervisor || supervisor.role !== 'editor' || supervisor.active === false) {
      fail(req, 'article', t.errors.noSupervisor)
    }

    const open = await req.payload.count({
      collection: slug,
      where: {
        and: [
          { article: { equals: articleId } },
          { submitter: { equals: user.id } },
          { status: { in: OPEN_STATUSES } },
        ],
      },
      overrideAccess: true,
      req,
    })
    if (open.totalDocs > 0) fail(req, 'article', t.errors.alreadyOpen)

    return {
      article: articleId,
      note: typeof data.note === 'string' ? data.note.trim() || null : null,
      submitter: user.id,
      assignedEditor: supervisor!.id,
      status: 'pending',
      ...(await versionsOf(req, articleId)),
      submittedAt: now,
      comments: appendOnly(data.comments, [], user.id),
    }
  }

  const prev = originalDoc as RevisionRequest
  // Everything but the status, the comments and the submitter's note is fixed; the
  // assigned editor changes only when the reviewer's supervisor does.
  const reassigned = req.context[REASSIGNING] ? relationId(data.assignedEditor ?? null) : null
  const out: Partial<RevisionRequest> = {
    ...data,
    article: relationId(prev.article)!,
    submitter: relationId(prev.submitter ?? null),
    assignedEditor: reassigned ?? relationId(prev.assignedEditor ?? null),
    decidedBy: relationId(prev.decidedBy ?? null),
    decidedAt: prev.decidedAt ?? null,
    submittedAt: prev.submittedAt,
    version: prev.version,
    baseVersion: prev.baseVersion,
    note: prev.note ?? null,
    status: prev.status,
    comments: appendOnly(data.comments, prev.comments, user?.id ?? null),
  }

  const from = prev.status as RevisionStatus
  const to = (data.status ?? from) as RevisionStatus
  if (to === from) {
    // Nothing but comments (and the submitter's note while the request is open) changes.
    if (!OPEN_STATUSES.includes(from)) return fail(req, 'status', t.errors.closed)
    if (user && user.id === relationId(prev.submitter) && data.note !== undefined) {
      out.note = typeof data.note === 'string' ? data.note.trim() || null : null
    }
    return out
  }

  if (to === 'approved') {
    if (!req.context[APPROVING]) fail(req, 'status', t.errors.approveByPublishing)
  } else {
    const role =
      user && user.id === relationId(prev.submitter)
        ? 'submitter'
        : user && (isSuperAdmin(user) || user.id === relationId(prev.assignedEditor))
          ? 'editor'
          : null
    if (!role || !TRANSITIONS[role][from]?.includes(to)) fail(req, 'status', t.errors.transition)
    // Asking for changes says which: it comes with a new comment.
    if (to === 'changesRequested' && out.comments!.length <= (prev.comments ?? []).length) {
      fail(req, 'comments', t.errors.commentRequired)
    }
  }

  out.status = to
  if (to === 'pending') {
    // Resubmitted after changes were asked for: the reviewer's draft as it is now.
    Object.assign(out, await versionsOf(req, relationId(prev.article)!), { submittedAt: now })
    out.decidedBy = null
    out.decidedAt = null
  } else {
    out.decidedBy = user?.id ?? null
    out.decidedAt = now
  }
  return out
}

/** What a status change sets off: the rejected draft discarded, and the other side told. */
const followUp: CollectionAfterChangeHook<RevisionRequest> = async ({
  doc,
  operation,
  previousDoc,
  req,
}) => {
  const from = operation === 'create' ? null : (previousDoc?.status ?? null)
  if (doc.status === from) {
    const moved =
      req.context[REASSIGNING] &&
      relationId(doc.assignedEditor ?? null) !== relationId(previousDoc?.assignedEditor ?? null)
    if (moved && doc.status === 'pending') await notify(req, doc, 'submitted')
    return doc
  }
  if (doc.status === 'rejected') await discardDraft(req, doc)
  if (doc.status === 'pending') await notify(req, doc, 'submitted')
  else if (doc.status !== 'withdrawn') await notify(req, doc, doc.status)
  return doc
}

export const RevisionRequests: CollectionConfig = {
  slug,
  labels: { singular: t.singular, plural: t.plural },
  admin: {
    useAsTitle: 'id',
    defaultColumns: ['article', 'submitter', 'assignedEditor', 'status', 'submittedAt'],
    description: t.description,
  },
  defaultSort: '-submittedAt',
  access: {
    read,
    create,
    update: read,
    delete: ({ req }) => isSuperAdmin(req.user),
  },
  hooks: { beforeChange: [enforceRequest], afterChange: [followUp] },
  endpoints: [approveEndpoint],
  fields: [
    // The review: comparison, decision buttons and the comment thread.
    {
      name: 'review',
      type: 'ui',
      admin: {
        components: { Field: '/components/admin/revisions/RevisionReview#RevisionReview' },
      },
    },
    {
      name: 'article',
      label: t.article,
      type: 'relationship',
      relationTo: 'articles',
      required: true,
      index: true,
      access: { update: never },
      admin: { allowCreate: false, readOnly: true },
    },
    {
      name: 'status',
      label: t.status,
      type: 'select',
      required: true,
      defaultValue: 'pending',
      index: true,
      options: REVISION_STATUSES.map((value) => ({ value, label: t.statuses[value] })),
      access: { create: never },
      // Changed through the review panel's buttons (and still checked here on the server).
      admin: { position: 'sidebar', readOnly: true },
    },
    {
      name: 'note',
      label: t.note,
      type: 'textarea',
      // Shown in the review panel; kept as a field for the API and the list.
      admin: { description: t.noteHint, readOnly: true, condition: () => false },
    },
    {
      name: 'comments',
      label: t.comments,
      labels: { singular: t.comment, plural: t.comments },
      type: 'array',
      // Shown and added to as a thread in the review panel.
      admin: { hidden: true },
      fields: [
        { name: 'body', label: t.commentBody, type: 'textarea', required: true },
        {
          name: 'author',
          label: t.commentAuthor,
          type: 'relationship',
          relationTo: 'users',
          access: { create: never, update: never },
          admin: { readOnly: true },
        },
        {
          name: 'at',
          label: t.commentAt,
          type: 'date',
          access: { create: never, update: never },
          admin: { readOnly: true, date: { pickerAppearance: 'dayAndTime' } },
        },
      ],
    },
    // Set by the server.
    ...(
      [
        ['submitter', t.submitter],
        ['assignedEditor', t.assignedEditor],
        ['decidedBy', t.decidedBy],
      ] as const
    ).map(([name, label]) => ({
      name,
      label,
      type: 'relationship' as const,
      relationTo: 'users' as const,
      index: name !== 'decidedBy',
      access: { create: never, update: never },
      admin: { position: 'sidebar' as const, readOnly: true },
    })),
    ...(
      [
        ['submittedAt', t.submittedAt],
        ['decidedAt', t.decidedAt],
      ] as const
    ).map(([name, label]) => ({
      name,
      label,
      type: 'date' as const,
      index: name === 'submittedAt',
      access: { create: never, update: never },
      admin: {
        position: 'sidebar' as const,
        readOnly: true,
        date: { pickerAppearance: 'dayAndTime' as const },
      },
    })),
    ...(['version', 'baseVersion'] as const).map((name) => ({
      name,
      type: 'number' as const,
      access: { create: never, update: never },
      admin: { hidden: true },
    })),
  ],
}

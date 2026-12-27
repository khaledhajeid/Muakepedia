import type {
  Access,
  CollectionBeforeChangeHook,
  CollectionConfig,
  FieldAccess,
  PayloadRequest,
  RequiredDataFromCollectionSlug,
} from 'payload'
import { ValidationError } from 'payload'

import { activeUser, hasRole, relationId } from '@/access/roles'
import { authoredArticles } from '@/editorial/authorship'
import {
  COMPLAINANTS,
  DECISION_KINDS,
  decidedInPast,
  isDecisionKind,
  mayRecord,
  OUTCOMES,
  SERVER_KINDS,
} from '@/editorial/decisions'
import { ar } from '@/i18n/ar'
import type { EditorialDecision } from '@/payload-types'

/*
 * The editorial decision log (P2-25; Doc 2 §15.5, §14.2, §6.3.6). Rules in
 * src/editorial/decisions.ts.
 *
 * - Append-only: nobody changes or removes an entry, the Super Admin included; a correction
 *   or a later step (the complainant told, an escalation) is a follow-up entry naming it.
 * - Staff record policy exceptions (the Super Admin, with the accrediting body's approval),
 *   complaint outcomes and follow-ups; the server records review exceptions and withdrawals
 *   as they are decided (`logDecision`). The server sets who recorded an entry and when.
 * - A complaint is judged by someone uninvolved where possible, and never by an author of
 *   the article it concerns.
 * - Read by editors and the Super Admin past 2FA; never by reviewers or readers (complaints
 *   are kept confidential, §14.2.4). Audited like every collection (src/audit).
 */

export const DECISIONS_SLUG = 'editorial-decisions' as const

/** Set while the server records an entry of a kind staff can't record by hand. */
const SERVER_DECISION = 'mk:decisions:server'

const t = ar.decisions
const never = () => false
const neverField: FieldAccess = () => false

const staff: Access = ({ req }) => hasRole(req.user, 'editor', 'superAdmin')

const fail = (req: PayloadRequest, path: string, message: string): never => {
  throw new ValidationError({ collection: DECISIONS_SLUG, errors: [{ path, message }], req })
}

const trimmed = (value: string | null | undefined) => value?.trim() || null

/** Records an entry on the server's authority, inside the caller's transaction. */
export async function logDecision(
  req: PayloadRequest,
  data: RequiredDataFromCollectionSlug<typeof DECISIONS_SLUG>,
): Promise<EditorialDecision> {
  req.context[SERVER_DECISION] = true
  try {
    return await req.payload.create({ collection: DECISIONS_SLUG, data, overrideAccess: true, req })
  } finally {
    delete req.context[SERVER_DECISION]
  }
}

const checkDecision: CollectionBeforeChangeHook<EditorialDecision> = async ({
  data,
  operation,
  req,
}) => {
  if (operation !== 'create') return data
  const server = req.context[SERVER_DECISION] === true
  const user = activeUser(req.user)
  const kind = data.kind
  if (!isDecisionKind(kind)) return fail(req, 'kind', t.errors.kind)
  if (!server) {
    if (SERVER_KINDS.includes(kind)) fail(req, 'kind', t.errors.kind)
    if (!mayRecord(user?.role, kind)) fail(req, 'kind', t.errors.kindRole)
  }

  const deciderId = relationId(data.decidedBy ?? null)
  const decider =
    deciderId == null
      ? null
      : await req.payload
          .findByID({ collection: 'users', id: deciderId, depth: 0, overrideAccess: true, req })
          .catch(() => null)
  // The server enters decisions as taken, even one made without a signed-in account.
  if (
    !server &&
    (!decider || decider.active === false || !['editor', 'superAdmin'].includes(decider.role))
  ) {
    fail(req, 'decidedBy', t.errors.decider)
  }
  const decidedAt = data.decidedAt ?? new Date().toISOString()
  if (!decidedInPast(decidedAt)) fail(req, 'decidedAt', t.errors.future)

  const articleId = relationId(data.article ?? null)
  let policy: EditorialDecision['policy'] = { clause: null, approval: null }
  let complaint: EditorialDecision['complaint'] = {
    complainant: null,
    receivedAt: null,
    outcome: null,
    independent: true,
    independenceNote: null,
    notifiedAt: null,
  }

  if (kind === 'policyException') {
    policy = { clause: trimmed(data.policy?.clause), approval: trimmed(data.policy?.approval) }
    if (!policy.clause) fail(req, 'policy.clause', t.errors.clause)
    if (!policy.approval) fail(req, 'policy.approval', t.errors.approval)
  }

  if (kind === 'complaint') {
    const c = data.complaint ?? {}
    const independent = c.independent !== false
    complaint = {
      complainant: c.complainant ?? null,
      receivedAt: c.receivedAt ?? null,
      outcome: c.outcome ?? null,
      independent,
      independenceNote: independent ? null : trimmed(c.independenceNote),
      notifiedAt: c.notifiedAt ?? null,
    }
    if (!complaint.complainant) fail(req, 'complaint.complainant', t.errors.complainant)
    if (!complaint.outcome) fail(req, 'complaint.outcome', t.errors.outcome)
    if (!independent && !complaint.independenceNote) {
      fail(req, 'complaint.independenceNote', t.errors.independence)
    }
    for (const [path, at] of [
      ['complaint.receivedAt', complaint.receivedAt],
      ['complaint.notifiedAt', complaint.notifiedAt],
    ] as const) {
      if (at && !decidedInPast(at)) fail(req, path, t.errors.future)
    }
    // An author never judges a complaint on their own article (Doc 2 §3.1, §14.2.2).
    if (articleId != null && deciderId != null) {
      if ((await authoredArticles(req, deciderId)).includes(articleId)) {
        fail(req, 'decidedBy', t.errors.authorDecider)
      }
    }
  }

  if (kind === 'followUp' && relationId(data.follows ?? null) == null) {
    fail(req, 'follows', t.errors.follows)
  }

  return {
    ...data,
    summary: data.summary?.trim(),
    decision: data.decision?.trim(),
    rationale: data.rationale?.trim(),
    note: trimmed(data.note),
    decidedAt,
    // Kept with the entry should the account later be deleted.
    decidedByName: decider ? decider.name?.trim() || decider.email : null,
    policy,
    complaint,
    // Only the server links a withdrawal record.
    withdrawal: server ? relationId(data.withdrawal ?? null) : null,
    recordedBy: user?.id ?? null,
    recordedAt: new Date().toISOString(),
  }
}

const isKind =
  (...kinds: string[]) =>
  (data: Partial<EditorialDecision>) =>
    kinds.includes(data?.kind ?? '')

export const EditorialDecisions: CollectionConfig = {
  slug: DECISIONS_SLUG,
  labels: { singular: t.singular, plural: t.plural },
  admin: {
    useAsTitle: 'summary',
    defaultColumns: ['summary', 'kind', 'decidedBy', 'decidedAt'],
    description: t.description,
    group: ar.standards.group,
    hidden: ({ user }) => !hasRole(user as never, 'editor', 'superAdmin'),
  },
  // Append-only: written once, never changed or removed.
  access: { read: staff, create: staff, update: never, delete: never },
  defaultSort: '-recordedAt',
  hooks: { beforeChange: [checkDecision] },
  fields: [
    {
      name: 'kind',
      label: t.kind,
      type: 'select',
      required: true,
      index: true,
      options: DECISION_KINDS.map((value) => ({ value, label: t.kinds[value] })),
      admin: { description: t.kindHint },
    },
    {
      name: 'summary',
      label: t.summary,
      type: 'text',
      required: true,
      admin: { description: t.summaryHint },
    },
    {
      name: 'article',
      label: t.article,
      type: 'relationship',
      relationTo: 'articles',
      index: true,
      admin: { description: t.articleHint, allowCreate: false },
    },
    {
      name: 'decision',
      label: t.decision,
      type: 'textarea',
      required: true,
      admin: { description: t.decisionHint },
    },
    {
      name: 'rationale',
      label: t.rationale,
      type: 'textarea',
      required: true,
      admin: { description: t.rationaleHint },
    },
    {
      name: 'policy',
      label: t.policy,
      type: 'group',
      admin: { condition: isKind('policyException') },
      fields: [
        { name: 'clause', label: t.clause, type: 'text', admin: { description: t.clauseHint } },
        {
          name: 'approval',
          label: t.approval,
          type: 'textarea',
          admin: { description: t.approvalHint },
        },
      ],
    },
    {
      name: 'complaint',
      label: t.complaint,
      type: 'group',
      admin: { condition: isKind('complaint') },
      fields: [
        {
          type: 'row',
          fields: [
            {
              name: 'complainant',
              label: t.complainant,
              type: 'select',
              options: COMPLAINANTS.map((value) => ({ value, label: t.complainants[value] })),
              admin: { width: '33%' },
            },
            { name: 'receivedAt', label: t.receivedAt, type: 'date', admin: { width: '33%' } },
            {
              name: 'outcome',
              label: t.outcome,
              type: 'select',
              options: OUTCOMES.map((value) => ({ value, label: t.outcomes[value] })),
              admin: { width: '33%' },
            },
          ],
        },
        {
          name: 'independent',
          label: t.independent,
          type: 'checkbox',
          defaultValue: true,
          admin: { description: t.independentHint },
        },
        {
          name: 'independenceNote',
          label: t.independenceNote,
          type: 'textarea',
          admin: { condition: (_, sibling) => sibling?.independent === false },
        },
        {
          name: 'notifiedAt',
          label: t.notifiedAt,
          type: 'date',
          admin: { description: t.notifiedAtHint },
        },
      ],
    },
    {
      name: 'follows',
      label: t.follows,
      type: 'relationship',
      relationTo: DECISIONS_SLUG,
      index: true,
      admin: { description: t.followsHint, allowCreate: false },
    },
    { name: 'note', label: t.note, type: 'textarea' },
    {
      name: 'decidedBy',
      label: t.decidedBy,
      type: 'relationship',
      relationTo: 'users',
      // Required on entry (checked by the hook); left empty only if the account is deleted.
      filterOptions: {
        and: [{ role: { in: ['editor', 'superAdmin'] } }, { active: { not_equals: false } }],
      },
      admin: { position: 'sidebar', description: t.decidedByHint, allowCreate: false },
    },
    {
      name: 'decidedByName',
      label: t.decidedByName,
      type: 'text',
      access: { create: neverField, update: neverField },
      admin: {
        position: 'sidebar',
        readOnly: true,
        condition: (data) => Boolean(data?.recordedAt),
      },
    },
    {
      name: 'decidedAt',
      label: t.decidedAt,
      type: 'date',
      index: true,
      admin: { position: 'sidebar' },
    },
    {
      name: 'withdrawal',
      label: t.withdrawal,
      type: 'relationship',
      relationTo: 'article-withdrawals',
      access: { create: neverField, update: neverField },
      admin: {
        position: 'sidebar',
        readOnly: true,
        condition: (data) => Boolean(data?.withdrawal),
      },
    },
    {
      name: 'recordedBy',
      label: t.recordedBy,
      type: 'relationship',
      relationTo: 'users',
      access: { create: neverField, update: neverField },
      admin: {
        position: 'sidebar',
        readOnly: true,
        condition: (data) => Boolean(data?.recordedAt),
      },
    },
    {
      name: 'recordedAt',
      label: t.recordedAt,
      type: 'date',
      index: true,
      access: { create: neverField, update: neverField },
      admin: {
        position: 'sidebar',
        readOnly: true,
        condition: (data) => Boolean(data?.recordedAt),
      },
    },
  ],
}

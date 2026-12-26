import type { Access, CollectionBeforeChangeHook, CollectionConfig, FieldAccess } from 'payload'

import { activeUser, hasRole } from '@/access/roles'
import { scopeAccessResult, scopeForRequest } from '@/access/scope'
import { ar } from '@/i18n/ar'
import { FEEDBACK_KINDS, SUGGESTION_LIMITS } from '@/lib/feedback'

/*
 * Readers' feedback on articles (P4-01; Doc 2 §9.1, §14.2; docs/PLAN.md §6 item 5, §8): suggested
 * edits, error reports and complaints, as the endpoint (src/feedback) received them.
 *
 * - Written only by the endpoint, through the server (`overrideAccess`); nobody creates one
 *   through the API or the admin. Every message is dated by the server (§9.1.1).
 * - Never deleted. The inbox (P4-02) adds statuses, assignment, notes and the outcome.
 * - Read past 2FA (payload-totp) by the Super Admin, all of it, and by editors, the suggestions
 *   and error reports on articles in their scope (`feedback.read`, src/access/matrix.ts). The
 *   scope is the article's current place, so a moved article's messages follow it. Complaints
 *   are the Super Admin's alone (§14.2.2, §14.2.4). Reviewers and readers see nothing.
 * - `ipKey` is the keyed hash the rate limit counts (src/feedback/rateLimit.ts); nobody reads it
 *   through the API.
 */

export const FEEDBACK_SLUG = 'feedback' as const

const t = ar.feedback

const never = () => false
const neverField: FieldAccess = () => false

const read: Access = async ({ req }) => {
  const user = activeUser(req.user)
  if (!user) return false
  if (user.role === 'superAdmin') return true
  if (user.role !== 'editor') return false
  const inScope = scopeAccessResult(await scopeForRequest(req), 'article.primaryNode.path')
  if (inScope === false) return false
  const notComplaint = { kind: { not_equals: 'complaint' } }
  return inScope === true ? notComplaint : { and: [notComplaint, inScope] }
}

/** The server's date on every message, whatever the caller sent. */
const dated: CollectionBeforeChangeHook = ({ data, operation }) =>
  operation === 'create'
    ? { ...data, receivedAt: data.receivedAt ?? new Date().toISOString() }
    : data

const readOnly = { readOnly: true } as const

export const Feedback: CollectionConfig = {
  slug: FEEDBACK_SLUG,
  labels: { singular: t.singular, plural: t.plural },
  admin: {
    useAsTitle: 'articleCode',
    defaultColumns: ['kind', 'articleCode', 'name', 'receivedAt'],
    description: t.description,
    group: ar.standards.group,
    hidden: ({ user }) => !hasRole(user as never, 'editor', 'superAdmin'),
  },
  access: { read, create: never, update: never, delete: never },
  defaultSort: '-receivedAt',
  hooks: { beforeChange: [dated] },
  fields: [
    {
      name: 'kind',
      label: t.kind,
      type: 'select',
      required: true,
      index: true,
      options: FEEDBACK_KINDS.map((value) => ({ value, label: t.kinds[value] })),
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
      admin: readOnly,
    },
    { name: 'articleCode', label: t.articleCode, type: 'text', required: true, admin: readOnly },
    { name: 'version', label: t.version, type: 'text', admin: readOnly },
    {
      name: 'quote',
      label: t.quote,
      type: 'textarea',
      maxLength: SUGGESTION_LIMITS.quote,
      admin: readOnly,
    },
    {
      name: 'message',
      label: t.message,
      type: 'textarea',
      required: true,
      maxLength: SUGGESTION_LIMITS.suggestion,
      admin: readOnly,
    },
    {
      type: 'row',
      fields: [
        { name: 'name', label: t.name, type: 'text', required: true, admin: readOnly },
        { name: 'email', label: t.email, type: 'email', required: true, admin: readOnly },
      ],
    },
    {
      name: 'receivedAt',
      label: t.receivedAt,
      type: 'date',
      required: true,
      index: true,
      admin: { ...readOnly, date: { pickerAppearance: 'dayAndTime' } },
    },
    {
      name: 'routedEditors',
      label: t.routedEditors,
      type: 'relationship',
      relationTo: 'users',
      hasMany: true,
      admin: { ...readOnly, description: t.routedEditorsHint },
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

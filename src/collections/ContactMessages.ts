import type { CollectionBeforeChangeHook, CollectionConfig, FieldAccess } from 'payload'

import { activeUser } from '@/access/roles'
import { appendNotes } from '@/feedback/inbox'
import { GROUP, notSuperAdmin, superAdminOnly } from '@/globals/shared'
import { ar } from '@/i18n/ar'
import { CONTACT_LIMITS } from '@/lib/contact'
import type { ContactMessage } from '@/payload-types'

/*
 * Messages from the contact page (P4-03; docs/PLAN.md §3.6, §6 item 6), as the endpoint
 * (src/contact) received them, and the inbox the Super Admin works them in.
 *
 * - Written only by the endpoint, through the server (`overrideAccess`); nobody creates one
 *   through the API or the admin, or changes what the sender sent. Dated by the server.
 *   Never deleted.
 * - Read and worked past 2FA (payload-totp) by the Super Admin only: the office's mail, and a
 *   copy of what was sent to a member, so a member's mail is never lost and abuse can be seen.
 * - Work: a status (new, in progress on a first note, closed; closed is final) and internal
 *   notes, append-only, signed and dated by the server (as the feedback inbox, P4-02).
 * - `deliveredAt` and `repliedAt` say when the endpoint sent the message on to the member and
 *   the auto-reply to the sender; only the endpoint writes them.
 * - `ipKey` is the keyed hash the rate limit counts (src/feedback/rateLimit.ts); nobody reads it
 *   through the API.
 */

export const CONTACT_MESSAGES_SLUG = 'contact-messages' as const
export const CONTACT_STATUSES = ['new', 'inProgress', 'closed'] as const

const t = ar.contactMessages

const never = () => false
const neverField: FieldAccess = () => false

/** What the sender sent and what the endpoint recorded with it; never changed by a save. */
const SUBMITTED = [
  'recipient',
  'member',
  'memberName',
  'name',
  'email',
  'subject',
  'message',
  'receivedAt',
] as const
/** Written by the server only. */
const SERVER = ['deliveredAt', 'repliedAt', 'closedAt', 'closedBy'] as const

const work: CollectionBeforeChangeHook<ContactMessage> = ({
  data,
  originalDoc,
  operation,
  req,
  context,
}) => {
  if (operation === 'create') {
    return {
      ...data,
      receivedAt: data.receivedAt ?? new Date().toISOString(),
      status: 'new',
      notes: [],
      deliveredAt: null,
      repliedAt: null,
      closedAt: null,
      closedBy: null,
    }
  }
  const before = originalDoc as ContactMessage
  const now = new Date()
  const user = activeUser(req.user)
  const next: Partial<ContactMessage> = { ...data }
  for (const field of SUBMITTED) (next as Record<string, unknown>)[field] = before[field]
  for (const field of SERVER) (next as Record<string, unknown>)[field] = before[field]
  next.notes = appendNotes(
    before.notes,
    data.notes,
    user?.id ?? null,
    now,
  ) as ContactMessage['notes']

  // The endpoint recording the emails it sent, once each.
  if (context?.contactMail === true) {
    next.deliveredAt = before.deliveredAt ?? data.deliveredAt ?? null
    next.repliedAt = before.repliedAt ?? data.repliedAt ?? null
  }

  if (before.status === 'closed') next.status = 'closed'
  else if (next.status === 'new' && (next.notes?.length ?? 0) > (before.notes ?? []).length) {
    next.status = 'inProgress'
  }
  if (next.status === 'closed' && before.status !== 'closed') {
    next.closedAt = now.toISOString()
    next.closedBy = user?.id ?? null
  }
  return next
}

const readOnly = { readOnly: true } as const
const submitted = { update: neverField } as const
const serverOnly = { create: neverField, update: neverField } as const
const dayAndTime = { date: { pickerAppearance: 'dayAndTime' } } as const

export const ContactMessages: CollectionConfig = {
  slug: CONTACT_MESSAGES_SLUG,
  labels: { singular: t.singular, plural: t.plural },
  admin: {
    useAsTitle: 'subject',
    defaultColumns: ['subject', 'name', 'recipient', 'memberName', 'status', 'receivedAt'],
    listSearchableFields: ['subject', 'message', 'name', 'email'],
    description: t.description,
    group: GROUP,
    hidden: notSuperAdmin,
  },
  access: { read: superAdminOnly, update: superAdminOnly, create: never, delete: never },
  defaultSort: '-receivedAt',
  hooks: { beforeChange: [work] },
  fields: [
    {
      type: 'row',
      fields: [
        {
          name: 'recipient',
          label: t.recipient,
          type: 'select',
          required: true,
          index: true,
          options: [
            { value: 'office', label: t.recipients.office },
            { value: 'member', label: t.recipients.member },
          ],
          access: submitted,
          admin: readOnly,
        },
        {
          name: 'member',
          label: t.member,
          type: 'relationship',
          relationTo: 'team-members',
          access: submitted,
          admin: { ...readOnly, condition: (data) => data?.recipient === 'member' },
        },
        {
          // The member's name when the message came, should the member later leave the team.
          name: 'memberName',
          label: t.memberName,
          type: 'text',
          access: submitted,
          admin: { ...readOnly, condition: (data) => data?.recipient === 'member' },
        },
      ],
    },
    {
      type: 'row',
      fields: [
        {
          name: 'name',
          label: t.name,
          type: 'text',
          required: true,
          maxLength: CONTACT_LIMITS.name,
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
      name: 'subject',
      label: t.subject,
      type: 'text',
      required: true,
      maxLength: CONTACT_LIMITS.subject,
      access: submitted,
      admin: readOnly,
    },
    {
      name: 'message',
      label: t.message,
      type: 'textarea',
      required: true,
      maxLength: CONTACT_LIMITS.message,
      access: submitted,
      admin: readOnly,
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
              admin: { ...readOnly, ...dayAndTime },
            },
          ],
        },
      ],
    },
    {
      name: 'status',
      label: t.status,
      type: 'select',
      required: true,
      defaultValue: 'new',
      index: true,
      options: CONTACT_STATUSES.map((value) => ({ value, label: t.statuses[value] })),
      access: { update: (({ doc }) => doc?.status !== 'closed') as FieldAccess },
      admin: { position: 'sidebar', description: t.statusHint },
    },
    {
      name: 'receivedAt',
      label: t.receivedAt,
      type: 'date',
      required: true,
      index: true,
      access: submitted,
      admin: { ...readOnly, ...dayAndTime, position: 'sidebar' },
    },
    {
      name: 'deliveredAt',
      label: t.deliveredAt,
      type: 'date',
      access: serverOnly,
      admin: {
        ...readOnly,
        ...dayAndTime,
        position: 'sidebar',
        description: t.deliveredAtHint,
        condition: (data) => data?.recipient === 'member',
      },
    },
    {
      name: 'repliedAt',
      label: t.repliedAt,
      type: 'date',
      access: serverOnly,
      admin: { ...readOnly, ...dayAndTime, position: 'sidebar', description: t.repliedAtHint },
    },
    {
      name: 'closedAt',
      label: t.closedAt,
      type: 'date',
      access: serverOnly,
      admin: { ...readOnly, ...dayAndTime, position: 'sidebar' },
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
      name: 'ipKey',
      type: 'text',
      index: true,
      access: { read: neverField, create: neverField, update: neverField },
      admin: { hidden: true },
    },
  ],
}

import type { CollectionAfterDeleteHook, CollectionConfig, FieldAccess } from 'payload'

import { GROUP, notSuperAdmin, superAdminOnly } from '@/globals/shared'
import { ar } from '@/i18n/ar'
import { resendContacts } from '@/newsletter/resend'
import type { NewsletterSubscriber } from '@/payload-types'

/*
 * The newsletter's addresses (P4-05; docs/PLAN.md §2 item 10, §4 NewsletterSubscribers): who
 * asked, when the confirmation went, when they confirmed or left. The record of consent;
 * Resend holds the list broadcasts go to (src/newsletter/resend.ts).
 *
 * - Written only by the newsletter's endpoints, through the server (`overrideAccess`): nobody
 *   adds, confirms or changes an address through the API or the admin.
 * - Read past 2FA by the Super Admin only, who may delete an address on its owner's request
 *   (erasure); the contact at Resend goes with it.
 * - Waiting addresses never confirmed are deleted once their link has expired.
 * - `ipKey` is the keyed hash the rate limit counts (src/feedback/rateLimit.ts); nobody reads
 *   it through the API.
 */

export const NEWSLETTER_SLUG = 'newsletter-subscribers' as const
export const NEWSLETTER_STATUSES = ['pending', 'subscribed', 'unsubscribed'] as const

const t = ar.newsletterSubscribers

const never = () => false
const neverField: FieldAccess = () => false
const readOnly = { readOnly: true } as const
const dayAndTime = { date: { pickerAppearance: 'dayAndTime' } } as const
const serverOnly = { create: neverField, update: neverField } as const

const removeAtResend: CollectionAfterDeleteHook<NewsletterSubscriber> = async ({
  doc,
  req,
  context,
}) => {
  // Expired or unsent requests the endpoint clears never reached Resend.
  if (context?.newsletterPrune === true) return
  const contacts = resendContacts()
  if (!contacts || !doc?.email) return
  const removed = await contacts.remove(doc.email).catch(() => false)
  if (!removed) {
    req.payload.logger.error({ id: doc.id, msg: 'newsletter: contact not deleted at Resend' })
  }
}

export const NewsletterSubscribers: CollectionConfig = {
  slug: NEWSLETTER_SLUG,
  labels: { singular: t.singular, plural: t.plural },
  admin: {
    useAsTitle: 'email',
    defaultColumns: ['email', 'status', 'requestedAt', 'confirmedAt', 'syncedAt'],
    listSearchableFields: ['email'],
    description: t.description,
    group: GROUP,
    hidden: notSuperAdmin,
  },
  access: { read: superAdminOnly, delete: superAdminOnly, create: never, update: never },
  defaultSort: '-requestedAt',
  hooks: { afterDelete: [removeAtResend] },
  fields: [
    {
      name: 'email',
      label: t.email,
      type: 'email',
      required: true,
      unique: true,
      index: true,
      access: serverOnly,
      admin: readOnly,
    },
    {
      name: 'status',
      label: t.status,
      type: 'select',
      required: true,
      defaultValue: 'pending',
      index: true,
      options: NEWSLETTER_STATUSES.map((value) => ({ value, label: t.statuses[value] })),
      access: serverOnly,
      admin: { ...readOnly, position: 'sidebar', description: t.statusHint },
    },
    {
      name: 'requestedAt',
      label: t.requestedAt,
      type: 'date',
      required: true,
      index: true,
      access: serverOnly,
      admin: { ...readOnly, ...dayAndTime, position: 'sidebar', description: t.requestedAtHint },
    },
    {
      name: 'confirmedAt',
      label: t.confirmedAt,
      type: 'date',
      access: serverOnly,
      admin: { ...readOnly, ...dayAndTime, position: 'sidebar' },
    },
    {
      name: 'unsubscribedAt',
      label: t.unsubscribedAt,
      type: 'date',
      access: serverOnly,
      admin: { ...readOnly, ...dayAndTime, position: 'sidebar' },
    },
    {
      name: 'syncedAt',
      label: t.syncedAt,
      type: 'date',
      access: serverOnly,
      admin: { ...readOnly, ...dayAndTime, position: 'sidebar', description: t.syncedAtHint },
    },
    {
      // The last request from the form, confirmation sent or not: what the rate limit counts.
      name: 'receivedAt',
      type: 'date',
      required: true,
      index: true,
      access: { read: neverField, create: neverField, update: neverField },
      admin: { hidden: true },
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

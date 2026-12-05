import type { Access, CollectionConfig, FieldAccess } from 'payload'

import { verifiedStaff } from '@/access/tree'
import {
  GROUP,
  notSuperAdmin,
  normalizeEmail,
  superAdminOnly,
  validateEmail,
} from '@/globals/shared'
import { ar } from '@/i18n/ar'

/*
 * The team on the "about" page (P3-16; PLAN §3.6). A member appears to visitors only after
 * agreeing to (`listed`). Their email is never sent to visitors: it is readable by staff
 * only, and the public page offers a contact form (for members who agreed to messages)
 * that the server delivers. Only the Super Admin manages the team.
 */

const t = ar.sitePages.team

export const TEAM_GROUPS = [
  'leadership',
  'editorial',
  'knowledgeEngineering',
  'advisory',
  'technical',
] as const

const read: Access = async (args) =>
  (await verifiedStaff(args)) ? true : { listed: { equals: true } }

const staffOnly: FieldAccess = async ({ req }) =>
  verifiedStaff({ req } as Parameters<typeof verifiedStaff>[0])

export const TeamMembers: CollectionConfig = {
  slug: 'team-members',
  labels: { singular: t.singular, plural: t.plural },
  admin: {
    useAsTitle: 'name',
    defaultColumns: ['name', 'role', 'group', 'order', 'listed'],
    description: t.description,
    group: GROUP,
    hidden: notSuperAdmin,
  },
  defaultSort: 'order',
  access: { read, create: superAdminOnly, update: superAdminOnly, delete: superAdminOnly },
  // Public rows: anonymous reads stay outside payload-totp's 2FA wrapper. Writes keep it.
  custom: { totp: { disableAccessWrapper: { read: true } } },
  fields: [
    {
      type: 'row',
      fields: [
        { name: 'name', label: t.name, type: 'text', required: true },
        { name: 'role', label: t.role, type: 'text', admin: { description: t.roleHint } },
      ],
    },
    {
      type: 'row',
      fields: [
        {
          name: 'group',
          label: t.group,
          type: 'select',
          required: true,
          index: true,
          options: TEAM_GROUPS.map((value) => ({ value, label: t.groups[value] })),
        },
        {
          name: 'order',
          label: t.order,
          type: 'number',
          defaultValue: 0,
          admin: { description: t.orderHint },
        },
      ],
    },
    { name: 'bio', label: t.bio, type: 'textarea' },
    {
      name: 'photo',
      label: t.photo,
      type: 'upload',
      relationTo: 'media',
      filterOptions: { status: { equals: 'approved' } },
    },
    {
      name: 'author',
      label: t.author,
      type: 'relationship',
      relationTo: 'authors',
      admin: { description: t.authorHint },
    },
    {
      name: 'listed',
      label: t.listed,
      type: 'checkbox',
      defaultValue: false,
      index: true,
      admin: { position: 'sidebar', description: t.listedHint },
    },
    {
      name: 'email',
      label: t.email,
      type: 'text',
      validate: validateEmail,
      hooks: { beforeChange: [normalizeEmail] },
      access: { read: staffOnly },
      admin: { position: 'sidebar', rtl: false, description: t.emailHint },
    },
    {
      name: 'contactable',
      label: t.contactable,
      type: 'checkbox',
      defaultValue: false,
      admin: { position: 'sidebar' },
    },
  ],
}

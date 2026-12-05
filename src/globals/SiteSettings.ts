import type { GlobalConfig } from 'payload'

import { ar } from '@/i18n/ar'

import {
  GROUP,
  notSuperAdmin,
  publicRead,
  superAdminOnly,
  normalizeEmail,
  validateEmail,
  validateHttps,
  validatePhone,
} from './shared'

/** Official contacts and social accounts, for the footer and the contact page (P3-01, P3-18). */

const t = ar.sitePages.settings

export const SOCIAL_PLATFORMS = [
  'x',
  'facebook',
  'instagram',
  'youtube',
  'linkedin',
  'telegram',
  'whatsapp',
  'tiktok',
] as const

export const SiteSettings: GlobalConfig = {
  slug: 'site-settings',
  label: t.label,
  admin: { group: GROUP, description: t.description, hidden: notSuperAdmin },
  access: { read: () => true, update: superAdminOnly },
  custom: publicRead,
  fields: [
    {
      type: 'row',
      fields: [
        {
          name: 'contactEmail',
          label: t.contactEmail,
          type: 'text',
          validate: validateEmail,
          hooks: { beforeChange: [normalizeEmail] },
          admin: { rtl: false },
        },
        {
          name: 'phone',
          label: t.phone,
          type: 'text',
          validate: validatePhone,
          admin: { rtl: false, description: t.phoneHint },
        },
      ],
    },
    { name: 'address', label: t.address, type: 'textarea' },
    {
      name: 'socials',
      label: t.socials,
      labels: { singular: t.social, plural: t.socials },
      type: 'array',
      admin: { initCollapsed: true },
      fields: [
        {
          type: 'row',
          fields: [
            {
              name: 'platform',
              label: t.platform,
              type: 'select',
              required: true,
              options: SOCIAL_PLATFORMS.map((value) => ({ value, label: t.platforms[value] })),
            },
            {
              name: 'url',
              label: t.url,
              type: 'text',
              required: true,
              validate: validateHttps,
              admin: { rtl: false },
            },
          ],
        },
      ],
    },
    {
      name: 'banner',
      label: t.banner,
      type: 'group',
      fields: [
        { name: 'enabled', label: t.bannerEnabled, type: 'checkbox', defaultValue: false },
        {
          name: 'text',
          label: t.bannerText,
          type: 'text',
          admin: {
            description: t.bannerHint,
            condition: (_, sibling) => Boolean(sibling?.enabled),
          },
        },
      ],
    },
  ],
}

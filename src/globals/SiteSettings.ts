import { revalidateTag } from 'next/cache'
import type { GlobalAfterChangeHook, GlobalConfig } from 'payload'

import { ar } from '@/i18n/ar'
import { SITE_SETTINGS_TAG } from '@/lib/siteSettings'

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

/**
 * The header and footer read the settings through a cache (src/lib/siteSettings.ts): a save
 * shows on the next visit. Outside a Next.js request (scripts, tests) there is no cache.
 */
const refreshShell: GlobalAfterChangeHook = ({ doc }) => {
  try {
    revalidateTag(SITE_SETTINGS_TAG, { expire: 0 })
  } catch {
    // No Next.js request: nothing cached to drop.
  }
  return doc
}

export const SiteSettings: GlobalConfig = {
  slug: 'site-settings',
  label: t.label,
  admin: { group: GROUP, description: t.description, hidden: notSuperAdmin },
  access: { read: () => true, update: superAdminOnly },
  custom: publicRead,
  hooks: { afterChange: [refreshShell] },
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

import type { GlobalConfig } from 'payload'

import { ar } from '@/i18n/ar'

import { GROUP, notSuperAdmin, publicRead, superAdminOnly } from './shared'

/**
 * The home page's own words and section switches (P3-02). Domains come from the tree and
 * featured articles from each article's "featured" option, so neither is chosen here.
 */

const t = ar.sitePages.home

export const Home: GlobalConfig = {
  slug: 'home',
  label: t.label,
  admin: { group: GROUP, description: t.description, hidden: notSuperAdmin },
  access: { read: () => true, update: superAdminOnly },
  custom: publicRead,
  fields: [
    {
      name: 'heroTitle',
      label: t.heroTitle,
      type: 'text',
      required: true,
      defaultValue: ar.home.heroTitle,
    },
    {
      name: 'heroText',
      label: t.heroText,
      type: 'textarea',
      defaultValue: ar.site.description,
    },
    {
      type: 'row',
      fields: [
        {
          name: 'featuredLimit',
          label: t.featuredLimit,
          type: 'number',
          required: true,
          min: 0,
          max: 12,
          defaultValue: 6,
        },
        {
          name: 'latestLimit',
          label: t.latestLimit,
          type: 'number',
          required: true,
          min: 0,
          max: 24,
          defaultValue: 6,
        },
      ],
    },
    {
      type: 'row',
      fields: [
        { name: 'showIndex', label: t.showIndex, type: 'checkbox', defaultValue: true },
        { name: 'showNewsletter', label: t.showNewsletter, type: 'checkbox', defaultValue: true },
      ],
    },
  ],
}

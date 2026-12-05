import type { GlobalConfig } from 'payload'

import { ar } from '@/i18n/ar'

import { GROUP, notSuperAdmin, publicRead, superAdminOnly } from './shared'

/** The "about" page (`/عن-الموسوعة`, P3-16); the team below it comes from `team-members`. */

const t = ar.sitePages.about

export const About: GlobalConfig = {
  slug: 'about',
  label: t.label,
  admin: { group: GROUP, description: t.description, hidden: notSuperAdmin },
  access: { read: () => true, update: superAdminOnly },
  custom: publicRead,
  fields: [
    { name: 'title', label: t.title, type: 'text', required: true, defaultValue: t.label },
    { name: 'intro', label: t.intro, type: 'textarea' },
    { name: 'body', label: t.body, type: 'richText' },
    {
      type: 'row',
      fields: [
        {
          name: 'teamHeading',
          label: t.teamHeading,
          type: 'text',
          defaultValue: ar.sitePages.team.plural,
        },
        { name: 'teamIntro', label: t.teamIntro, type: 'textarea' },
      ],
    },
  ],
}

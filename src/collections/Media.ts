import type { Access, CollectionConfig } from 'payload'

import { activeUser } from '@/access/roles'

// Interim until content scopes land (P1-04): any active staff account; deactivated sessions are refused.
const activeStaff: Access = ({ req: { user } }) => Boolean(activeUser(user))

export const Media: CollectionConfig = {
  slug: 'media',
  labels: { singular: 'ملف وسائط', plural: 'الوسائط' },
  access: {
    read: () => true,
    create: activeStaff,
    update: activeStaff,
    delete: activeStaff,
  },
  fields: [
    {
      name: 'alt',
      label: 'النص البديل',
      type: 'text',
      required: true,
    },
  ],
  upload: true,
}

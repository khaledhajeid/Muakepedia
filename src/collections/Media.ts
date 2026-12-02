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
  // Public files: keep anonymous reads outside payload-totp's 2FA access wrapper.
  custom: { totp: { disableAccessWrapper: { read: true } } },
}

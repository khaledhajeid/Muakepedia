import type { CollectionConfig } from 'payload'

export const Media: CollectionConfig = {
  slug: 'media',
  labels: { singular: 'ملف وسائط', plural: 'الوسائط' },
  access: {
    read: () => true,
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

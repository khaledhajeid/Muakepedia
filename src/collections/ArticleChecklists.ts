import type { CollectionConfig } from 'payload'

import { verifiedStaff } from '@/access/tree'
import { CHECKLIST_ITEMS } from '@/editorial/checklist'
import { ar } from '@/i18n/ar'

/*
 * Signed quality checklists (P2-21; Doc 2 §13.1: «تحفظ القائمة المكتملة في سجل المادة»).
 * One record per published version, written by the server when the version is published
 * (Articles' `recordChecklist`): which items were met and how, who signed and when. Nobody
 * writes, changes or removes one through the API; a hard-deleted article takes its records
 * with it. Staff read them, past 2FA; audited like every collection (src/audit).
 */

export const CHECKLISTS_SLUG = 'article-checklists' as const

const t = ar.checklist
const never = () => false

export const METHODS = ['auto', 'attested', 'both', 'signed'] as const

export const ArticleChecklists: CollectionConfig = {
  slug: CHECKLISTS_SLUG,
  labels: { singular: t.singular, plural: t.plural },
  admin: {
    useAsTitle: 'version',
    defaultColumns: ['article', 'version', 'signedBy', 'signedAt'],
    description: t.description,
  },
  access: { read: verifiedStaff, create: never, update: never, delete: never },
  fields: [
    {
      name: 'article',
      label: t.article,
      type: 'relationship',
      relationTo: 'articles',
      required: true,
      index: true,
    },
    { name: 'version', label: t.version, type: 'text', required: true, index: true },
    {
      name: 'items',
      label: t.recordItems,
      type: 'array',
      fields: [
        {
          type: 'row',
          fields: [
            {
              name: 'item',
              label: t.item,
              type: 'select',
              required: true,
              options: CHECKLIST_ITEMS.map((value) => ({ value, label: t.items[value] })),
            },
            {
              name: 'method',
              label: t.method,
              type: 'select',
              required: true,
              options: METHODS.map((value) => ({ value, label: t.methods[value] })),
            },
          ],
        },
      ],
    },
    {
      name: 'signedBy',
      label: t.signedBy,
      type: 'relationship',
      relationTo: 'users',
      admin: { position: 'sidebar' },
    },
    { name: 'signedAt', label: t.signedAt, type: 'date', admin: { position: 'sidebar' } },
  ],
}

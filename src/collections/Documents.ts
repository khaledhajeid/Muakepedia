import { APIError, type CollectionBeforeDeleteHook, type CollectionConfig } from 'payload'

import { relationId } from '@/access/roles'
import { GROUP, notSuperAdmin, publicRead, superAdminOnly } from '@/globals/shared'
import { POLICY_DOCUMENTS } from '@/globals/EditorialPolicy'
import { ar } from '@/i18n/ar'
import { uploadNameMatches } from '@/lib/clientUploadGuard'

/*
 * Official PDF files, such as the foundational documents' downloads (P1-17, P3-17). PDF only, so nothing
 * that a browser would run as a page lands on the files domain; only the Super Admin uploads,
 * changes or removes one. Files are public, like Media, and live on R2 in production.
 */

const t = ar.sitePages.documents

export const DOCUMENT_MIME_TYPES = ['application/pdf']

/** A document a foundational document points at (published or draft) can't be deleted. */
const keepAttached: CollectionBeforeDeleteHook = async ({ id, req }) => {
  const versions = POLICY_DOCUMENTS.flatMap((slug) =>
    [false, true].map((draft) =>
      req.payload.findGlobal({ slug, depth: 0, draft, overrideAccess: true, req }),
    ),
  )
  for (const policy of await Promise.all(versions)) {
    if (relationId((policy as { pdf?: number | null }).pdf) === Number(id)) {
      throw new APIError(t.inUse, 409, null, true)
    }
  }
}

export const Documents: CollectionConfig = {
  slug: 'documents',
  labels: { singular: t.singular, plural: t.plural },
  admin: {
    useAsTitle: 'title',
    defaultColumns: ['title', 'filename', 'updatedAt'],
    description: t.description,
    group: GROUP,
    hidden: notSuperAdmin,
  },
  access: {
    read: () => true,
    create: superAdminOnly,
    update: superAdminOnly,
    delete: superAdminOnly,
  },
  custom: publicRead,
  hooks: {
    beforeOperation: [uploadNameMatches(DOCUMENT_MIME_TYPES)],
    beforeDelete: [keepAttached],
  },
  upload: { mimeTypes: DOCUMENT_MIME_TYPES, pasteURL: false },
  fields: [{ name: 'title', label: t.title, type: 'text', required: true }],
}

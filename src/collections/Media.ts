import type {
  Access,
  CollectionBeforeChangeHook,
  CollectionConfig,
  FieldAccess,
  Where,
} from 'payload'

import { verifiedOrServer } from '@/access/tree'
import { activeUser, hasRole } from '@/access/roles'
import { verifiedStaff } from '@/access/tree'
import { keepCited } from '@/hooks/keepCited'
import { ar } from '@/i18n/ar'
import { uploadNameMatches } from '@/lib/clientUploadGuard'
import type { Media as MediaDoc } from '@/payload-types'

/*
 * Media (docs/PLAN.md §3.8, §7, §8): images used in articles and on author pages. Every
 * file carries alt text, a credit and a license, so nothing is published without them.
 *
 * Any active staff member uploads (PLAN §8 "Upload media"). A reviewer's upload waits as
 * `pending` until an editor or the Super Admin approves it; until then readers can't list
 * or fetch its record, and only its uploader (while still pending) and editors may change
 * or remove it. Files live on Cloudflare R2 in production (see payload.config.ts).
 */

const slug = 'media' as const
const t = ar.media

export const MEDIA_STATUSES = ['approved', 'pending'] as const
export const LICENSES = ['cc0', 'cc-by', 'cc-by-sa', 'publicDomain', 'own', 'permission'] as const

/** Raster formats only: SVG can carry scripts, so it is not accepted. */
export const MEDIA_MIME_TYPES = ['image/jpeg', 'image/png', 'image/webp', 'image/avif', 'image/gif']

/** Upload size cap (bytes), applied in payload.config.ts `upload.limits` to server and direct-to-R2 uploads. */
export const MEDIA_MAX_BYTES = 20 * 1024 * 1024

const isManager = (user: Parameters<typeof hasRole>[0]) => hasRole(user, 'superAdmin', 'editor')

const read: Access = async (args) => {
  if (await verifiedStaff(args)) return true
  return { status: { equals: 'approved' } }
}

const create: Access = ({ req }) => Boolean(activeUser(req.user))

/** Editors and the Super Admin: any file. Reviewers: their own, while it is still pending. */
const changeOwnPending: Access = ({ req }) => {
  const user = activeUser(req.user)
  if (!user) return false
  if (isManager(user)) return true
  const own: Where = {
    and: [{ uploadedBy: { equals: user.id } }, { status: { equals: 'pending' } }],
  }
  return own
}

const managersOnly: FieldAccess = ({ req }) => isManager(req.user)
const never: FieldAccess = () => false

const stampUpload: CollectionBeforeChangeHook<MediaDoc> = ({ data, operation, req }) => {
  if (operation !== 'create') return data
  const user = activeUser(req.user)
  return {
    ...data,
    uploadedBy: user?.id ?? null,
    // Reviewers' uploads wait for an editor; field access already keeps them from setting it.
    status: user && !isManager(user) ? 'pending' : (data.status ?? 'approved'),
  }
}

export const Media: CollectionConfig = {
  slug,
  labels: { singular: t.singular, plural: t.plural },
  admin: {
    useAsTitle: 'alt',
    defaultColumns: ['filename', 'alt', 'credit', 'license', 'status'],
    description: t.description,
    listSearchableFields: ['alt', 'caption', 'credit', 'filename'],
  },
  access: {
    read,
    create,
    update: changeOwnPending,
    delete: changeOwnPending,
  },
  // Public files: anonymous reads stay outside payload-totp's 2FA wrapper. Writes keep it.
  custom: { totp: { disableAccessWrapper: { read: true } } },
  hooks: {
    beforeOperation: [uploadNameMatches(MEDIA_MIME_TYPES)],
    beforeChange: [stampUpload],
    beforeDelete: [
      keepCited(
        (id): Where => ({
          or: [
            { leadMedia: { equals: id } },
            { 'seo.image': { equals: id } },
            { bodyMedia: { in: [id] } },
          ],
        }),
        ar.articles.cited.media,
      ),
    ],
  },
  upload: {
    mimeTypes: MEDIA_MIME_TYPES,
    // Files come from the person's device: the server never fetches an address it is given.
    pasteURL: false,
    adminThumbnail: 'thumbnail',
    focalPoint: true,
    crop: true,
    // Cap the stored original; nobody needs more than this on screen.
    resizeOptions: { width: 2560, height: 2560, fit: 'inside', withoutEnlargement: true },
    imageSizes: [
      { name: 'thumbnail', width: 400, height: 300, formatOptions: { format: 'webp' } },
      {
        name: 'card',
        width: 768,
        withoutEnlargement: true,
        formatOptions: { format: 'webp' },
      },
      {
        name: 'feature',
        width: 1600,
        withoutEnlargement: true,
        formatOptions: { format: 'webp' },
      },
      // Social share preview (Open Graph / X): 1200×630, cropped around the focal point.
      {
        name: 'og',
        width: 1200,
        height: 630,
        formatOptions: { format: 'jpeg', options: { quality: 82 } },
      },
    ],
  },
  fields: [
    {
      name: 'alt',
      label: t.alt,
      type: 'text',
      required: true,
      admin: { description: t.altHint },
    },
    { name: 'caption', label: t.caption, type: 'textarea', admin: { description: t.captionHint } },
    {
      type: 'row',
      fields: [
        {
          name: 'credit',
          label: t.credit,
          type: 'text',
          required: true,
          admin: { description: t.creditHint },
        },
        {
          name: 'license',
          label: t.license,
          type: 'select',
          required: true,
          options: LICENSES.map((value) => ({ value, label: t.licenses[value] })),
        },
      ],
    },
    {
      name: 'sourceUrl',
      label: t.sourceUrl,
      type: 'text',
      admin: { description: t.sourceUrlHint },
      validate: (value: unknown) => {
        if (value == null || value === '') return true
        try {
          const url = new URL(String(value))
          return url.protocol === 'https:' || url.protocol === 'http:' ? true : t.errors.sourceUrl
        } catch {
          return t.errors.sourceUrl
        }
      },
    },
    {
      name: 'status',
      label: t.status,
      type: 'select',
      required: true,
      defaultValue: 'approved',
      index: true,
      options: MEDIA_STATUSES.map((value) => ({ value, label: t.statuses[value] })),
      access: { create: managersOnly, update: managersOnly },
      admin: { position: 'sidebar', description: t.statusHint },
    },
    {
      name: 'uploadedBy',
      label: t.uploadedBy,
      type: 'relationship',
      relationTo: 'users',
      index: true,
      access: { create: never, update: never, read: ({ req }) => verifiedOrServer({ req }) },
      admin: { position: 'sidebar', readOnly: true },
    },
  ],
}

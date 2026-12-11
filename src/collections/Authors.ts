import type {
  Access,
  CollectionBeforeChangeHook,
  CollectionConfig,
  FieldAccess,
  PayloadRequest,
  Where,
} from 'payload'
import { ValidationError } from 'payload'

import { activeUser, hasRole, isSuperAdmin } from '@/access/roles'
import { verifiedStaff } from '@/access/tree'
import { keepCited } from '@/hooks/keepCited'
import { ar } from '@/i18n/ar'
import { normalizeArabic } from '@/lib/arabicNormalize'
import { normalizeOrcid } from '@/lib/orcid'
import { toSlug, uniqueSlug } from '@/lib/slug'
import type { Author } from '@/payload-types'

/*
 * Authors (docs/PLAN.md §3.8, §7): the people credited on articles, separate from staff
 * accounts. Public profile (names, title, affiliation, bio, photo, ORCID) for bylines and
 * `/المؤلفون/[slug]`; the email is private to staff.
 *
 * Editors and the Super Admin manage authors (editors credit them on the articles they
 * publish); reviewers only read. Deleting is the Super Admin's, and only for authors no
 * article credits.
 *
 * An author who is also on the team is linked to their account (`user`, P2-22): that account
 * may not approve the articles they wrote (src/editorial/authorship.ts). Only the Super Admin
 * sets or removes the link, so an editor can't unlink themselves to publish their own work.
 */

const slug = 'authors' as const
const t = ar.authors
const errors = t.errors

const manage: Access = ({ req }) => hasRole(activeUser(req.user), 'superAdmin', 'editor')
const superAdminOnly: Access = ({ req }) => isSuperAdmin(activeUser(req.user))
const staffOnly: FieldAccess = ({ req }) => verifiedStaff({ req })
const never: FieldAccess = () => false
const superAdminField: FieldAccess = ({ req }) => isSuperAdmin(activeUser(req.user))

const fail = (req: PayloadRequest, path: string, message: string): never => {
  throw new ValidationError({ collection: slug, errors: [{ path, message }], req })
}

const blank = (value: unknown): boolean => typeof value !== 'string' || value.trim() === ''

const normalizeAuthor: CollectionBeforeChangeHook<Author> = async ({
  data,
  operation,
  originalDoc,
  req,
}) => {
  const prev = operation === 'update' ? originalDoc : undefined
  const others = (where: Where) =>
    req.payload
      .count({
        collection: slug,
        where: { and: [where, ...(prev ? [{ id: { not_equals: prev.id } }] : [])] },
        overrideAccess: true,
        req,
      })
      .then(({ totalDocs }) => totalDocs > 0)

  const nameAr = (data.nameAr ?? prev?.nameAr ?? '').trim()
  const out: Partial<Author> = { ...data, nameKey: normalizeArabic(nameAr) }
  if (data.nameAr !== undefined) out.nameAr = nameAr

  // The slug is fixed once made: renaming an author keeps their page's address.
  if ('slug' in data && !blank(data.slug)) {
    const wanted = toSlug(data.slug!)
    if (!wanted) fail(req, 'slug', errors.slugInvalid)
    if (wanted !== prev?.slug && (await others({ slug: { equals: wanted } }))) {
      fail(req, 'slug', errors.slugTaken)
    }
    out.slug = wanted
  } else if (!prev?.slug || 'slug' in data) {
    const base = toSlug(nameAr)
    if (!base) fail(req, 'nameAr', errors.slugInvalid)
    out.slug = await uniqueSlug(base, (s) => others({ slug: { equals: s } }))
  }

  if ('orcid' in data) {
    if (blank(data.orcid)) out.orcid = null
    else {
      const orcid = normalizeOrcid(data.orcid!)
      if (!orcid) fail(req, 'orcid', errors.orcidInvalid)
      if (await others({ orcid: { equals: orcid } })) fail(req, 'orcid', errors.orcidTaken)
      out.orcid = orcid
    }
  }

  if ('email' in data) out.email = blank(data.email) ? null : data.email!.trim().toLowerCase()

  return out
}

export const Authors: CollectionConfig = {
  slug,
  labels: { singular: t.singular, plural: t.plural },
  admin: {
    useAsTitle: 'nameAr',
    defaultColumns: ['nameAr', 'nameEn', 'title', 'affiliation'],
    description: t.description,
    listSearchableFields: ['nameAr', 'nameEn', 'nameKey', 'affiliation'],
  },
  defaultSort: 'nameKey',
  access: {
    read: () => true,
    create: manage,
    update: manage,
    delete: superAdminOnly,
  },
  // Public profiles: anonymous reads stay outside payload-totp's 2FA wrapper. Writes keep it.
  custom: { totp: { disableAccessWrapper: { read: true } } },
  hooks: {
    beforeChange: [normalizeAuthor],
    beforeDelete: [keepCited((id) => ({ authors: { in: [id] } }), ar.articles.cited.author)],
  },
  fields: [
    {
      type: 'row',
      fields: [
        { name: 'nameAr', label: t.nameAr, type: 'text', required: true },
        { name: 'nameEn', label: t.nameEn, type: 'text' },
      ],
    },
    {
      type: 'row',
      fields: [
        { name: 'title', label: t.title, type: 'text', admin: { description: t.titleHint } },
        { name: 'affiliation', label: t.affiliation, type: 'text' },
      ],
    },
    { name: 'bio', label: t.bio, type: 'textarea', admin: { description: t.bioHint } },
    {
      name: 'photo',
      label: t.photo,
      type: 'upload',
      relationTo: 'media',
      // Approved images only: a reviewer's pending upload is not yet fit for a public page.
      filterOptions: {
        and: [{ status: { equals: 'approved' } }, { mimeType: { contains: 'image' } }],
      },
    },
    {
      name: 'slug',
      label: t.slug,
      type: 'text',
      unique: true,
      index: true,
      admin: { position: 'sidebar', description: t.slugHint },
    },
    {
      name: 'orcid',
      label: t.orcid,
      type: 'text',
      unique: true,
      admin: { position: 'sidebar', description: t.orcidHint },
    },
    {
      name: 'user',
      label: t.user,
      type: 'relationship',
      relationTo: 'users',
      unique: true,
      index: true,
      access: { read: staffOnly, create: superAdminField, update: superAdminField },
      admin: { position: 'sidebar', description: t.userHint },
    },
    {
      name: 'email',
      label: t.email,
      type: 'email',
      access: { read: staffOnly },
      admin: { position: 'sidebar', description: t.emailHint },
    },
    // Derived: the folded Arabic name, for A–Z order and search.
    {
      name: 'nameKey',
      type: 'text',
      index: true,
      access: { create: never, update: never },
      admin: { hidden: true },
    },
  ],
}

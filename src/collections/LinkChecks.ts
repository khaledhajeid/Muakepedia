import { ValidationError } from 'payload'
import type { Access, CollectionBeforeChangeHook, CollectionConfig, FieldAccess } from 'payload'

import { activeUser, hasRole, relationId } from '@/access/roles'
import { ar } from '@/i18n/ar'
import { LINK_CHECKS_SLUG } from '@/links/check'
import { checkableUrl, LINK_REASONS, LINK_STATUSES } from '@/links/rules'
import type { LinkCheck } from '@/payload-types'

/*
 * What the nightly check found about each external link in use (P5-07a; src/links/check.ts):
 * one row per address, with the references and published articles that use it. Rows are the
 * checker's: it adds, updates and removes them as links come and go. Editors and the Super
 * Admin read them, and approve the archived copy found for a dead link, which is then written
 * on its references with their own access.
 */

const t = ar.linkChecks

const never = () => false
const neverField: FieldAccess = () => false
const editors: Access = ({ req }) => hasRole(req.user, 'superAdmin', 'editor')

const approveCopy: CollectionBeforeChangeHook<LinkCheck> = async ({ data, originalDoc, req }) => {
  if (!activeUser(req.user) || !data.useArchive || originalDoc?.useArchive) return data
  const row = originalDoc as LinkCheck
  if (row.status !== 'broken' || !row.archiveUrl) return { ...data, useArchive: false }
  for (const value of row.references ?? []) {
    const id = relationId(value)
    if (id == null) continue
    const reference = await req.payload.findByID({
      collection: 'references',
      id,
      depth: 0,
      overrideAccess: false,
      user: req.user,
      req,
    })
    // An editor's own choice of copy stands, and a DOI's address isn't the reference's own.
    if (reference.archiveUrl || checkableUrl(reference.url) !== row.url) continue
    try {
      await req.payload.update({
        collection: 'references',
        id,
        data: { archiveUrl: row.archiveUrl },
        overrideAccess: false,
        user: req.user,
        req,
      })
    } catch (error) {
      if (!(error instanceof ValidationError)) throw error
      // A record saved before a rule it now breaks: say which, not the name of its field.
      const message = t.incompleteReference(reference.label ?? reference.title)
      throw new ValidationError({
        collection: LINK_CHECKS_SLUG,
        errors: [{ path: 'useArchive', message }],
        req,
      })
    }
  }
  return data
}

const checker = {
  access: { create: neverField, update: neverField },
  admin: { readOnly: true },
} as const
const dated = { readOnly: true, date: { pickerAppearance: 'dayAndTime' } } as const

const openLink = (name: string) => ({
  path: '/components/admin/quality/OpenLink#OpenLink',
  clientProps: { name },
})

export const LinkChecks: CollectionConfig = {
  slug: LINK_CHECKS_SLUG,
  labels: { singular: t.singular, plural: t.plural },
  admin: {
    useAsTitle: 'url',
    defaultColumns: ['url', 'status', 'reason', 'checkedAt', 'archiveUrl'],
    listSearchableFields: ['url'],
    description: t.description,
    group: ar.standards.group,
    hidden: ({ user }) => !hasRole(user as never, 'superAdmin', 'editor'),
  },
  access: { read: editors, create: never, update: editors, delete: never },
  defaultSort: ['status', 'checkedAt'],
  hooks: { beforeChange: [approveCopy] },
  fields: [
    {
      name: 'url',
      label: t.url,
      type: 'text',
      required: true,
      unique: true,
      index: true,
      access: checker.access,
      admin: { readOnly: true, components: { afterInput: [openLink('url')] } },
    },
    {
      type: 'row',
      fields: [
        {
          name: 'status',
          label: t.status,
          type: 'select',
          required: true,
          defaultValue: 'pending',
          index: true,
          options: LINK_STATUSES.map((value) => ({ value, label: t.statuses[value] })),
          ...checker,
        },
        {
          name: 'reason',
          label: t.reason,
          type: 'select',
          options: LINK_REASONS.map((value) => ({ value, label: t.reasons[value] })),
          access: checker.access,
          admin: { readOnly: true, condition: (data) => Boolean(data?.reason) },
        },
        {
          name: 'httpStatus',
          label: t.httpStatus,
          type: 'number',
          access: checker.access,
          admin: { readOnly: true, condition: (data) => data?.httpStatus != null },
        },
      ],
    },
    {
      name: 'references',
      label: t.references,
      type: 'relationship',
      relationTo: 'references',
      hasMany: true,
      access: checker.access,
      admin: { readOnly: true, condition: (data) => Boolean(data?.references?.length) },
    },
    {
      name: 'articles',
      label: t.articles,
      type: 'relationship',
      relationTo: 'articles',
      hasMany: true,
      access: checker.access,
      admin: {
        readOnly: true,
        description: t.articlesHint,
        condition: (data) => Boolean(data?.articles?.length),
      },
    },
    {
      name: 'archiveUrl',
      label: t.archiveUrl,
      type: 'text',
      access: checker.access,
      admin: {
        readOnly: true,
        description: t.archiveUrlHint,
        components: { afterInput: [openLink('archiveUrl')] },
        condition: (data) => Boolean(data?.archiveUrl),
      },
    },
    {
      name: 'useArchive',
      label: t.useArchive,
      type: 'checkbox',
      defaultValue: false,
      access: { create: neverField },
      admin: {
        description: t.useArchiveHint,
        // Each copy is opened before it is approved.
        disableBulkEdit: true,
        condition: (data) =>
          Boolean(data?.status === 'broken' && data.archiveUrl && data.references?.length),
      },
    },
    {
      name: 'checkedAt',
      label: t.checkedAt,
      type: 'date',
      access: checker.access,
      admin: { ...dated, position: 'sidebar' },
    },
    {
      name: 'failingSince',
      label: t.failingSince,
      type: 'date',
      access: checker.access,
      admin: { ...dated, position: 'sidebar', condition: (data) => Boolean(data?.failingSince) },
    },
    {
      name: 'nextCheckAt',
      label: t.nextCheckAt,
      type: 'date',
      required: true,
      index: true,
      access: checker.access,
      admin: { ...dated, position: 'sidebar' },
    },
    {
      name: 'failures',
      type: 'number',
      defaultValue: 0,
      access: checker.access,
      admin: { hidden: true },
    },
  ],
}

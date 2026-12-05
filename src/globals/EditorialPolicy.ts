import {
  ValidationError,
  type Access,
  type GlobalBeforeChangeHook,
  type GlobalConfig,
} from 'payload'

import { relationId } from '@/access/roles'
import { verifiedStaff } from '@/access/tree'
import { ar } from '@/i18n/ar'

import { GROUP, notSuperAdmin, publicRead, superAdminOnly } from './shared'

/*
 * The editorial policy (`/السياسة-التحريرية`, P3-17; PLAN §3.7): canonical as HTML (the
 * rich text here), versioned, with an optional PDF for download.
 *
 * Every publication carries a version number and an effective date, and Payload keeps each
 * published version. Changing the text of a published policy needs a new version number,
 * so a version number always names one text. Readers see only the published version, never
 * a draft; staff with 2FA see drafts in the admin.
 */

export const POLICY_SLUG = 'editorial-policy' as const

const t = ar.sitePages.policy

/** Fields that make up the text of a version; any change to them needs a new number. */
const CONTENT = ['title', 'body', 'pdf', 'effectiveDate', 'changeSummary'] as const

const read: Access = async (args) =>
  (await verifiedStaff(args)) ? true : { _status: { equals: 'published' } }

const sameValue = (key: (typeof CONTENT)[number], a: unknown, b: unknown) =>
  key === 'pdf'
    ? relationId(a as number | null) === relationId(b as number | null)
    : JSON.stringify(a ?? null) === JSON.stringify(b ?? null)

const newVersionForNewText: GlobalBeforeChangeHook = async ({ data, req }) => {
  if (data._status !== 'published') return data
  const live = (await req.payload.findGlobal({
    slug: POLICY_SLUG,
    depth: 0,
    draft: false,
    overrideAccess: true,
    req,
  })) as unknown as Record<string, unknown>
  if (live?._status !== 'published') return data
  // A publish may carry only the status (a bare API call publishes the latest draft as is),
  // so what goes live is the request's fields over the latest draft.
  const latest = (await req.payload.findGlobal({
    slug: POLICY_SLUG,
    depth: 0,
    draft: true,
    overrideAccess: true,
    req,
  })) as unknown as Record<string, unknown>
  const next = (key: string) => (key in data ? data[key] : latest?.[key])
  if (live.versionLabel !== next('versionLabel')) return data
  if (CONTENT.every((key) => sameValue(key, live[key], next(key)))) return data
  throw new ValidationError({
    global: POLICY_SLUG,
    errors: [{ path: 'versionLabel', message: t.errors.sameVersion }],
    req,
  })
}

export const EditorialPolicy: GlobalConfig = {
  slug: POLICY_SLUG,
  label: t.label,
  admin: { group: GROUP, description: t.description, hidden: notSuperAdmin },
  access: { read, update: superAdminOnly, readVersions: superAdminOnly },
  custom: publicRead,
  versions: { drafts: true, max: 100 },
  hooks: { beforeChange: [newVersionForNewText] },
  fields: [
    { name: 'title', label: t.title, type: 'text', required: true, defaultValue: t.label },
    {
      type: 'row',
      fields: [
        {
          name: 'versionLabel',
          label: t.versionLabel,
          type: 'text',
          required: true,
          admin: { rtl: false, description: t.versionHint },
          validate: (value: unknown) =>
            value == null || value === '' || /^\d{1,3}(\.\d{1,3}){1,3}$/.test(String(value))
              ? true
              : t.errors.versionLabel,
        },
        {
          name: 'effectiveDate',
          label: t.effectiveDate,
          type: 'date',
          required: true,
          admin: { date: { pickerAppearance: 'dayOnly' } },
        },
      ],
    },
    { name: 'changeSummary', label: t.changeSummary, type: 'textarea' },
    { name: 'body', label: t.body, type: 'richText', required: true },
    {
      name: 'pdf',
      label: t.pdf,
      type: 'upload',
      relationTo: 'documents',
      admin: { description: t.pdfHint },
    },
  ],
}

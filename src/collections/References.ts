import type {
  Access,
  CollectionAfterReadHook,
  CollectionBeforeChangeHook,
  CollectionConfig,
  Field,
  FieldAccess,
  PayloadRequest,
  Validate,
} from 'payload'
import { ValidationError } from 'payload'

import { verifiedOrServer } from '@/access/tree'
import { activeUser, hasRole } from '@/access/roles'
import { referenceImportEndpoint } from '@/endpoints/referenceImport'
import { keepCited } from '@/hooks/keepCited'
import { ar } from '@/i18n/ar'
import { normalizeArabic } from '@/lib/arabicNormalize'
import { formatReference } from '@/lib/cite/apa'
import {
  CONTRIBUTOR_ROLES,
  type DetailField,
  leadName,
  normalizeDoi,
  normalizeIsbn,
  normalizeIssn,
  REFERENCE_LANGUAGES,
  REFERENCE_TYPES,
  type ReferenceInput,
  SOURCE_TIERS,
  type ReferenceType,
  toCsl,
  TYPE_DETAILS,
  TYPE_REQUIRED,
  URL_REQUIRED,
  validDate,
} from '@/lib/csl'
import type { Reference } from '@/payload-types'

/*
 * References (docs/PLAN.md §3.5, §7): the shared bibliography articles cite. Editors fill
 * structured fields; the hook derives the CSL-JSON item (`csl`) that citation-js formats
 * into footnotes, the bibliography and "Cite this article" (Chicago/APA/MLA/BibTeX/RIS).
 *
 * Bibliographic data is public. Any active staff member adds references while writing;
 * a reviewer may correct the ones they added, editors and the Super Admin any. Deleting is
 * theirs too, except for references an article cites.
 * Each reference carries its source tier (Doc 2 §5.1) and is rendered in the house style,
 * APA 7 adapted for Arabic (src/lib/cite/apa.ts). A DOI, BibTeX entry or RIS record pasted
 * into the new-reference form fills it (src/lib/cite/importReference.ts).
 */

const slug = 'references' as const
const t = ar.references
const errors = t.errors

const isManager = (user: Parameters<typeof hasRole>[0]) => hasRole(user, 'superAdmin', 'editor')

const create: Access = ({ req }) => Boolean(activeUser(req.user))
const manage: Access = ({ req }) => isManager(activeUser(req.user))
const managersOrOwn: Access = ({ req }) => {
  const user = activeUser(req.user)
  if (!user) return false
  if (isManager(user)) return true
  return { createdBy: { equals: user.id } }
}
/** Staff ids on public rows: 2FA-verified staff (or trusted server code) only. */
const staffOnly: FieldAccess = ({ req }) => verifiedOrServer({ req })
const never: FieldAccess = () => false
/** Derived fields have nothing to show until the reference is saved. */
const saved = (data: Partial<Reference>) => data?.id != null

const blank = (value: unknown): boolean =>
  value == null || (typeof value === 'string' && value.trim() === '')

type Sibling = Partial<ReferenceInput>
const typeOf = (data: Sibling | undefined): ReferenceType => data?.type ?? 'book'

/** Shown, and kept in the CSL item, only for the types that use it. */
const forTypes = (field: DetailField) => (data: Sibling) =>
  TYPE_DETAILS[typeOf(data)].includes(field)

const requiredFor =
  (field: DetailField): Validate =>
  (value, { siblingData }) =>
    TYPE_REQUIRED[typeOf(siblingData as Sibling)]?.includes(field) && blank(value)
      ? errors.required
      : true

const detail = (name: DetailField, extra: { description?: string } = {}): Field => ({
  name,
  label: t[name],
  type: 'text',
  validate: requiredFor(name),
  admin: {
    condition: forTypes(name),
    ...(extra.description ? { description: extra.description } : {}),
  },
})

const httpUrl = (value: unknown): boolean => {
  try {
    const url = new URL(String(value).trim())
    return url.protocol === 'https:' || url.protocol === 'http:'
  } catch {
    return false
  }
}

const validUrl: Validate = (value, { siblingData }) => {
  if (blank(value)) {
    return URL_REQUIRED.includes(typeOf(siblingData as Sibling)) ? errors.required : true
  }
  try {
    const url = new URL(String(value).trim())
    return url.protocol === 'https:' || url.protocol === 'http:' ? true : errors.url
  } catch {
    return errors.url
  }
}

const identifier =
  (normalize: (value: string) => string | null, message: string): Validate =>
  (value) =>
    blank(value) || normalize(String(value)) ? true : message

const fail = (req: PayloadRequest, path: string, message: string): never => {
  throw new ValidationError({ collection: slug, errors: [{ path, message }], req })
}

const deriveReference: CollectionBeforeChangeHook<Reference> = async ({
  data,
  operation,
  originalDoc,
  req,
}) => {
  const prev = operation === 'update' ? originalDoc : undefined
  const out: Partial<Reference> = { ...data }
  if (data.title !== undefined) out.title = (data.title ?? '').trim()

  if ('doi' in data) {
    if (blank(data.doi)) out.doi = null
    else {
      const doi = normalizeDoi(data.doi!)
      if (!doi) fail(req, 'doi', errors.doiInvalid)
      const { totalDocs } = await req.payload.count({
        collection: slug,
        where: {
          and: [{ doi: { equals: doi } }, ...(prev ? [{ id: { not_equals: prev.id } }] : [])],
        },
        overrideAccess: true,
        req,
      })
      if (totalDocs > 0) fail(req, 'doi', errors.doiTaken)
      out.doi = doi
    }
  }
  if ('isbn' in data) {
    out.isbn = blank(data.isbn)
      ? null
      : (normalizeIsbn(data.isbn!) ?? fail(req, 'isbn', errors.isbnInvalid))
  }
  if ('issn' in data) {
    out.issn = blank(data.issn)
      ? null
      : (normalizeIssn(data.issn!) ?? fail(req, 'issn', errors.issnInvalid))
  }
  // Stored as the URL parser writes them: quotes and spaces percent-encoded, so a link is
  // never more than an address wherever it is put in HTML.
  // Hooks run before field validation, so a malformed address is refused here.
  const link = (path: 'url' | 'archiveUrl', value: string | null | undefined) =>
    blank(value) ? null : httpUrl(value) ? new URL(value!.trim()).href : fail(req, path, errors.url)
  if ('url' in data) out.url = link('url', data.url)
  if ('archiveUrl' in data) out.archiveUrl = link('archiveUrl', data.archiveUrl)
  // What the link checker found was about the address before.
  if (prev && 'url' in out && (out.url ?? null) !== (prev.url ?? null)) out.urlDead = false

  const ref = { ...prev, ...out } as ReferenceInput
  const year = ref.year ?? null
  if (year != null && !validDate(year, ref.month, ref.day)) {
    fail(req, 'day', ref.month == null ? errors.dayWithoutMonth : errors.date)
  }

  const csl = toCsl(ref)
  out.csl = csl as Reference['csl']
  out.apa = formatReference({ ...csl, id: 'ref' }).text
  const lead = leadName(ref.contributors)
  const title = ref.title ?? ''
  const when = year != null ? String(year) : t.noDate
  out.label = lead ? `${lead}، ${when} — ${title}` : `${title}، ${when}`
  out.sortKey = normalizeArabic(`${lead ?? title} ${year ?? ''} ${title}`)

  if (operation === 'create') out.createdBy = activeUser(req.user)?.id ?? null
  return out
}

/** The CSL item carries the reference's id, as citation-js and citeproc expect. */
const withCslId: CollectionAfterReadHook<Reference> = ({ doc }) =>
  doc.csl && typeof doc.csl === 'object' && !Array.isArray(doc.csl)
    ? { ...doc, csl: { ...doc.csl, id: String(doc.id) } }
    : doc

export const References: CollectionConfig = {
  slug,
  labels: { singular: t.singular, plural: t.plural },
  admin: {
    useAsTitle: 'label',
    defaultColumns: ['label', 'type', 'tier', 'containerTitle', 'doi'],
    description: t.description,
    listSearchableFields: ['label', 'title', 'containerTitle', 'doi', 'isbn'],
  },
  defaultSort: 'sortKey',
  endpoints: [referenceImportEndpoint],
  access: {
    read: () => true,
    create,
    update: managersOrOwn,
    delete: manage,
  },
  // Public bibliography: anonymous reads stay outside payload-totp's 2FA wrapper. Writes keep it.
  custom: { totp: { disableAccessWrapper: { read: true } } },
  hooks: {
    beforeChange: [deriveReference],
    afterRead: [withCslId],
    beforeDelete: [keepCited((id) => ({ references: { in: [id] } }), ar.articles.cited.reference)],
  },
  fields: [
    {
      name: 'importer',
      type: 'ui',
      admin: {
        components: { Field: '/components/admin/references/ReferenceImport#ReferenceImport' },
        condition: (data) => data?.id == null,
      },
    },
    {
      type: 'row',
      fields: [
        {
          name: 'type',
          label: t.type,
          type: 'select',
          required: true,
          defaultValue: 'book',
          options: REFERENCE_TYPES.map((value) => ({ value, label: t.types[value] })),
        },
        {
          name: 'language',
          label: t.language,
          type: 'select',
          options: REFERENCE_LANGUAGES.map((value) => ({ value, label: t.languages[value] })),
        },
      ],
    },
    {
      // Required, but checked here rather than in the database: references saved before
      // tiers existed keep loading and are asked for one when next edited.
      name: 'tier',
      label: t.tier,
      type: 'radio',
      options: SOURCE_TIERS.map((value) => ({ value, label: t.tiers[value] })),
      validate: (value: unknown) => (blank(value) ? errors.tier : true),
      admin: { description: t.tierHint },
    },
    {
      name: 'title',
      label: t.title,
      type: 'text',
      required: true,
      admin: { description: t.titleHint },
    },
    {
      name: 'contributors',
      label: t.contributors,
      labels: { singular: t.contributor, plural: t.contributors },
      type: 'array',
      admin: { description: t.contributorsHint, initCollapsed: false },
      fields: [
        {
          type: 'row',
          fields: [
            {
              name: 'role',
              label: t.role,
              type: 'select',
              required: true,
              defaultValue: 'author',
              options: CONTRIBUTOR_ROLES.map((value) => ({ value, label: t.roles[value] })),
            },
            {
              name: 'kind',
              label: t.kind,
              type: 'radio',
              required: true,
              defaultValue: 'person',
              options: (['person', 'organization'] as const).map((value) => ({
                value,
                label: t.kinds[value],
              })),
              admin: { layout: 'horizontal' },
            },
          ],
        },
        {
          type: 'row',
          fields: [
            {
              name: 'family',
              label: t.family,
              type: 'text',
              validate: (value: unknown, { siblingData }: { siblingData: { kind?: string } }) =>
                siblingData?.kind !== 'organization' && blank(value)
                  ? errors.contributorName
                  : true,
              admin: {
                description: t.familyHint,
                condition: (_, sibling) => sibling?.kind !== 'organization',
              },
            },
            {
              name: 'given',
              label: t.given,
              type: 'text',
              admin: { condition: (_, sibling) => sibling?.kind !== 'organization' },
            },
            {
              name: 'name',
              label: t.name,
              type: 'text',
              validate: (value: unknown, { siblingData }: { siblingData: { kind?: string } }) =>
                siblingData?.kind === 'organization' && blank(value)
                  ? errors.contributorName
                  : true,
              admin: { condition: (_, sibling) => sibling?.kind === 'organization' },
            },
          ],
        },
      ],
    },
    {
      type: 'row',
      fields: [
        {
          name: 'year',
          label: t.year,
          type: 'number',
          min: 1,
          admin: { description: t.yearHint },
          validate: (value: unknown) =>
            value == null ||
            (Number.isInteger(value) && (value as number) <= new Date().getUTCFullYear() + 1)
              ? true
              : errors.date,
        },
        { name: 'month', label: t.month, type: 'number', min: 1, max: 12 },
        { name: 'day', label: t.day, type: 'number', min: 1, max: 31 },
      ],
    },
    {
      type: 'collapsible',
      label: t.details,
      fields: [
        detail('containerTitle', { description: t.containerTitleHint }),
        { type: 'row', fields: [detail('collectionTitle'), detail('collectionNumber')] },
        {
          type: 'row',
          fields: [detail('publisher', { description: t.publisherHint }), detail('publisherPlace')],
        },
        {
          type: 'row',
          fields: [detail('edition'), detail('volume'), detail('issue'), detail('number')],
        },
        {
          type: 'row',
          fields: [detail('page', { description: t.pageHint }), detail('numberOfPages')],
        },
        detail('genre', { description: t.genreHint }),
        {
          type: 'row',
          fields: [detail('archive', { description: t.archiveHint }), detail('archiveLocation')],
        },
      ],
    },
    {
      type: 'collapsible',
      label: t.identifiers,
      fields: [
        {
          name: 'doi',
          label: t.doi,
          type: 'text',
          unique: true,
          validate: identifier(normalizeDoi, errors.doiInvalid),
          admin: { description: t.doiHint },
        },
        {
          type: 'row',
          fields: [
            {
              name: 'isbn',
              label: t.isbn,
              type: 'text',
              validate: identifier(normalizeIsbn, errors.isbnInvalid),
            },
            {
              name: 'issn',
              label: t.issn,
              type: 'text',
              validate: identifier(normalizeIssn, errors.issnInvalid),
            },
          ],
        },
        {
          type: 'row',
          fields: [
            { name: 'url', label: t.url, type: 'text', validate: validUrl },
            {
              name: 'accessed',
              label: t.accessed,
              type: 'date',
              // Web pages change: their access date is part of the citation (Doc 2 §5.2).
              validate: (value: unknown, { siblingData }: { siblingData: Sibling }) =>
                typeOf(siblingData) === 'webpage' && !blank(siblingData?.url) && blank(value)
                  ? errors.accessed
                  : true,
              admin: {
                description: t.accessedHint,
                date: { pickerAppearance: 'dayOnly' },
                condition: (data) => !blank(data?.url),
              },
            },
          ],
        },
        {
          name: 'archiveUrl',
          label: t.archiveUrl,
          type: 'text',
          validate: (value: unknown) => blank(value) || httpUrl(value) || errors.url,
          admin: {
            description: t.archiveUrlHint,
            condition: (data) => !blank(data?.url),
          },
        },
        {
          // Set by the nightly link check (src/links/check.ts).
          name: 'urlDead',
          label: t.urlDead,
          type: 'checkbox',
          defaultValue: false,
          access: { create: never, update: never },
          admin: {
            readOnly: true,
            description: t.urlDeadHint,
            condition: (data) => Boolean(data?.urlDead),
          },
        },
      ],
    },
    { name: 'note', label: t.note, type: 'textarea', admin: { description: t.noteHint } },
    // Derived by the hook.
    {
      name: 'label',
      label: t.label,
      type: 'text',
      access: { create: never, update: never },
      admin: { position: 'sidebar', readOnly: true, condition: saved },
    },
    {
      name: 'apa',
      label: t.apa,
      type: 'textarea',
      access: { create: never, update: never },
      admin: { position: 'sidebar', readOnly: true, description: t.apaHint, condition: saved },
    },
    {
      name: 'csl',
      label: t.csl,
      type: 'json',
      access: { create: never, update: never },
      admin: { position: 'sidebar', readOnly: true, description: t.cslHint, condition: saved },
    },
    {
      name: 'sortKey',
      type: 'text',
      index: true,
      access: { create: never, update: never },
      admin: { hidden: true },
    },
    {
      name: 'createdBy',
      label: t.createdBy,
      type: 'relationship',
      relationTo: 'users',
      index: true,
      access: { create: never, update: never, read: staffOnly },
      admin: { position: 'sidebar', readOnly: true, condition: saved },
    },
  ],
}

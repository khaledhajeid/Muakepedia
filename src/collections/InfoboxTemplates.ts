import {
  APIError,
  type CollectionBeforeChangeHook,
  type CollectionBeforeDeleteHook,
  type CollectionConfig,
  ValidationError,
} from 'payload'

import { verifiedStaff } from '@/access/tree'
import { notSuperAdmin, superAdminOnly } from '@/globals/shared'
import { articlesUsing } from '@/hooks/keepCited'
import { ar } from '@/i18n/ar'
import { AUTHORITIES } from '@/lexical/authorities'
import {
  checkTemplateFields,
  FIELD_HINT_MAX_CHARS,
  FIELD_LABEL_MAX_CHARS,
  INFOBOX_KINDS,
  type InfoboxFieldSpec,
  TEMPLATE_MAX_FIELDS,
  TEMPLATE_NAME_MAX_CHARS,
} from '@/lib/infobox'

/*
 * Infobox templates (P2-08, src/lib/infobox.ts): which lines the card beside an article holds,
 * per kind of subject. The Super Admin configures them; every verified staff member reads them,
 * since the article form lists a template's rows. A classification node names one, and the
 * articles placed under it take it. A template in use by a node or an article is kept.
 */

const t = ar.infoboxes
export const INFOBOX_TEMPLATES = 'infobox-templates'

const checkFields: CollectionBeforeChangeHook = ({ data, req }) => {
  const fields = (data.fields ?? []) as Partial<InfoboxFieldSpec>[]
  const errors = checkTemplateFields(fields).map(({ index, field, error }) => ({
    path: `fields.${index}.${field}`,
    message: t.errors[error],
  }))
  if (errors.length) throw new ValidationError({ collection: INFOBOX_TEMPLATES, errors, req })
  // An identifier row keeps its authority only; other kinds drop a stale one.
  data.fields = fields.map((f) => ({
    ...f,
    authority: f.kind === 'authority' ? f.authority : null,
  }))
  return data
}

const keepUsed: CollectionBeforeDeleteHook = async ({ id, req }) => {
  const nodes = await req.payload.count({
    collection: 'classification-nodes',
    where: { infoboxTemplate: { equals: id } },
    overrideAccess: true,
    req,
  })
  if (nodes.totalDocs > 0 || (await articlesUsing(req, { infoboxTemplate: { equals: id } }))) {
    throw new APIError(ar.articles.cited.infoboxTemplate, 400, null, true)
  }
}

export const InfoboxTemplates: CollectionConfig = {
  slug: INFOBOX_TEMPLATES,
  labels: { singular: t.singular, plural: t.plural },
  admin: {
    useAsTitle: 'name',
    defaultColumns: ['name', 'updatedAt'],
    description: t.description,
    hidden: notSuperAdmin,
  },
  access: {
    read: verifiedStaff,
    create: superAdminOnly,
    update: superAdminOnly,
    delete: superAdminOnly,
  },
  hooks: { beforeChange: [checkFields], beforeDelete: [keepUsed] },
  fields: [
    {
      name: 'name',
      label: t.name,
      type: 'text',
      required: true,
      unique: true,
      maxLength: TEMPLATE_NAME_MAX_CHARS,
      admin: { description: t.nameHint },
    },
    { name: 'description', label: t.templateDescription, type: 'textarea', maxLength: 500 },
    {
      name: 'fields',
      label: t.fields,
      labels: { singular: t.field, plural: t.fields },
      type: 'array',
      required: true,
      minRows: 1,
      maxRows: TEMPLATE_MAX_FIELDS,
      admin: {
        components: { RowLabel: '/components/admin/infobox/TemplateRowLabel#TemplateRowLabel' },
      },
      fields: [
        {
          type: 'row',
          fields: [
            {
              name: 'label',
              label: t.label,
              type: 'text',
              required: true,
              maxLength: FIELD_LABEL_MAX_CHARS,
            },
            {
              name: 'key',
              label: t.key,
              type: 'text',
              required: true,
              admin: { description: t.keyHint, className: 'mk-ltr-source' },
            },
          ],
        },
        {
          type: 'row',
          fields: [
            {
              name: 'kind',
              label: t.kind,
              type: 'select',
              required: true,
              defaultValue: 'text',
              options: INFOBOX_KINDS.map((value) => ({ value, label: t.kinds[value] })),
            },
            {
              name: 'authority',
              label: t.authority,
              type: 'select',
              options: AUTHORITIES.map((value) => ({
                value,
                label: ar.editor.authority.authorities[value],
              })),
              admin: { condition: (_, sibling) => sibling?.kind === 'authority' },
            },
          ],
        },
        { name: 'required', label: t.required, type: 'checkbox', defaultValue: false },
        { name: 'hint', label: t.hint, type: 'text', maxLength: FIELD_HINT_MAX_CHARS },
      ],
    },
  ],
}

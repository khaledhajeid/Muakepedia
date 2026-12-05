'use client'

import { Button, useForm, useFormFields } from '@payloadcms/ui'
import type { UIFieldClientComponent } from 'payload'

import { ar } from '@/i18n/ar'

import { useInfoboxTemplate } from './useInfoboxTemplate'

const t = ar.articles

/**
 * Below the infobox rows: adds an empty row for every template property not there yet, in the
 * template's order, so the editor only types values.
 */
export const InfoboxFill: UIFieldClientComponent = ({ path, schemaPath }) => {
  const { addFieldRow } = useForm()
  const template = useInfoboxTemplate()
  const arrayPath = path.replace(/infoboxFill$/, 'infobox')
  const arraySchemaPath = (schemaPath ?? path).replace(/infoboxFill$/, 'infobox')
  // Joined into one string so the button re-renders only when the rows' keys change.
  const joined = useFormFields(([fields]) => {
    const count = Number(fields[arrayPath]?.value ?? 0)
    return Array.from({ length: count }, (_, i) =>
      String(fields[`${arrayPath}.${i}.key`]?.value ?? ''),
    ).join('\n')
  })
  const rows = joined ? joined.split('\n') : []
  if (!template) return null
  const missing = template.fields.filter((f) => !rows.includes(f.key))
  if (!missing.length) return <p className="mk-infobox-fill__done">{t.infoboxFilled}</p>

  return (
    <div className="mk-infobox-fill">
      <Button
        buttonStyle="secondary"
        icon="plus"
        iconPosition="left"
        onClick={() => {
          missing.forEach((f, i) =>
            addFieldRow({
              path: arrayPath,
              schemaPath: arraySchemaPath,
              rowIndex: rows.length + i,
              subFieldState: {
                key: { initialValue: f.key, value: f.key, valid: true },
              },
            }),
          )
        }}
        size="small"
      >
        {t.infoboxFill}
      </Button>
    </div>
  )
}

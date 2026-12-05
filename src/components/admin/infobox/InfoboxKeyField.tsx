'use client'

import { FieldDescription, SelectInput, useField } from '@payloadcms/ui'
import type { TextFieldClientComponent } from 'payload'

import { ar } from '@/i18n/ar'
import { AUTHORITY_SPECS, isAuthority } from '@/lexical/authorities'

import { useInfoboxTemplate } from './useInfoboxTemplate'

const t = ar.articles
const hints = ar.infoboxes.valueHints

/**
 * An infobox row's property: one of the template's rows, by its label. Below it, what the
 * value should look like for that row's kind and the template's own hint for it.
 */
export const InfoboxKeyField: TextFieldClientComponent = ({ path, field }) => {
  const { value, setValue, showError, errorMessage } = useField<string>({ path })
  const template = useInfoboxTemplate()
  const fields = template?.fields ?? []
  const spec = fields.find((f) => f.key === value)
  const options = fields.map((f) => ({ value: f.key, label: f.label }))
  // A key the template no longer has stays visible, so the editor sees what to remove.
  if (value && !spec) options.push({ value, label: value })

  let hint = ''
  if (spec) {
    const kindHint =
      spec.kind === 'authority'
        ? hints.authority(isAuthority(spec.authority) ? AUTHORITY_SPECS[spec.authority].name : '')
        : hints[spec.kind]
    hint = [kindHint, spec.hint].filter(Boolean).join(' ')
  } else if (template === null) hint = t.infoboxNoTemplate

  return (
    <div className="field-type mk-infobox-key">
      <SelectInput
        Error={showError ? <div className="field-error">{errorMessage}</div> : undefined}
        isClearable={false}
        label={field.label}
        name={field.name}
        onChange={(option) => {
          const next = option && !Array.isArray(option) ? option.value : null
          setValue(typeof next === 'string' ? next : null)
        }}
        options={options}
        path={path}
        placeholder={t.infoboxChoose}
        readOnly={!template}
        required
        showError={showError}
        value={value ?? undefined}
      />
      {hint ? <FieldDescription description={hint} path={path} /> : null}
    </div>
  )
}

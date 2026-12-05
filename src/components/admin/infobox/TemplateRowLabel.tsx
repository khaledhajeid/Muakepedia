'use client'

import { useRowLabel } from '@payloadcms/ui'

import { ar } from '@/i18n/ar'
import { isInfoboxKind } from '@/lib/infobox'

const t = ar.infoboxes

/** A template row: its label, then its kind, starred when required. */
export const TemplateRowLabel = () => {
  const { data, rowNumber } = useRowLabel<{ label?: string; kind?: string; required?: boolean }>()
  const name = data?.label?.trim() || `${t.field} ${(rowNumber ?? 0) + 1}`
  const kind = isInfoboxKind(data?.kind) ? t.kinds[data.kind] : ''
  return (
    <span>
      {name}
      {kind ? <span className="mk-row-meta"> · {kind}</span> : null}
      {data?.required ? <span className="mk-row-meta"> · {t.required}</span> : null}
    </span>
  )
}

'use client'

import { Link, useConfig, useFormFields } from '@payloadcms/ui'

import { ar } from '@/i18n/ar'

/** On an audit entry: a link to the document it records, while that document still exists. */
export function AuditDocLink() {
  const entity = useFormFields(([fields]) => fields.entity?.value)
  const docId = useFormFields(([fields]) => fields.docId?.value)
  const action = useFormFields(([fields]) => fields.action?.value)
  const {
    config: {
      collections,
      globals,
      routes: { admin },
    },
  } = useConfig()

  if (action === 'delete') return null
  let href: string
  if (globals.some((g) => g.slug === entity)) {
    href = `${admin}/globals/${encodeURIComponent(String(entity))}`
  } else if (collections.some((c) => c.slug === entity) && typeof docId === 'string' && docId) {
    href = `${admin}/collections/${encodeURIComponent(String(entity))}/${encodeURIComponent(docId)}`
  } else {
    return null
  }
  return (
    <div className="field-type">
      <Link href={href}>{ar.audit.open}</Link>
    </div>
  )
}

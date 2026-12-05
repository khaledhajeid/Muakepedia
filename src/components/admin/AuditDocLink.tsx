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
      routes: { admin },
    },
  } = useConfig()

  const known = collections.some((c) => c.slug === entity)
  if (!known || typeof docId !== 'string' || !docId || action === 'delete') return null

  const href = `${admin}/collections/${encodeURIComponent(String(entity))}/${encodeURIComponent(docId)}`
  return (
    <div className="field-type">
      <Link href={href}>{ar.audit.open}</Link>
    </div>
  )
}

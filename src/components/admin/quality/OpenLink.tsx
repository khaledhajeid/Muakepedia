'use client'

import { useFormFields } from '@payloadcms/ui'

import { ar } from '@/i18n/ar'

/** Opens the address in a read-only field, which can't be clicked itself. */
export const OpenLink = ({ name }: { name: string }) => {
  const url = useFormFields(([fields]) => fields[name]?.value)
  if (typeof url !== 'string' || !/^https?:\/\//.test(url)) return null
  return (
    <a className="mk-open-link" href={url} target="_blank" rel="noopener noreferrer">
      {ar.linkChecks.open}
    </a>
  )
}

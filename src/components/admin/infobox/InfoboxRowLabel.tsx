'use client'

import { useRowLabel } from '@payloadcms/ui'

import { ar } from '@/i18n/ar'

import { useInfoboxTemplate } from './useInfoboxTemplate'

/** An infobox row, labelled by its property's name in the template. */
export const InfoboxRowLabel = () => {
  const { data, rowNumber } = useRowLabel<{ key?: string }>()
  const template = useInfoboxTemplate()
  const label = template?.fields.find((f) => f.key === data?.key)?.label
  return <span>{label ?? `${ar.articles.infoboxRow} ${(rowNumber ?? 0) + 1}`}</span>
}

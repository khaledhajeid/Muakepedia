'use client'

import { useRowLabel } from '@payloadcms/ui'

import { isChecked, SAMPLE_CHECKS, type SampleRow } from '@/editorial/sampleChecks'
import { ar } from '@/i18n/ar'

const t = ar.qualitySamples.rowState

/** A folded row of the quarterly sample: what was drawn, and whether it has been checked. */
export const SampleRowLabel = () => {
  const { data } = useRowLabel<SampleRow & { code?: string; title?: string }>()
  const state = !isChecked(data ?? {})
    ? 'open'
    : SAMPLE_CHECKS.some((c) => data[c] === 'issue')
      ? 'issue'
      : 'ok'
  return (
    <span>
      {data?.title} · <bdi dir="ltr">{data?.code}</bdi> · {t[state]}
    </span>
  )
}

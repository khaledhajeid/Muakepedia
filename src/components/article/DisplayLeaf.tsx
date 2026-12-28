'use client'

import { useSyncExternalStore } from 'react'

import {
  CONTRASTS,
  type Contrast,
  currentContrast,
  currentTextSize,
  setContrast,
  setTextSize,
  subscribeReading,
  TEXT_SIZES,
  type TextSize,
} from '@/components/site/reading'
import { ar } from '@/i18n/site'

import { Leaf } from './Leaf'

const t = ar.articleActions

function Choice<V extends string>({
  legend,
  name,
  values,
  labels,
  value,
  onChange,
  sample,
}: {
  legend: string
  name: string
  values: readonly V[]
  labels: Record<V, string>
  value: V
  onChange: (v: V) => void
  sample?: boolean
}) {
  return (
    <fieldset className="mk-display__set">
      <legend>{legend}</legend>
      <div className="mk-display__options">
        {values.map((v) => (
          <label key={v} className="mk-display__option" data-value={sample ? v : undefined}>
            <input
              type="radio"
              name={name}
              value={v}
              checked={value === v}
              onChange={() => onChange(v)}
            />
            <span>{labels[v]}</span>
          </label>
        ))}
      </div>
    </fieldset>
  )
}

/**
 * The display leaf (P3-11): text size and contrast. A choice applies at once, to the page
 * beneath and to every later page, and is kept in this browser (components/site/reading.ts).
 */
export function DisplayLeaf({ open, onClose }: { open: boolean; onClose: () => void }) {
  const size = useSyncExternalStore<TextSize>(subscribeReading, currentTextSize, () => 'normal')
  const contrast = useSyncExternalStore<Contrast>(subscribeReading, currentContrast, () => 'normal')

  return (
    <Leaf open={open} onClose={onClose} title={t.displayTitle}>
      <Choice
        legend={t.textSize}
        name="mk-text-size"
        values={TEXT_SIZES}
        labels={t.textSizes}
        value={size}
        onChange={setTextSize}
        sample
      />
      <Choice
        legend={t.contrast}
        name="mk-contrast"
        values={CONTRASTS}
        labels={t.contrasts}
        value={contrast}
        onChange={setContrast}
      />
      <p className="mk-display__note">{t.displayNote}</p>
    </Leaf>
  )
}

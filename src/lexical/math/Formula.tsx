'use client'

import 'katex/dist/katex.min.css'

import { useMemo } from 'react'

import { ar } from '../../i18n/ar'
import { type Notation, renderFormula } from '../math'

const errors = ar.editor.formula.errors

/** Why a formula can't be shown, in Arabic, with KaTeX's own detail when it has one. */
export const formulaMessage = (value: unknown, notation: Notation, display: boolean) => {
  const result = renderFormula(value, { notation, display })
  if (result.ok) return null
  return result.reason === 'invalid' && result.detail
    ? `${errors.invalid} (${result.detail})`
    : errors[result.reason]
}

/**
 * A formula rendered by KaTeX, always left-to-right inside the Arabic text. The HTML comes from
 * KaTeX with `trust: false` (src/lexical/math.ts), which escapes the source and refuses links,
 * classes, styles and images, so it is safe to insert. Renders nothing when the source fails;
 * callers show `formulaMessage` instead.
 */
export function Formula({
  value,
  notation,
  display = false,
}: {
  value: unknown
  notation: Notation
  display?: boolean
}) {
  const result = useMemo(
    () => renderFormula(value, { notation, display }),
    [value, notation, display],
  )
  if (!result.ok) return null
  const Tag = display ? 'div' : 'span'
  return (
    <Tag
      className={display ? 'mk-formula mk-formula--display' : 'mk-formula'}
      dir="ltr"
      // KaTeX output with trust: false (see above).
      dangerouslySetInnerHTML={{ __html: result.html }}
    />
  )
}

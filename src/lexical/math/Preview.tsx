'use client'

import { useFormFields } from '@payloadcms/ui'

import { ar } from '../../i18n/ar'
import { isNotation, type Notation } from '../math'
import { Formula, formulaMessage } from './Formula'

const t = ar.editor.formula

type Props = {
  path?: string
  /** The sibling field holding the source. */
  source: string
  /** A fixed notation, or the sibling field that chooses it. */
  notation?: Notation
  notationField?: string
  display?: boolean
}

/** The live rendering of a formula under its source field, or why it can't be rendered yet. */
export const FormulaField = ({ path = '', source, notation, notationField, display }: Props) => {
  const parent = path.includes('.') ? path.slice(0, path.lastIndexOf('.') + 1) : ''
  const value = useFormFields(([f]) => f[parent + source]?.value)
  const chosen = useFormFields(([f]) => (notationField ? f[parent + notationField]?.value : null))
  const kind: Notation = notation ?? (isNotation(chosen) ? chosen : 'math')
  const empty = typeof value !== 'string' || !value.trim()
  const message = empty ? null : formulaMessage(value, kind, Boolean(display))

  return (
    <div className="field-type mk-formula-preview">
      <span className="mk-formula-preview__label">{t.preview}</span>
      <div className="mk-formula-preview__body" aria-live="polite">
        {empty ? (
          <span className="mk-formula-preview__muted">{t.emptyPreview}</span>
        ) : message ? (
          <span className="mk-formula-preview__error">{message}</span>
        ) : (
          <Formula value={value} notation={kind} display={display} />
        )}
      </div>
    </div>
  )
}

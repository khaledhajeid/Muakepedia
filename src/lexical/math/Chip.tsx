'use client'

import { useInlineBlockComponentContext } from '@payloadcms/richtext-lexical/client'
import { useLexicalEditable } from '@payloadcms/richtext-lexical/lexical/react/useLexicalEditable'
import { useFormFields } from '@payloadcms/ui'

import { ar } from '../../i18n/ar'
import type { Notation } from '../math'
import { Formula, formulaMessage } from './Formula'

const t = ar.editor.formula

/**
 * An inline formula (math or chemistry) in the body: the rendered formula itself, so the text
 * reads as it will be published; then Payload's edit and remove buttons. A formula that can't
 * be rendered shows its source and why.
 */
function FormulaChip({ notation, field }: { notation: Notation; field: string }) {
  const { EditButton, InlineBlockContainer, RemoveButton } = useInlineBlockComponentContext()
  const editable = useLexicalEditable()
  const value = useFormFields(([f]) => f[field]?.value)
  const source = typeof value === 'string' ? value.trim() : ''
  const message = source ? formulaMessage(source, notation, false) : null
  if (!InlineBlockContainer) return null

  return (
    <InlineBlockContainer>
      {!source ? (
        <span className="mk-formula-chip mk-formula-chip--muted">{t.emptyPreview}</span>
      ) : message ? (
        <span className="mk-formula-chip mk-formula-chip--error" dir="ltr" title={message}>
          {source}
        </span>
      ) : (
        <span className="mk-formula-chip" title={source}>
          <Formula value={source} notation={notation} />
        </span>
      )}
      {editable && EditButton && RemoveButton ? (
        <div className="LexicalEditorTheme__inlineBlock__actions">
          <EditButton />
          <RemoveButton />
        </div>
      ) : null}
    </InlineBlockContainer>
  )
}

export const MathChip = () => <FormulaChip notation="math" field="tex" />
export const ChemChip = () => <FormulaChip notation="chem" field="formula" />

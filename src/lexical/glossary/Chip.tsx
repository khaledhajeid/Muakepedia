'use client'

import { useInlineBlockComponentContext } from '@payloadcms/richtext-lexical/client'
import { useLexicalEditable } from '@payloadcms/richtext-lexical/lexical/react/useLexicalEditable'
import { useFormFields } from '@payloadcms/ui'

import { ar } from '../../i18n/ar'

const t = ar.editor.glossaryTerm

/**
 * A linked term in the body, as readers will see it: the words, marked as a term of the
 * term base; then Payload's edit and remove buttons.
 */
export const GlossaryTermChip = () => {
  const { EditButton, InlineBlockContainer, RemoveButton } = useInlineBlockComponentContext()
  const editable = useLexicalEditable()
  const { text, concept } = useFormFields(([f]) => ({
    text: f.text?.value,
    concept: f.concept?.value,
  }))
  const typed = typeof text === 'string' ? text.trim() : ''
  if (!InlineBlockContainer) return null

  return (
    <InlineBlockContainer>
      <span
        className={typed && concept != null ? 'mk-term' : 'mk-term mk-term--muted'}
        title={t.conceptHint}
      >
        {typed || t.emptyPreview}
      </span>
      {editable && EditButton && RemoveButton ? (
        <div className="LexicalEditorTheme__inlineBlock__actions">
          <EditButton />
          <RemoveButton />
        </div>
      ) : null}
    </InlineBlockContainer>
  )
}

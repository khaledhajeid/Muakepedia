'use client'

import { useBlockComponentContext } from '@payloadcms/richtext-lexical/client'
import { useLexicalEditable } from '@payloadcms/richtext-lexical/lexical/react/useLexicalEditable'
import { RenderFields, useFormFields } from '@payloadcms/ui'

import { ar } from '../../i18n/ar'
import { isNotation } from '../math'

const t = ar.editor.equation

/**
 * An equation on its own line: its kind in the block's header, then the kind, the source and
 * the live rendering, edited in place (like figures and tables, see figure/Preview.tsx).
 */
export const EquationPreview = () => {
  const { BlockCollapsible, formSchema } = useBlockComponentContext()
  const editable = useLexicalEditable()
  const notation = useFormFields(([f]) => f.notation?.value)

  return (
    <BlockCollapsible
      Label={
        <span className="mk-equation__label">
          {t.label[isNotation(notation) ? notation : 'math']}
        </span>
      }
      className="mk-equation"
      editButton={false}
    >
      <div className="mk-equation__fields">
        <RenderFields
          fields={formSchema}
          forceRender
          parentIndexPath=""
          parentPath=""
          parentSchemaPath=""
          permissions
          readOnly={!editable}
        />
      </div>
    </BlockCollapsible>
  )
}

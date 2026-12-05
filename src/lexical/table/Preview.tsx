'use client'

import { useBlockComponentContext } from '@payloadcms/richtext-lexical/client'
import { useLexicalEditable } from '@payloadcms/richtext-lexical/lexical/react/useLexicalEditable'
import { RenderFields, useFormFields } from '@payloadcms/ui'

import { ar } from '../../i18n/ar'
import { TABLE_BLOCK } from '../tables'
import { useBlockNumber } from '../useBlockNumber'

const t = ar.editor.table

/**
 * A table in the body: "الجدول N" and its title in the block's header, then the title, the
 * grid and the source line, edited in place. Like figures, its fields sit in the block rather
 * than in Payload's drawer (see figure/Preview.tsx), and the grid is itself the preview.
 */
export const TablePreview = () => {
  const { BlockCollapsible, formSchema, nodeKey } = useBlockComponentContext()
  const editable = useLexicalEditable()
  const number = useBlockNumber(nodeKey, TABLE_BLOCK)
  const title = useFormFields(([f]) => f.title?.value)
  const text = typeof title === 'string' ? title.trim() : ''

  const label = (
    <div className="mk-table__label">
      <span className="mk-table__number">
        {t.number} {number || '•'}
      </span>
      <span className={text ? 'mk-table__title' : 'mk-table__title mk-table__muted'}>
        {text || t.noTitle}
      </span>
    </div>
  )

  return (
    <BlockCollapsible Label={label} className="mk-table" editButton={false}>
      <div className="mk-table__fields">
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

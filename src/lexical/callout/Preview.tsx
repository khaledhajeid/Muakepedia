'use client'

import { useBlockComponentContext } from '@payloadcms/richtext-lexical/client'
import { useLexicalEditable } from '@payloadcms/richtext-lexical/lexical/react/useLexicalEditable'
import { RenderFields, useFormFields } from '@payloadcms/ui'

import { ar } from '../../i18n/ar'
import { isCalloutKind } from '../callouts'

const t = ar.editor.callout

/**
 * A callout in the body: its kind and title in the block's header, tinted by kind, then the
 * kind, title and text edited in place (like figures and tables, see figure/Preview.tsx).
 */
export const CalloutPreview = () => {
  const { BlockCollapsible, formSchema } = useBlockComponentContext()
  const editable = useLexicalEditable()
  const { kind, title } = useFormFields(([f]) => ({
    kind: f.kind?.value,
    title: f.title?.value,
  }))
  const current = isCalloutKind(kind) ? kind : 'note'
  const text = typeof title === 'string' ? title.trim() : ''

  return (
    <BlockCollapsible
      Label={
        <span className="mk-callout__label">
          <span className="mk-callout__kind">{t.kinds[current]}</span>
          {text ? <span className="mk-callout__title">{text}</span> : null}
        </span>
      }
      className={`mk-callout mk-callout--${current}`}
      editButton={false}
    >
      <div className="mk-callout__fields">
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

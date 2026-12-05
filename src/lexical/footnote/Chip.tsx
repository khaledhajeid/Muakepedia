'use client'

import {
  InlineBlockNode,
  useInlineBlockComponentContext,
} from '@payloadcms/richtext-lexical/client'
import { $getRoot, $isElementNode, type LexicalNode } from '@payloadcms/richtext-lexical/lexical'
import { useLexicalComposerContext } from '@payloadcms/richtext-lexical/lexical/react/LexicalComposerContext'
import { useLexicalEditable } from '@payloadcms/richtext-lexical/lexical/react/useLexicalEditable'
import { useFormFields } from '@payloadcms/ui'
import { useEffect, useState } from 'react'

import { ar } from '../../i18n/ar'
import { FOOTNOTE_BLOCK, plainText } from '../footnotes'

const t = ar.editor.footnote
const PREVIEW_CHARS = 48

/** Position (from 1) of the footnote with this key among the body's footnotes. */
function $footnoteNumber(key: string): number {
  let count = 0
  let found = 0
  const walk = (node: LexicalNode) => {
    if (found) return
    if (node instanceof InlineBlockNode && node.getFields().blockType === FOOTNOTE_BLOCK) {
      count += 1
      if (node.getKey() === key) found = count
      return
    }
    if ($isElementNode(node)) node.getChildren().forEach(walk)
  }
  walk($getRoot())
  return found
}

/**
 * The footnote chip in the body: its number, which follows the text as notes are added,
 * removed or moved, and the start of its text, so editors see which note it is; then
 * Payload's edit and remove buttons.
 */
export const FootnoteChip = () => {
  const { EditButton, InlineBlockContainer, nodeKey, RemoveButton } =
    useInlineBlockComponentContext()
  const [editor] = useLexicalComposerContext()
  const editable = useLexicalEditable()
  const note = useFormFields(([fields]) => fields.note?.value)
  const [number, setNumber] = useState(0)

  useEffect(() => {
    if (!nodeKey) return
    const update = () => setNumber(editor.getEditorState().read(() => $footnoteNumber(nodeKey)))
    update()
    // Numbers change only when a note is added, removed or moved (moves are remove + create).
    return editor.registerMutationListener(InlineBlockNode, update, { skipInitialization: true })
  }, [editor, nodeKey])

  const text = plainText(note)
  const preview = text.length > PREVIEW_CHARS ? `${text.slice(0, PREVIEW_CHARS)}…` : text
  if (!InlineBlockContainer) return null

  return (
    <InlineBlockContainer>
      <span className="mk-footnote" title={text || undefined}>
        <sup className="mk-footnote__number">{number || '•'}</sup>
        <span className="mk-footnote__text">{preview || t.emptyPreview}</span>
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

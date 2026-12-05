'use client'

import { BlockNode } from '@payloadcms/richtext-lexical/client'
import { $getRoot, $isElementNode, type LexicalNode } from '@payloadcms/richtext-lexical/lexical'
import { useLexicalComposerContext } from '@payloadcms/richtext-lexical/lexical/react/LexicalComposerContext'
import { useEffect, useState } from 'react'

/** Position (from 1) of the block with this key among the body's blocks of this type. */
function $blockNumber(key: string, blockType: string): number {
  let count = 0
  let found = 0
  const walk = (node: LexicalNode) => {
    if (found) return
    if (node instanceof BlockNode && node.getFields().blockType === blockType) {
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
 * The number of a numbered block (figure, table) in the editor: its position among the body's
 * blocks of the same type, kept up to date as blocks are added, removed or moved. 0 until known.
 */
export function useBlockNumber(nodeKey: string | undefined, blockType: string): number {
  const [editor] = useLexicalComposerContext()
  const [number, setNumber] = useState(0)
  useEffect(() => {
    if (!nodeKey) return
    const update = () =>
      setNumber(editor.getEditorState().read(() => $blockNumber(nodeKey, blockType)))
    update()
    return editor.registerMutationListener(BlockNode, update, { skipInitialization: true })
  }, [editor, nodeKey, blockType])
  return number
}

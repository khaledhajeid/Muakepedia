'use client'

import type { PluginComponent } from '@payloadcms/richtext-lexical'
import { COMMAND_PRIORITY_HIGH, PASTE_COMMAND } from '@payloadcms/richtext-lexical/lexical'
import { useLexicalComposerContext } from '@payloadcms/richtext-lexical/lexical/react/LexicalComposerContext'
import { useEffect } from 'react'

import { cleanPastedHTML } from '../pasteCleanup'

/** Pastes this plugin has already cleaned, so the re-dispatched event goes straight through. */
const cleaned = new WeakSet<ClipboardEvent>()

/**
 * Runs before the editor's own paste handling: swaps the clipboard's HTML for a cleaned copy
 * (src/lexical/pasteCleanup.ts) and hands that to the normal paste, so insertion, selection
 * and undo behave exactly as for any paste. Copies from this editor itself (Lexical's own
 * clipboard format) and plain-text pastes are left alone.
 */
export const PasteCleanupPlugin: PluginComponent = () => {
  const [editor] = useLexicalComposerContext()

  useEffect(
    () =>
      editor.registerCommand(
        PASTE_COMMAND,
        (event) => {
          if (!(event instanceof ClipboardEvent) || cleaned.has(event)) return false
          const data = event.clipboardData
          if (!data || data.types.includes('application/x-lexical-editor')) return false
          const html = data.getData('text/html')
          if (!html) return false

          let copy: ClipboardEvent
          try {
            const transfer = new DataTransfer()
            transfer.setData('text/html', cleanPastedHTML(html))
            const text = data.getData('text/plain')
            if (text) transfer.setData('text/plain', text)
            copy = new ClipboardEvent('paste', { clipboardData: transfer })
          } catch {
            return false // an old browser without DataTransfer(): paste uncleaned
          }
          if (!copy.clipboardData) return false

          cleaned.add(copy)
          event.preventDefault()
          editor.dispatchCommand(PASTE_COMMAND, copy)
          return true
        },
        COMMAND_PRIORITY_HIGH,
      ),
    [editor],
  )

  return null
}

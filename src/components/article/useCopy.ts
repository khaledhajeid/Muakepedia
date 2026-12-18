'use client'

import { useCallback, useEffect, useRef, useState } from 'react'

export type CopyState = 'idle' | 'copied' | 'failed'

/** How long «تم النسخ» stays before the button reads «نسخ» again. */
const SHOWN_MS = 2500

/**
 * Copies to the clipboard and reports how it went. With `html` the copy is rich as well
 * (italics survive a paste into a word processor), plain text otherwise or where the
 * browser can't write HTML.
 */
export function useCopy() {
  const [state, setState] = useState<CopyState>('idle')
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined)
  useEffect(() => () => clearTimeout(timer.current), [])

  const copy = useCallback(async (text: string, html?: string) => {
    clearTimeout(timer.current)
    let next: CopyState = 'failed'
    if (html && typeof ClipboardItem !== 'undefined' && navigator.clipboard?.write) {
      next = await navigator.clipboard
        .write([
          new ClipboardItem({
            'text/plain': new Blob([text], { type: 'text/plain' }),
            'text/html': new Blob([html], { type: 'text/html' }),
          }),
        ])
        .then(() => 'copied' as const)
        .catch(() => 'failed' as const)
    }
    if (next === 'failed' && navigator.clipboard?.writeText) {
      next = await navigator.clipboard
        .writeText(text)
        .then(() => 'copied' as const)
        .catch(() => 'failed' as const)
    }
    setState(next)
    timer.current = setTimeout(() => setState('idle'), SHOWN_MS)
    return next
  }, [])

  return { state, copy }
}

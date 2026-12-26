'use client'

import { type ReactNode, useEffect, useRef } from 'react'

import { type FeedbackKind, isFeedbackKind } from '@/lib/feedback'

/*
 * Opens the article's feedback leaf from elsewhere on the page (P4-01): the disclosures'
 * feedback line is rendered on the server, far from the action bar that owns the leaf, so it
 * asks through a window event. The leaf hands focus back to this button when it closes.
 */
const EVENT = 'mk:feedback'

export function FeedbackButton({
  kind = 'correction',
  children,
}: {
  kind?: FeedbackKind
  children: ReactNode
}) {
  return (
    <button
      type="button"
      className="mk-link-button"
      aria-haspopup="dialog"
      onClick={() => window.dispatchEvent(new CustomEvent(EVENT, { detail: kind }))}
    >
      {children}
    </button>
  )
}

/** Listens for `FeedbackButton`; null while the page takes no feedback. */
export function useOpenFeedback(open: ((kind: FeedbackKind) => void) | null) {
  const latest = useRef(open)
  useEffect(() => {
    latest.current = open
  })
  const enabled = open !== null
  useEffect(() => {
    if (!enabled) return
    const onOpen = (e: Event) => {
      const kind = (e as CustomEvent<unknown>).detail
      latest.current?.(isFeedbackKind(kind) ? kind : 'suggestion')
    }
    window.addEventListener(EVENT, onOpen)
    return () => window.removeEventListener(EVENT, onOpen)
  }, [enabled])
}

'use client'

import { type ReactNode, useEffect, useId, useRef, useState } from 'react'

/** Pointer rest before the card opens, and grace to move onto it before it closes. */
const OPEN_DELAY = 300
const CLOSE_DELAY = 200

/**
 * An author's name in the byline with their card (P3-05): the card opens when the pointer
 * rests on the name, or on a click or Enter (touch and keyboard), and stays while the
 * pointer is over it (WCAG 1.4.13); Escape closes it and returns focus to the name. The
 * card hangs from the byline line, not the name, so it never runs off a narrow screen.
 */
export function AuthorName({
  name,
  label,
  children,
}: {
  name: string
  /** The card's accessible name («نبذة عن …»). */
  label: string
  children: ReactNode
}) {
  const [open, setOpen] = useState(false)
  const id = useId()
  const button = useRef<HTMLButtonElement>(null)
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined)
  // Opened by a click (or Enter): stays until clicked again, Escape or focus leaves.
  const pinned = useRef(false)

  const show = (next: boolean) => {
    if (!next) pinned.current = false
    setOpen(next)
  }
  const later = (next: boolean, ms: number) => {
    clearTimeout(timer.current)
    if (!next && pinned.current) return
    timer.current = setTimeout(() => show(next), ms)
  }
  useEffect(() => () => clearTimeout(timer.current), [])

  useEffect(() => {
    if (!open) return
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== 'Escape') return
      show(false)
      button.current?.focus()
    }
    document.addEventListener('keydown', onKey)
    return () => document.removeEventListener('keydown', onKey)
  }, [open])

  return (
    <span
      onPointerEnter={(e) => e.pointerType === 'mouse' && later(true, OPEN_DELAY)}
      onPointerLeave={(e) => e.pointerType === 'mouse' && later(false, CLOSE_DELAY)}
      onBlur={(e) => {
        if (!e.currentTarget.contains(e.relatedTarget as Node | null)) show(false)
      }}
    >
      <button
        ref={button}
        type="button"
        className="mk-byline__name"
        aria-expanded={open}
        aria-controls={id}
        onClick={() => {
          clearTimeout(timer.current)
          // A hover-opened card is pinned by the click rather than closed under the pointer.
          const next = !(open && pinned.current)
          pinned.current = next
          setOpen(next)
        }}
      >
        {name}
      </button>
      <span id={id} role="group" aria-label={label} className="mk-byline__card" hidden={!open}>
        {children}
      </span>
    </span>
  )
}

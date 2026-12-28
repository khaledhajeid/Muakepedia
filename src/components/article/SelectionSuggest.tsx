'use client'

import { useEffect, useState } from 'react'
import { createPortal } from 'react-dom'

import { ar } from '@/i18n/site'

import { Icon } from './icons'
import { passageIn, rangeIn, TEXT } from './selection'

const t = ar.articleActions

/** Room kept between the button and the window's edges, in px. */
const EDGE = 8

/**
 * «اقترح تعديلًا» beside a passage selected in the article's text (P4-01; docs/PLAN.md §6
 * item 5): set just under the end of the selection, kept inside the window, gone when the
 * selection is, on Escape, and while a leaf is open. Pressing it keeps the selection and opens
 * the leaf with the passage quoted. The action bar's button does the same from the keyboard.
 */
export function SelectionSuggest({
  hidden,
  onPick,
}: {
  hidden: boolean
  onPick: (quote: string) => void
}) {
  const [spot, setSpot] = useState<{ top: number; left: number } | null>(null)

  useEffect(() => {
    let frame = 0
    const update = () => {
      cancelAnimationFrame(frame)
      frame = requestAnimationFrame(() => {
        const range = rangeIn(document.querySelector(TEXT))
        if (!range) return setSpot(null)
        const rects = range.getClientRects()
        const end = rects[rects.length - 1] ?? range.getBoundingClientRect()
        const width = document.documentElement.clientWidth
        // Centred under the selection's last line, within the window.
        const half = 5.5 * parseFloat(getComputedStyle(document.documentElement).fontSize)
        const x = Math.min(Math.max(end.left + end.width / 2, EDGE + half), width - EDGE - half)
        setSpot({ top: end.bottom + window.scrollY + EDGE, left: x + window.scrollX })
      })
    }
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setSpot(null)
    }
    document.addEventListener('selectionchange', update)
    window.addEventListener('resize', update)
    document.addEventListener('keydown', onKey)
    return () => {
      cancelAnimationFrame(frame)
      document.removeEventListener('selectionchange', update)
      window.removeEventListener('resize', update)
      document.removeEventListener('keydown', onKey)
    }
  }, [])

  if (!spot || hidden) return null
  return createPortal(
    <button
      type="button"
      className="mk-selection-suggest"
      style={{ top: spot.top, left: spot.left }}
      aria-haspopup="dialog"
      // Pressing a button would otherwise clear the selection it quotes.
      onPointerDown={(e) => e.preventDefault()}
      onClick={() => {
        onPick(passageIn(document.querySelector(TEXT)))
        setSpot(null)
      }}
    >
      <Icon name="suggest" />
      <span>{t.suggest}</span>
    </button>,
    document.body,
  )
}

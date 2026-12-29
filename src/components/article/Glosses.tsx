'use client'

import { useCallback, useEffect, useId, useLayoutEffect, useReducer, useRef } from 'react'

import { ar } from '@/i18n/site'

import { Icon } from './icons'
import { useCopy } from './useCopy'

const t = ar.article.gloss
const actions = ar.articleActions

/** Pointer rest before a leaf opens, and grace to move onto it before it closes. */
const OPEN_DELAY = 300
const CLOSE_DELAY = 200
/** Space between the marker's line and the leaf. */
const GAP = 6

/** The text's markers that open a leaf: author–date citations and note calls. */
export const MARKERS = 'a.mk-cite[href^="#ref-"], .mk-fn-ref a[href^="#fn-"]'

export type GlossKind = 'reference' | 'note'

/** What a marker points to: a reference in the list, or a note (with its number). */
export function glossTarget(href: string): { kind: GlossKind; id: string; n?: number } | null {
  const ref = /^#(ref-[^\s#]+)$/.exec(href)
  if (ref) return { kind: 'reference', id: ref[1]! }
  const note = /^#(fn-(\d+))$/.exec(href)
  if (note) return { kind: 'note', id: note[1]!, n: Number(note[2]) }
  return null
}

/**
 * The leaf's top within the text column: under the marker's line, or above it when there is
 * no room below in the window but there is above.
 */
export function leafTop(
  marker: { top: number; bottom: number },
  column: { top: number },
  height: number,
  viewport: number,
): number {
  const below = marker.bottom + GAP + height <= viewport
  const above = marker.top - GAP - height >= 0
  return !below && above ? marker.top - column.top - GAP - height : marker.bottom - column.top + GAP
}

/** A copy of a list entry for the leaf: no ids (they stay unique) and no back-links. */
export function glossCopy(entry: Element): Node[] {
  const copy = entry.cloneNode(true) as Element
  copy.querySelectorAll('.mk-backlinks').forEach((el) => el.remove())
  copy.removeAttribute('id')
  copy.querySelectorAll('[id]').forEach((el) => el.removeAttribute('id'))
  return [...copy.childNodes]
}

type Open = {
  marker: HTMLAnchorElement
  entry: HTMLElement
  kind: GlossKind
  n?: number
  /** Opened by a click or Enter: stays until Escape, a click elsewhere or focus leaves. */
  pinned: boolean
  /** Opened from the keyboard: focus goes into the leaf. */
  focus: boolean
}

/**
 * The citation and note leaves (P3-09). A citation or note call in the text opens a leaf
 * under its line: the full reference (with a copy button) or the note, and a link to it in
 * its list. It opens when the pointer rests on the marker, or on a click or Enter, and
 * stays while the pointer is on it (WCAG 1.4.13); Escape closes it and returns focus to the
 * marker. The leaf shows a copy of the entry already on the page, so nothing is rendered
 * twice. Without script, the markers are plain links to the entries.
 */
export function Glosses() {
  const leaf = useRef<HTMLDivElement>(null)
  const body = useRef<HTMLDivElement>(null)
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined)
  // `turn` counts the closings: the leaf is a new element after each, ready before the next
  // opening. VoiceOver in Safari keeps the last content of a reused one, and does not follow
  // the focus into one made at the moment it opens.
  const [{ open, turn }, setOpen] = useReducer(
    (was: { open: Open | null; turn: number }, next: Open | null) => ({
      open: next,
      turn: was.open && !next ? was.turn + 1 : was.turn,
    }),
    { open: null, turn: 0 },
  )
  // The open leaf, for the delegated listeners that outlive a render.
  const current = useRef<Open | null>(null)
  useLayoutEffect(() => {
    current.current = open
  }, [open])
  const { state, copy } = useCopy()
  const id = useId()

  const close = useCallback((refocus = false) => {
    clearTimeout(timer.current)
    const was = current.current
    if (!was) return
    setOpen(null)
    if (refocus) was.marker.focus()
  }, [])

  const later = useCallback((fn: () => void, ms: number) => {
    clearTimeout(timer.current)
    timer.current = setTimeout(fn, ms)
  }, [])

  // Markers are found by delegation from the text column, the leaf's parent.
  useEffect(() => {
    const column = leaf.current?.parentElement
    if (!column) return
    const markerOf = (e: Event) => {
      const el = (e.target as Element | null)?.closest?.(MARKERS)
      return el instanceof HTMLAnchorElement && !leaf.current?.contains(el) ? el : null
    }
    const toOpen = (marker: HTMLAnchorElement, pinned: boolean, focus: boolean): Open | null => {
      const target = glossTarget(marker.getAttribute('href') ?? '')
      const entry = target && document.getElementById(target.id)
      return target && entry
        ? { marker, entry, kind: target.kind, n: target.n, pinned, focus }
        : null
    }

    const onClick = (e: MouseEvent) => {
      const marker = markerOf(e)
      if (!marker || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return
      const next = toOpen(marker, true, e.detail === 0)
      if (!next) return
      e.preventDefault()
      clearTimeout(timer.current)
      const was = current.current
      // A second click on a pinned leaf's marker closes it; on a hover-opened one, pins it.
      if (was?.marker === marker && was.pinned) setOpen(null)
      else setOpen(next)
    }
    const onOver = (e: PointerEvent) => {
      if (e.pointerType !== 'mouse') return
      const marker = markerOf(e)
      if (!marker) return
      if (current.current?.marker === marker) return clearTimeout(timer.current)
      if (current.current?.pinned) return
      later(() => setOpen(toOpen(marker, false, false)), OPEN_DELAY)
    }
    const onOut = (e: PointerEvent) => {
      if (e.pointerType !== 'mouse' || !markerOf(e)) return
      if (current.current?.pinned) return
      if (!current.current) return clearTimeout(timer.current)
      later(() => setOpen(null), CLOSE_DELAY)
    }
    column.addEventListener('click', onClick)
    column.addEventListener('pointerover', onOver)
    column.addEventListener('pointerout', onOut)
    return () => {
      column.removeEventListener('click', onClick)
      column.removeEventListener('pointerover', onOver)
      column.removeEventListener('pointerout', onOut)
      clearTimeout(timer.current)
    }
  }, [later])

  // While open: Escape, a press outside, or a change of the window's width closes it.
  useEffect(() => {
    if (!open) return
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') close(true)
    }
    const onDown = (e: PointerEvent) => {
      const target = e.target as Element | null
      if (leaf.current?.contains(target) || target?.closest?.(MARKERS)) return
      close()
    }
    const onResize = () => close()
    document.addEventListener('keydown', onKey)
    document.addEventListener('pointerdown', onDown)
    window.addEventListener('resize', onResize)
    return () => {
      document.removeEventListener('keydown', onKey)
      document.removeEventListener('pointerdown', onDown)
      window.removeEventListener('resize', onResize)
    }
  }, [open, close])

  // Fill the leaf with a copy of the entry, mark the marker, then place the leaf.
  useLayoutEffect(() => {
    const el = leaf.current
    const column = el?.parentElement
    if (!open || !el || !body.current || !column) return
    body.current.replaceChildren(...glossCopy(open.entry))
    const dir = open.entry.getAttribute('dir')
    if (dir) body.current.setAttribute('dir', dir)
    else body.current.removeAttribute('dir')
    open.marker.setAttribute('aria-expanded', 'true')
    open.marker.setAttribute('aria-controls', id)
    el.style.top = `${leafTop(
      open.marker.getBoundingClientRect(),
      column.getBoundingClientRect(),
      el.offsetHeight,
      window.innerHeight,
    )}px`
    if (open.focus) el.focus({ preventScroll: true })
    return () => {
      open.marker.setAttribute('aria-expanded', 'false')
      open.marker.removeAttribute('aria-controls')
    }
  }, [open, id])

  const entryText = () => open?.entry.querySelector('.mk-ref__entry')
  const title = open?.kind === 'note' ? t.note(open.n ?? 0) : t.reference

  return (
    <div
      key={turn}
      ref={leaf}
      id={id}
      className="mk-gloss"
      role="dialog"
      aria-labelledby={`${id}-title`}
      tabIndex={-1}
      hidden={!open}
      onPointerEnter={(e) => e.pointerType === 'mouse' && clearTimeout(timer.current)}
      onPointerLeave={(e) => {
        if (e.pointerType === 'mouse' && open && !open.pinned)
          later(() => setOpen(null), CLOSE_DELAY)
      }}
      // Following a link in the leaf (to the list, or a citation inside a note) closes it.
      onClick={(e) => (e.target as Element).closest('a') && close()}
      onBlur={(e) => {
        const to = e.relatedTarget as Node | null
        if (to && !e.currentTarget.contains(to) && to !== open?.marker) close()
      }}
    >
      <p className="mk-gloss__head" id={`${id}-title`}>
        {title}
      </p>
      <div ref={body} className="mk-gloss__body" />
      {open && (
        <div className="mk-gloss__foot">
          <a href={`#${open.entry.id}`} className="mk-gloss__to">
            {open.kind === 'note' ? t.toNotes : t.toReferences}
          </a>
          {open.kind === 'reference' && (
            <button
              type="button"
              className="mk-action"
              onClick={() => {
                const entry = entryText()
                if (entry) copy((entry.textContent ?? '').trim(), entry.innerHTML)
              }}
            >
              <Icon name={state === 'copied' ? 'check' : 'copy'} />
              <span>{state === 'copied' ? actions.copied : t.copy}</span>
            </button>
          )}
        </div>
      )}
      <p role="status" className={state === 'failed' ? 'mk-leaf__status' : 'sr-only'}>
        {state === 'copied' ? actions.copied : state === 'failed' ? actions.copyFailed : ''}
      </p>
    </div>
  )
}

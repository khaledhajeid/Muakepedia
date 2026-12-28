'use client'

import { useEffect, useRef, useState } from 'react'

import { ar } from '@/i18n/site'
import { type ContentsEntry, contentsIds } from '@/lib/body/contents'

import { Icon } from './icons'

const t = ar.article

/** Where the margin column starts (article.css): the contents stand open there. */
const WIDE = '(min-width: 64rem)'

/**
 * The section being read: the last one whose heading has passed a line a quarter down the
 * viewport, or the last of all once the page can scroll no further.
 */
export function currentSection(
  tops: { id: string; top: number }[],
  viewport: number,
  atEnd: boolean,
): string | null {
  if (!tops.length) return null
  if (atEnd) return tops[tops.length - 1].id
  const line = Math.min(viewport * 0.25, 160)
  let current: string | null = null
  for (const { id, top } of tops) {
    if (top - line > 1) break
    current = id
  }
  return current
}

function Items({ entries, current }: { entries: ContentsEntry[]; current: string | null }) {
  return entries.map((e) => (
    <li key={e.id}>
      <a href={`#${e.id}`} aria-current={e.id === current ? 'location' : undefined}>
        {e.text}
      </a>
      {e.children.length > 0 && (
        <ol>
          <Items entries={e.children} current={current} />
        </ol>
      )}
    </li>
  ))
}

/**
 * The article's contents (P3-08): in the margin from 64rem, open and held in view while the
 * text scrolls, marking the section being read; on narrower screens a closed list after the
 * opening. Without script it is a plain disclosure of links.
 */
export function Contents({ entries }: { entries: ContentsEntry[] }) {
  const ref = useRef<HTMLDetailsElement>(null)
  const listRef = useRef<HTMLOListElement>(null)
  const [current, setCurrent] = useState<string | null>(null)

  // Open in the margin, closed in the column; follows the window across the breakpoint.
  useEffect(() => {
    const query = window.matchMedia(WIDE)
    const sync = () => {
      if (ref.current) ref.current.open = query.matches
    }
    sync()
    query.addEventListener('change', sync)
    return () => query.removeEventListener('change', sync)
  }, [])

  // Scroll-spy: measured once a frame at most, on scroll and resize.
  useEffect(() => {
    const targets = contentsIds(entries)
      .map((id) => document.getElementById(id))
      .filter((el): el is HTMLElement => Boolean(el))
    let frame = 0
    const measure = () => {
      frame = 0
      const root = document.documentElement
      const atEnd =
        window.scrollY > 0 && window.scrollY + window.innerHeight >= root.scrollHeight - 2
      const tops = targets.map((el) => ({ id: el.id, top: el.getBoundingClientRect().top }))
      setCurrent(currentSection(tops, window.innerHeight, atEnd))
    }
    const schedule = () => {
      if (!frame) frame = requestAnimationFrame(measure)
    }
    measure()
    window.addEventListener('scroll', schedule, { passive: true })
    window.addEventListener('resize', schedule)
    return () => {
      cancelAnimationFrame(frame)
      window.removeEventListener('scroll', schedule)
      window.removeEventListener('resize', schedule)
    }
  }, [entries])

  // Keeps the marked entry in sight when the list is taller than the window (the list
  // scrolls, never the page).
  useEffect(() => {
    const box = listRef.current
    if (!box || !current || box.scrollHeight <= box.clientHeight) return
    const link = box.querySelector<HTMLElement>('[aria-current]')
    if (!link) return
    const top = link.getBoundingClientRect().top - box.getBoundingClientRect().top + box.scrollTop
    if (top < box.scrollTop || top + link.offsetHeight > box.scrollTop + box.clientHeight)
      box.scrollTop = top - box.clientHeight / 3
  }, [current])

  return (
    <nav className="mk-toc" aria-labelledby="contents-title">
      <details ref={ref}>
        <summary className="mk-toc__head">
          <span id="contents-title">{t.contents}</span>
          <Icon name="expand" className="mk-toc__chevron size-5" />
        </summary>
        <ol ref={listRef} className="mk-toc__list">
          <Items entries={entries} current={current} />
        </ol>
      </details>
    </nav>
  )
}

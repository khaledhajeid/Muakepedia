'use client'

import { useEffect, useRef } from 'react'

/** How far through a text the reader is, 0 to 1: its top at the window's top, its end at the bottom. */
export function readProgress(top: number, height: number, viewport: number): number | null {
  const travel = height - viewport
  if (travel <= 0) return null
  return Math.min(1, Math.max(0, -top / travel))
}

/**
 * The reading-progress line (P3-08): a rubric hairline across the top of the window that
 * grows with the reader's place in the article's text (the element it is placed in). It is
 * decoration beside the contents' marked section, so assistive technology skips it.
 */
export function ReadingProgress() {
  const ref = useRef<HTMLDivElement>(null)

  useEffect(() => {
    const bar = ref.current
    const text = bar?.parentElement
    if (!bar || !text) return
    let frame = 0
    const measure = () => {
      frame = 0
      const rect = text.getBoundingClientRect()
      const p = readProgress(rect.top, rect.height, window.innerHeight)
      bar.hidden = p == null
      bar.style.setProperty('--progress', String(p ?? 0))
    }
    const schedule = () => {
      if (!frame) frame = requestAnimationFrame(measure)
    }
    measure()
    window.addEventListener('scroll', schedule, { passive: true })
    window.addEventListener('resize', schedule)
    const observer = new ResizeObserver(schedule)
    observer.observe(text)
    return () => {
      cancelAnimationFrame(frame)
      observer.disconnect()
      window.removeEventListener('scroll', schedule)
      window.removeEventListener('resize', schedule)
    }
  }, [])

  return <div ref={ref} className="mk-progress" aria-hidden="true" hidden />
}

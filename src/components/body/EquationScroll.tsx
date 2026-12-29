'use client'

import { useEffect, useRef } from 'react'

/**
 * Lets the keyboard scroll an equation wider than its column (WCAG 2.1.1): Safari gives a
 * scrolling box no focus of its own. Only those that overflow become a stop, so an article full
 * of short equations adds none. Placed in the body whose equations it watches.
 */
export function EquationScroll({ label }: { label: string }) {
  const ref = useRef<HTMLSpanElement>(null)

  useEffect(() => {
    const boxes = ref.current?.parentElement?.querySelectorAll<HTMLElement>('.mk-formula--display')
    if (!boxes?.length) return
    const measure = () =>
      boxes.forEach((box) => {
        if (box.scrollWidth > box.clientWidth + 1) {
          box.tabIndex = 0
          box.setAttribute('role', 'group')
          box.setAttribute('aria-label', label)
        } else {
          for (const name of ['tabindex', 'role', 'aria-label']) box.removeAttribute(name)
        }
      })
    // Tells of the first layout, a resize, and the reader's text size (the box is in rems).
    const observer = new ResizeObserver(measure)
    boxes.forEach((box) => observer.observe(box))
    // KaTeX's own fonts change an equation's width without changing its box's.
    void document.fonts?.ready.then(measure)
    return () => observer.disconnect()
  }, [label])

  return <span ref={ref} hidden />
}

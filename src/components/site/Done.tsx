'use client'

import { type ReactNode, useEffect, useRef } from 'react'

/**
 * What a form leaves in its place once sent (WCAG 2.4.3, 4.1.3). The button that had focus is
 * gone with the form, so the message takes it: screen readers read it, and the keyboard goes on
 * from here rather than from the top of the page. (A live region added together with its text
 * is not announced.)
 */
export function Done({ className, children }: { className: string; children: ReactNode }) {
  const ref = useRef<HTMLParagraphElement>(null)
  useEffect(() => ref.current?.focus(), [])
  return (
    <p ref={ref} tabIndex={-1} className={`mk-done ${className}`}>
      {children}
    </p>
  )
}

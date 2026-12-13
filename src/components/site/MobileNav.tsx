'use client'

import Link from 'next/link'
import { usePathname } from 'next/navigation'
import { useEffect, useId, useRef, useState } from 'react'

import { ar } from '@/i18n/ar'

import { isCurrent, type NavLink } from './nav'
import { ThemeToggle } from './ThemeToggle'

/**
 * The sections on narrow screens: a menu button in the masthead and, when open, the list
 * as apparatus rows in the page flow below it (nothing floats). Returns both as siblings
 * so the masthead's wrapping row places them. Closes on navigation and on Escape.
 */
export function MobileNav({ links }: { links: readonly NavLink[] }) {
  const pathname = usePathname()
  // Open for the page it was opened on: a navigation closes it without an effect.
  const [openOn, setOpenOn] = useState<string | null>(null)
  const open = openOn !== null && openOn === pathname
  const button = useRef<HTMLButtonElement>(null)
  const panelId = useId()

  useEffect(() => {
    if (!open) return
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== 'Escape') return
      setOpenOn(null)
      button.current?.focus()
    }
    document.addEventListener('keydown', onKey)
    return () => document.removeEventListener('keydown', onKey)
  }, [open])

  if (!links.length) return null
  return (
    <>
      <button
        ref={button}
        type="button"
        aria-expanded={open}
        aria-controls={panelId}
        aria-label={ar.nav.menu}
        onClick={() => setOpenOn(open ? null : pathname)}
        className="grid size-11 cursor-pointer place-items-center text-ink-muted transition-colors duration-150 hover:text-rubric aria-expanded:text-rubric md:hidden"
      >
        <svg
          aria-hidden="true"
          viewBox="0 0 24 24"
          className="size-5"
          fill="none"
          stroke="currentColor"
          strokeWidth="1.5"
          strokeLinecap="round"
        >
          {open ? <path d="M6 6l12 12M18 6 6 18" /> : <path d="M4 7h16M4 12h16M4 17h16" />}
        </svg>
      </button>
      <nav
        id={panelId}
        aria-label={ar.nav.main}
        hidden={!open}
        className="order-last basis-full border-t border-rule md:hidden"
      >
        <ul>
          {links.map((link) => {
            const current = isCurrent(pathname, link.href)
            return (
              <li key={link.href} className="border-b border-rule last:border-b-0">
                <Link
                  href={link.href}
                  aria-current={current ? 'page' : undefined}
                  className={`flex min-h-11 items-center py-3 text-xl no-underline ${current ? 'font-bold text-rubric' : 'text-ink hover:text-rubric'}`}
                >
                  {link.label}
                </Link>
              </li>
            )
          })}
        </ul>
        <div className="border-t border-rule">
          <ThemeToggle labelled />
        </div>
      </nav>
    </>
  )
}

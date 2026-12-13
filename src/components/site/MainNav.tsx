'use client'

import Link from 'next/link'
import { usePathname } from 'next/navigation'

import { ar } from '@/i18n/ar'

import { isCurrent, type NavLink } from './nav'

/** The sections in the masthead on wide screens, in the apparatus voice. */
export function MainNav({ links }: { links: readonly NavLink[] }) {
  const pathname = usePathname()
  if (!links.length) return null
  return (
    <nav aria-label={ar.nav.main} className="hidden md:block">
      <ul className="flex items-center gap-x-1">
        {links.map((link) => {
          const current = isCurrent(pathname, link.href)
          return (
            <li key={link.href}>
              <Link
                href={link.href}
                aria-current={current ? 'page' : undefined}
                className={`flex min-h-11 items-center px-3 font-label text-[0.9375rem] underline-offset-[0.6em] ${current ? 'text-rubric underline decoration-rule-strong' : 'text-ink no-underline hover:text-rubric'}`}
              >
                {link.label}
              </Link>
            </li>
          )
        })}
      </ul>
    </nav>
  )
}

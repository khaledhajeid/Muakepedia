'use client'

import Link from 'next/link'
import { usePathname } from 'next/navigation'

import { ar } from '@/i18n/site'

import { ariaCurrent, type NavLink } from './nav'

/** The sections in the masthead on wide screens; the current one on a tinted pill. */
export function MainNav({ links }: { links: readonly NavLink[] }) {
  const pathname = usePathname()
  if (!links.length) return null
  return (
    <nav aria-label={ar.nav.main} className="hidden md:block">
      <ul className="flex items-center gap-x-1">
        {links.map((link) => {
          const current = ariaCurrent(pathname, link.href)
          return (
            <li key={link.href}>
              <Link
                href={link.href}
                aria-current={current}
                className={`flex min-h-11 items-center rounded-full px-4 text-base font-semibold no-underline transition-colors duration-150 ${current ? 'bg-ground text-rubric' : 'text-ink hover:bg-rubric/8 hover:text-rubric'}`}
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

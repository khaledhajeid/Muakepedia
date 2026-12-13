'use client'

import Link from 'next/link'
import { usePathname } from 'next/navigation'

import { ar } from '@/i18n/ar'

import { isCurrent } from './nav'
import { SEARCH_PATH, SearchForm, SearchIcon } from './SearchForm'

const iconLink =
  'grid size-11 place-items-center text-ink-muted no-underline transition-colors duration-150 hover:text-rubric'

/**
 * The masthead's search: a field on wide screens, an icon to the search page on narrow
 * ones. The home and search pages carry their own field, so there it is the icon alone.
 */
export function HeaderSearch() {
  const pathname = usePathname()
  const ownField = isCurrent(pathname, '/') || isCurrent(pathname, SEARCH_PATH)
  const link = (
    <Link href={SEARCH_PATH} aria-label={ar.search.open} className={iconLink}>
      <SearchIcon />
    </Link>
  )
  if (ownField) return link
  return (
    <>
      <div className="hidden lg:block">
        <SearchForm compact id="header-search" />
      </div>
      <div className="lg:hidden">{link}</div>
    </>
  )
}

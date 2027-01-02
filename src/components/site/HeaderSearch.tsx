'use client'

import Link from 'next/link'
import { usePathname } from 'next/navigation'

import { ar } from '@/i18n/site'

import { isCurrent } from './nav'
import { SEARCH_PATH, SearchForm, SearchIcon } from './SearchForm'

const iconLink =
  'grid size-11 place-items-center rounded-full text-ink no-underline transition-colors duration-150 hover:bg-rubric/8 hover:text-rubric'

/**
 * The masthead's search: a field on wide screens, an icon to the search page on narrow
 * ones. The home and search pages carry their own field, so there it is the icon alone;
 * so are the not-found, error and tombstone pages, which styles.css finds by their ways
 * on (`.mk-lost__ways`), since their address says nothing (P3-21).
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
      <div className="mk-header-field hidden lg:block">
        <SearchForm compact id="header-search" />
      </div>
      <div className="mk-header-icon lg:hidden">{link}</div>
    </>
  )
}

import Image from 'next/image'
import Link from 'next/link'

import { ar } from '@/i18n/site'
import { loadShellSettings } from '@/lib/loadSiteSettings'
import { loadSectionContent } from '@/lib/siteSections'

import { HeaderSearch } from './HeaderSearch'
import { MainNav } from './MainNav'
import { MobileNav } from './MobileNav'
import { headerLinks, type NavLink, siteSections } from './nav'
import { ThemeToggle } from './ThemeToggle'

/**
 * The masthead: an optional notice line, then mark and rubricated name at the start, the
 * sections, search and theme at the end, over the full-ink rule. `links` are all the
 * sections: the row shows those marked `header`; on narrow screens every section folds
 * behind a menu button and opens in the flow below the row.
 */
export function Masthead({ links, banner }: { links: readonly NavLink[]; banner: string | null }) {
  return (
    <header className="border-b border-rule-strong print:hidden">
      {banner && (
        <p className="border-b border-rule px-5 py-2 text-center font-label text-sm text-ink sm:px-8">
          {banner}
        </p>
      )}
      <div className="mx-auto flex max-w-page flex-wrap items-center gap-x-1 px-5 py-3 sm:gap-x-4 sm:px-8">
        <Link
          href="/"
          className="flex items-center gap-2 no-underline sm:gap-3"
          aria-label={ar.a11y.home(ar.site.name)}
        >
          <Image
            src="/brand/mark-brand.png"
            alt=""
            width={40}
            height={40}
            className="theme-light-only size-10"
          />
          <Image
            src="/brand/mark-light.png"
            alt=""
            width={40}
            height={40}
            className="theme-dark-only size-10"
          />
          <span className="text-lg font-bold text-rubric sm:text-2xl">{ar.site.name}</span>
        </Link>
        <div className="ms-auto flex items-center gap-x-4">
          <MainNav links={headerLinks(links)} />
          <div className="flex items-center gap-1">
            <HeaderSearch />
            {/* With sections, narrow screens switch the theme from the menu. */}
            <div className={links.length ? 'hidden md:block' : undefined}>
              <ThemeToggle />
            </div>
          </div>
        </div>
        <MobileNav links={links} />
      </div>
    </header>
  )
}

export async function SiteHeader() {
  const [{ banner }, content] = await Promise.all([loadShellSettings(), loadSectionContent()])
  return <Masthead links={siteSections(content)} banner={banner} />
}

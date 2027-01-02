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
 * The masthead: an optional notice line, then the mark and name at the start, the sections,
 * search and theme at the end; on the home it stands on the opening's ground (P6-08). `links` are all the
 * sections: the row shows those marked `header`; on narrow screens every section folds
 * behind a menu button and opens in the flow below the row.
 */
export function Masthead({ links, banner }: { links: readonly NavLink[]; banner: string | null }) {
  return (
    <header className="mk-masthead border-b border-rule print:hidden">
      {banner && (
        <p className="bg-road px-5 py-2 text-center text-sm text-white sm:px-8">{banner}</p>
      )}
      <div className="mx-auto flex max-w-site flex-wrap items-center gap-x-1 px-5 py-3 sm:gap-x-4 sm:px-8">
        <Link
          href="/"
          className="flex min-w-0 flex-1 items-center gap-2 no-underline sm:flex-none"
          aria-label={ar.a11y.home(ar.site.name)}
        >
          <Image
            src="/brand/mark-brand.png"
            alt=""
            width={44}
            height={44}
            className="theme-light-only size-11 shrink-0"
          />
          <Image
            src="/brand/mark-light.png"
            alt=""
            width={44}
            height={44}
            className="theme-dark-only size-11 shrink-0"
          />
          <span className="font-head text-[0.9375rem] leading-snug font-bold text-balance text-rubric sm:text-lg">
            {ar.site.name}
          </span>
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

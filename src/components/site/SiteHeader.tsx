import Image from 'next/image'
import Link from 'next/link'

import { ar } from '@/i18n/ar'

import { SEARCH_PATH } from './SearchForm'
import { ThemeToggle } from './ThemeToggle'

export function SiteHeader() {
  return (
    <header className="border-b border-rule-strong">
      <div className="mx-auto flex max-w-page items-center gap-4 px-5 py-3 sm:px-8">
        <Link href="/" className="flex items-center gap-3 no-underline" aria-label={ar.a11y.home}>
          <Image
            src="/brand/mark-brand.png"
            alt=""
            width={40}
            height={40}
            className="theme-light-only size-10"
            priority
          />
          <Image
            src="/brand/mark-light.png"
            alt=""
            width={40}
            height={40}
            className="theme-dark-only size-10"
            priority
          />
          <span className="text-xl font-bold text-rubric sm:text-2xl">{ar.site.name}</span>
        </Link>
        <div className="ms-auto flex items-center gap-1">
          <Link
            href={SEARCH_PATH}
            aria-label={ar.search.open}
            className="grid size-11 place-items-center text-ink-muted no-underline transition-colors duration-150 hover:text-rubric"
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
              <circle cx="10.5" cy="10.5" r="6.5" />
              <path d="m20 20-4.8-4.8" />
            </svg>
          </Link>
          <ThemeToggle />
        </div>
      </div>
    </header>
  )
}
